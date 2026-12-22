package app.openhybrid.android

import android.content.Context
import org.json.JSONObject

/**
 * App-private non-sensitive metadata for automatic Garmin synchronisation:
 * bounded scope, timestamps, sanitised error categories and the last window.
 * Never stores credentials, bearer tokens, raw payloads or raw exceptions.
 */
class GarminSyncMetadataStore(context: Context) {
    private val prefs = context.applicationContext
        .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    companion object {
        const val PREFS_NAME = "openhybrid_garmin_sync_state"
        private const val KEY_CONFIG = "config_json"
        private const val KEY_METADATA = "metadata_json"
    }

    @Synchronized
    fun config(): GarminSyncPlan.SyncConfig {
        val raw = prefs.getString(KEY_CONFIG, null)
        if (raw.isNullOrBlank()) return GarminSyncPlan.SyncConfig()
        return try {
            val json = JSONObject(raw)
            GarminSyncPlan.SyncConfig(
                syncHealth = json.optBoolean("syncHealth", true),
                syncActivities = json.optBoolean("syncActivities", true),
                days = json.optInt("days", GarminSyncPlan.DEFAULT_DAYS),
                recentDays = json.optInt("recentDays", GarminSyncPlan.DEFAULT_RECENT_DAYS),
                activityLimit = json.optInt("activityLimit", GarminSyncPlan.DEFAULT_ACTIVITY_LIMIT),
            ).normalized()
        } catch (_: Exception) {
            GarminSyncPlan.SyncConfig()
        }
    }

    @Synchronized
    fun saveConfig(config: GarminSyncPlan.SyncConfig): Boolean {
        val normalized = config.normalized()
        val json = JSONObject()
            .put("syncHealth", normalized.syncHealth)
            .put("syncActivities", normalized.syncActivities)
            .put("days", normalized.days)
            .put("recentDays", normalized.recentDays)
            .put("activityLimit", normalized.activityLimit)
            .toString()
        return try {
            prefs.edit().putString(KEY_CONFIG, json).commit()
        } catch (_: Exception) {
            false
        }
    }

    @Synchronized
    fun metadata(): JSONObject {
        val raw = prefs.getString(KEY_METADATA, null)
        if (raw.isNullOrBlank()) return JSONObject()
        return try { JSONObject(raw) } catch (_: Exception) { JSONObject() }
    }

    private fun update(mutator: (JSONObject) -> Unit) {
        val json = metadata()
        mutator(json)
        try {
            prefs.edit().putString(KEY_METADATA, json.toString()).commit()
        } catch (_: Exception) {
            // Metadata is diagnostic only; never block a sync for it.
        }
    }

    @Synchronized
    fun lastAttemptAt(): Long = metadata().optLong("lastAttemptAt", 0L).takeIf { it > 0L } ?: 0L

    @Synchronized
    fun recordAttempt(reason: String, nowMs: Long) {
        update { json ->
            json.put("lastAttemptAt", nowMs)
            json.put("lastReason", GarminSyncPlan.normalizeReason(reason))
        }
    }

    @Synchronized
    fun recordSuccess(nowMs: Long, zoneId: String, window: GarminSyncPlan.SyncWindow, resultCount: Int, reason: String, staged: Boolean) {
        update { json ->
            json.put("lastAttemptAt", nowMs)
            json.put("lastSuccessAt", nowMs)
            json.put("lastReason", GarminSyncPlan.normalizeReason(reason))
            json.put("lastTimeZone", zoneId)
            json.put("lastStartDate", window.startDate)
            json.put("lastEndDate", window.endDate)
            json.put("lastResultCount", resultCount.coerceIn(0, 10000))
            json.put("consecutiveFailures", 0)
            if (staged) json.put("lastStagedAt", nowMs)
            json.remove("lastError")
        }
    }

    @Synchronized
    fun recordFailure(code: String?, nowMs: Long, reason: String) {
        val safe = (code ?: "sync-failed")
            .lowercase()
            .filter { it in 'a'..'z' || it in '0'..'9' || it == '-' }
            .take(40)
            .ifEmpty { "sync-failed" }
        update { json ->
            json.put("lastAttemptAt", nowMs)
            json.put("lastReason", GarminSyncPlan.normalizeReason(reason))
            json.put("lastError", safe)
            json.put("consecutiveFailures", (json.optInt("consecutiveFailures", 0) + 1).coerceAtMost(99))
        }
    }

    @Synchronized
    fun clear() {
        try { prefs.edit().clear().commit() } catch (_: Exception) { /* best effort */ }
    }
}
