package app.openhybrid.android

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import org.json.JSONObject
import java.time.Instant

/**
 * Bounded background Health Connect cache for the supported-field contract.
 *
 * Scheduled every 8 hours by MainActivity.scheduleHealthSync() while the app is
 * installed. It reads ONLY fields currently granted AND supported by
 * HealthFieldContract and stores a small last-24h snapshot (never entire
 * history) in app-private SharedPreferences. The shared appState is still
 * hydrated through the JS bridge; this snapshot gives Connected services a
 * truthful "last background check" and a fast baseline without duplicating the
 * full health store in native storage.
 */
class HealthSyncWorker(
    private val appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        if (!HealthBackgroundGate.isEnabled(appContext)) return Result.success()
        if (HealthConnectClient.getSdkStatus(appContext) != HealthConnectClient.SDK_AVAILABLE) {
            return Result.success()
        }
        return try {
            val client = HealthConnectClient.getOrCreate(appContext)
            val end = Instant.now()
            val start = end.minusSeconds(24L * 3600)
            val range = TimeRangeFilter.between(start, end)
            val granted = runCatching { client.permissionController.getGrantedPermissions() }
                .getOrDefault(emptySet())
            val readable = HealthFieldContract.grantedFields(granted)

            val snapshot = JSONObject().apply {
                put("syncedAt", end.toString())
                put("grantedFields", org.json.JSONArray(readable))
                if ("steps" in readable) {
                    runCatching {
                        client.readRecords(ReadRecordsRequest(StepsRecord::class, range))
                            .records.sumOf { it.count }
                    }.onSuccess { put("steps", it) }
                }
                if ("sleep" in readable) {
                    runCatching {
                        client.readRecords(ReadRecordsRequest(SleepSessionRecord::class, range))
                            .records.sumOf { it.endTime.toEpochMilli() - it.startTime.toEpochMilli() }
                    }.onSuccess { put("sleepMs", it) }
                }
                if ("restingHR" in readable) {
                    runCatching {
                        client.readRecords(ReadRecordsRequest(RestingHeartRateRecord::class, range))
                            .records.lastOrNull()?.beatsPerMinute
                    }.onSuccess { if (it != null) put("restingHeartRate", it) }
                }
                if ("hrv" in readable) {
                    runCatching {
                        client.readRecords(ReadRecordsRequest(HeartRateVariabilityRmssdRecord::class, range))
                            .records.lastOrNull()?.heartRateVariabilityMillis
                    }.onSuccess { if (it != null) put("hrvRmssd", it) }
                }
                put("fieldCount", readable.size)
            }.toString()

            appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit().putString(KEY_SNAPSHOT, snapshot).apply()

            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }

    companion object {
        const val PREFS_NAME   = "health_background_cache"
        const val KEY_SNAPSHOT = "last_snapshot"
        const val WORK_NAME    = "health_periodic_sync"
    }
}
