package app.openhybrid.android

import android.content.Context
import android.webkit.JavascriptInterface
import android.webkit.WebView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.ZoneId
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Android JavascriptInterface injected as `window.HybridGarminBridge` ONLY in
 * Garmin-enabled builds compiled with BuildConfig.GARMIN_PERSONAL_API=true.
 *
 * JS contract (results delivered via window.__gmCB[callbackId](jsonString)):
 *   getAvailabilityStatus()                       -> synchronous String
 *   getStatus(callbackId)                         -> { ok, configured, tokenCached }
 *   saveApiKey(apiKey, callbackId)                -> { ok, configured, keyExpiresAt } | { ok:false, code }
 *   clearCredentials(callbackId)                  -> { ok }
 *   sync(requestJson, callbackId)                 -> { ok, results:[...] } | { ok:false, code, results? }
 *   downloadActivity(activityId, callbackId)      -> { ok, fileName, size, fitBase64 } | { ok:false, code }
 *
 * The API key is never echoed back to JS, logged, placed in appState or included
 * in any callback result. Any exception is reduced to a stable short code.
 */
class GarminPersonalBridge(
    context: Context,
    private val webView: WebView,
) {
    private val appContext = context.applicationContext
    private val store = GarminCredentialStore(context)
    private val stagedSync = GarminStagedSyncStore(context)
    private val syncMetadata = GarminSyncMetadataStore(context)
    private val client = GarminPersonalApiClient(store)
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val syncInFlight = AtomicBoolean(false)

    @JavascriptInterface
    fun getAvailabilityStatus(): String {
        return if (BuildConfig.GARMIN_PERSONAL_API) "AVAILABLE" else "DISABLED"
    }

    @JavascriptInterface
    fun getStatus(callbackId: String) {
        if (!enabled(callbackId)) return
        scope.launch {
            val payload = try {
                val configured = store.hasApiKey()
                val tokenCached = store.loadToken() != null
                JSONObject()
                    .put("ok", true)
                    .put("configured", configured)
                    .put("tokenCached", tokenCached)
                    .put("keyExpiresAt", JSONObject.NULL)
                    .put("storageError", store.lastFailure() ?: JSONObject.NULL)
                    .toString()
            } catch (_: Exception) {
                JSONObject()
                    .put("ok", false)
                    .put("configured", false)
                    .put("code", "storage-error")
                    .put("category", "unexpected-error")
                    .toString()
            }
            resolveCallback(callbackId, payload)
        }
    }

    @JavascriptInterface
    fun saveApiKey(apiKey: String, callbackId: String) {
        if (!enabled(callbackId)) return
        val candidate = GarminPersonalApiContract.normalizeApiKey(apiKey)
        if (candidate == null) {
            resolveCallback(callbackId, JSONObject().put("ok", false).put("code", "invalid-key").toString())
            return
        }
        scope.launch {
            // Validate against Garmin before committing anything. No key/token
            // value is included in the result or logs.
            val checked = try { client.exchangeApiKeyForValidation(candidate) } catch (_: Exception) { null }
            val token = checked?.token
            if (token == null) {
                val code = checked?.code ?: "network-error"
                resolveCallback(callbackId, JSONObject().put("ok", false).put("code", code).toString())
                return@launch
            }
            val saved = store.saveApiKey(candidate)
            if (!saved) {
                resolveCallback(
                    callbackId,
                    JSONObject()
                        .put("ok", false)
                        .put("configured", false)
                        .put("code", "storage-error")
                        .put("category", store.lastFailure() ?: "unknown")
                        .toString(),
                )
                return@launch
            }
            val tokenSaved = store.saveToken(token.accessToken, token.expiresAtMs)
            if (!tokenSaved) {
                // The API key itself is securely stored, but the cached bearer
                // token could not be. Report this explicitly instead of
                // pretending the connection is fully cached; category is a
                // fixed sanitised code and never contains the token.
                resolveCallback(
                    callbackId,
                    JSONObject()
                        .put("ok", false)
                        .put("configured", true)
                        .put("connected", false)
                        .put("tokenCached", false)
                        .put("code", "token-storage-error")
                        .put("category", store.lastFailure() ?: "unknown")
                        .toString(),
                )
                return@launch
            }
            GarminSyncScheduler.schedulePeriodic(appContext)
            val payload = JSONObject()
                .put("ok", true)
                .put("configured", true)
                .put("connected", true)
                .put("tokenCached", true)
                .put("keyExpiresAt", JSONObject.NULL)
                .toString()
            resolveCallback(callbackId, payload)
        }
    }

    @JavascriptInterface
    fun clearCredentials(callbackId: String) {
        if (!enabled(callbackId)) return
        scope.launch {
            try {
                client.clearMemoryToken()
                GarminSyncScheduler.cancel(appContext)
                if (store.clear()) {
                    stagedSync.clear()
                    syncMetadata.clear()
                    resolveCallback(callbackId, JSONObject().put("ok", true).toString())
                } else {
                    resolveCallback(
                        callbackId,
                        JSONObject()
                            .put("ok", false)
                            .put("code", "disconnect-failed")
                            .put("category", store.lastFailure() ?: "unknown")
                            .toString(),
                    )
                }
            } catch (_: Exception) {
                resolveCallback(
                    callbackId,
                    JSONObject()
                        .put("ok", false)
                        .put("code", "disconnect-failed")
                        .put("category", "unexpected-error")
                        .toString(),
                )
            }
        }
    }

    @JavascriptInterface
    fun sync(requestJson: String, callbackId: String) {
        if (!enabled(callbackId)) return
        if (!syncInFlight.compareAndSet(false, true)) {
            resolveCallback(callbackId, JSONObject().put("ok", false).put("code", "sync-in-progress").toString())
            return
        }
        scope.launch {
            val payload = try {
                val parsed = parseRequest(requestJson)
                syncMetadata.recordAttempt("foreground", System.currentTimeMillis())
                val outcome = client.sync(parsed)
                val finishedAt = System.currentTimeMillis()
                if (outcome.ok) {
                    syncMetadata.recordSuccess(
                        finishedAt,
                        ZoneId.systemDefault().id,
                        GarminSyncPlan.SyncWindow(parsed.startDate, parsed.endDate, 1),
                        outcome.results.size,
                        "foreground",
                        staged = false,
                    )
                } else {
                    syncMetadata.recordFailure(outcome.code, finishedAt, "foreground")
                }
                val results = JSONArray()
                for (result in outcome.results) {
                    results.put(
                        JSONObject()
                            .put("endpoint", result.endpoint)
                            .put("start", result.start ?: JSONObject.NULL)
                            .put("end", result.end ?: JSONObject.NULL)
                            .put("status", result.status)
                            .put("body", result.body ?: JSONObject.NULL),
                    )
                }
                JSONObject()
                    .put("ok", outcome.ok)
                    .put("code", outcome.code ?: JSONObject.NULL)
                    .put("message", outcome.message ?: JSONObject.NULL)
                    .put("category", outcome.category ?: JSONObject.NULL)
                    .put("storageError", store.lastFailure() ?: JSONObject.NULL)
                    .put("results", results)
                    .toString()
            } catch (_: Exception) {
                JSONObject()
                    .put("ok", false)
                    .put("code", "sync-failed")
                    .put("category", "unexpected-error")
                    .toString()
            } finally {
                syncInFlight.set(false)
            }
            resolveCallback(callbackId, payload)
        }
    }

    @JavascriptInterface
    fun downloadActivity(activityId: String, callbackId: String) {
        if (!enabled(callbackId)) return
        val id = GarminPersonalApiContract.validateActivityId(activityId)
        if (id == null) {
            resolveCallback(callbackId, JSONObject().put("ok", false).put("code", "invalid-activity-id").toString())
            return
        }
        scope.launch {
            val payload = try {
                val outcome = client.downloadActivity(id)
                if (!outcome.ok) {
                    JSONObject()
                        .put("ok", false)
                        .put("code", outcome.code ?: "download-failed")
                        .put("category", outcome.category ?: JSONObject.NULL)
                        .toString()
                } else {
                    JSONObject()
                        .put("ok", true)
                        .put("fileName", outcome.fileName ?: "activity.fit")
                        .put("size", outcome.size)
                        .put("fitBase64", outcome.fitBase64 ?: "")
                        .toString()
                }
            } catch (_: Exception) {
                JSONObject()
                    .put("ok", false)
                    .put("code", "download-failed")
                    .put("category", "unexpected-error")
                    .toString()
            }
            resolveCallback(callbackId, payload)
        }
    }

    @JavascriptInterface
    fun scheduleSync(reason: String, delayMs: String, callbackId: String) {
        if (!enabled(callbackId)) return
        scope.launch {
            val delay = delayMs.trim().toLongOrNull()?.coerceIn(0L, 24L * 60L * 60L * 1000L) ?: 0L
            val runnable = BuildConfig.GARMIN_PERSONAL_API && store.hasApiKey()
            if (runnable) {
                GarminSyncScheduler.schedule(appContext, GarminSyncPlan.normalizeReason(reason), delay)
            }
            resolveCallback(
                callbackId,
                JSONObject().put("ok", true).put("scheduled", runnable).toString(),
            )
        }
    }

    @JavascriptInterface
    fun cancelScheduledSync(callbackId: String) {
        if (!enabled(callbackId)) return
        scope.launch {
            try { GarminSyncScheduler.cancelScheduled(appContext) } catch (_: Exception) { /* best effort */ }
            resolveCallback(callbackId, JSONObject().put("ok", true).toString())
        }
    }

    @JavascriptInterface
    fun configureSync(configJson: String, callbackId: String) {
        if (!enabled(callbackId)) return
        scope.launch {
            val saved = try {
                val json = JSONObject(configJson)
                val config = GarminSyncPlan.SyncConfig(
                    syncHealth = json.optBoolean("syncHealth", true),
                    syncActivities = json.optBoolean("syncActivities", true),
                    days = json.optInt("days", GarminSyncPlan.DEFAULT_DAYS),
                    recentDays = json.optInt("recentDays", GarminSyncPlan.DEFAULT_RECENT_DAYS),
                    activityLimit = json.optInt("activityLimit", GarminSyncPlan.DEFAULT_ACTIVITY_LIMIT),
                )
                syncMetadata.saveConfig(config)
            } catch (_: Exception) {
                false
            }
            resolveCallback(
                callbackId,
                JSONObject().put("ok", saved).toString(),
            )
        }
    }

    @JavascriptInterface
    fun getSyncStatus(callbackId: String) {
        if (!enabled(callbackId)) return
        scope.launch {
            val payload = try {
                val out = JSONObject()
                    .put("ok", true)
                    .put("available", BuildConfig.GARMIN_PERSONAL_API)
                    .put("configured", store.hasApiKey())
                    .put("hasStaged", stagedSync.hasStaged())
                    .put("storageError", store.lastFailure() ?: JSONObject.NULL)
                val meta = syncMetadata.metadata()
                for (key in meta.keys()) {
                    if (key != "ok" && key != "configured") out.put(key, meta.get(key))
                }
                out.toString()
            } catch (_: Exception) {
                JSONObject().put("ok", false).put("code", "sync-status-failed").toString()
            }
            resolveCallback(callbackId, payload)
        }
    }

    @JavascriptInterface
    fun readStagedSync(callbackId: String) {
        if (!enabled(callbackId)) return
        scope.launch {
            val payload = try {
                val staged = stagedSync.readPayload()
                if (staged == null) {
                    JSONObject().put("ok", true).put("empty", true).toString()
                } else {
                    staged.put("empty", false).toString()
                }
            } catch (_: Exception) {
                JSONObject().put("ok", false).put("code", "staged-read-failed").toString()
            }
            resolveCallback(callbackId, payload)
        }
    }

    @JavascriptInterface
    fun ackStagedSync(stagedId: String, callbackId: String) {
        if (!enabled(callbackId)) return
        scope.launch {
            val cleared = try {
                stagedSync.ack(stagedId.take(120))
            } catch (_: Exception) {
                false
            }
            resolveCallback(
                callbackId,
                JSONObject().put("ok", true).put("cleared", cleared).toString(),
            )
        }
    }

    private fun enabled(callbackId: String): Boolean {
        if (BridgeSafe.callbackId(callbackId) == null) return false
        if (BuildConfig.GARMIN_PERSONAL_API) return true
        resolveCallback(callbackId, JSONObject().put("ok", false).put("code", "disabled").toString())
        return false
    }

    private fun parseRequest(requestJson: String): GarminSyncRequest {
        val json = runCatching { JSONObject(requestJson) }.getOrElse { JSONObject() }
        val start = json.optString("startDate", "")
        val end = json.optString("endDate", "")
        return GarminSyncRequest(
            startDate = start,
            endDate = end,
            health = json.optBoolean("health", true),
            activities = json.optBoolean("activities", true),
            activityStart = json.optInt("activityStart", 0).coerceAtLeast(0),
            activityLimit = json.optInt("activityLimit", 50).coerceIn(1, GarminPersonalApiContract.ACTIVITY_PAGE_MAX),
            recentDays = json.optInt("recentDays", 0).coerceIn(0, 14),
        )
    }

    private fun resolveCallback(id: String, json: String) {
        val script = BridgeSafe.callbackScript("__gmCB", id, json) ?: return
        webView.post { webView.evaluateJavascript(script, null) }
    }
}
