package app.openhybrid.android

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.time.ZoneId

/**
 * Durable native Garmin sync for closed/backgrounded WebView states. It uses
 * the existing Keystore-backed credential store and whitelisted Personal API
 * client directly, stages the bounded result encrypted for foreground handoff
 * and records only non-sensitive sync metadata. No credentials or raw payloads
 * are logged or placed in OutputData.
 */
class GarminSyncWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        if (!BuildConfig.GARMIN_PERSONAL_API) return Result.success()
        val context = applicationContext
        if (!HealthBackgroundGate.isEnabled(context)) return Result.success()
        val store = GarminCredentialStore(context)
        if (!store.hasApiKey()) return Result.success()

        val reason = GarminSyncPlan.normalizeReason(inputData.getString(KEY_REASON))
        val now = System.currentTimeMillis()
        val metadata = GarminSyncMetadataStore(context)
        if (GarminSyncPlan.shouldSkip(reason, metadata.lastAttemptAt(), now)) {
            return Result.success()
        }
        val config = metadata.config()
        val zone = ZoneId.systemDefault()
        val window = GarminSyncPlan.window(now, zone, config.days)
        val request = GarminSyncRequest(
            startDate = window.startDate,
            endDate = window.endDate,
            health = config.syncHealth,
            activities = config.syncActivities,
            activityStart = 0,
            activityLimit = config.activityLimit,
            recentDays = config.recentDays,
        )
        metadata.recordAttempt(reason, now)

        val outcome = withContext(Dispatchers.IO) {
            try {
                GarminPersonalApiClient(store).sync(request)
            } catch (_: Exception) {
                GarminPersonalApiClient.SyncOutcome(ok = false, code = "network-error")
            }
        }
        if (!outcome.ok) {
            val code = outcome.code ?: "sync-failed"
            metadata.recordFailure(code, System.currentTimeMillis(), reason)
            return if (GarminSyncPlan.retryableError(code) && runAttemptCount < MAX_RUN_ATTEMPTS) {
                Result.retry()
            } else {
                Result.success()
            }
        }

        val stagedAt = System.currentTimeMillis()
        val payload = JSONObject().apply {
            put("ok", true)
            put("id", "sync_${stagedAt}_${System.nanoTime()}")
            put("stagedAt", stagedAt)
            put("reason", reason)
            put("request", JSONObject().apply {
                put("startDate", window.startDate)
                put("endDate", window.endDate)
                put("health", config.syncHealth)
                put("activities", config.syncActivities)
                put("activityLimit", config.activityLimit)
                put("recentDays", config.recentDays)
            })
            put("results", JSONArray().apply {
                for (result in outcome.results) {
                    put(JSONObject().apply {
                        put("endpoint", result.endpoint)
                        put("start", result.start ?: JSONObject.NULL)
                        put("end", result.end ?: JSONObject.NULL)
                        put("status", result.status)
                        put("body", result.body ?: JSONObject.NULL)
                    })
                }
            })
        }.toString()

        val staged = GarminStagedSyncStore(context).save(payload)
        if (!staged) {
            metadata.recordFailure("stage-write-failed", stagedAt, reason)
            return if (runAttemptCount < 2) Result.retry() else Result.success()
        }
        metadata.recordSuccess(stagedAt, zone.id, window, outcome.results.size, reason, staged = true)
        return Result.success()
    }

    companion object {
        const val KEY_REASON = "reason"
        const val MAX_RUN_ATTEMPTS = 3
    }
}
