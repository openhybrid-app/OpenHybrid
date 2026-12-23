package app.openhybrid.android

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/**
 * Schedules the bounded Health Connect background cache only while the Health
 * module is enabled. Switching the module off cancels the unique periodic work
 * so nothing wakes up until the athlete explicitly enables it again.
 */
object HealthSyncScheduler {
    fun schedule(context: Context) {
        if (!HealthBackgroundGate.isEnabled(context)) return
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) return
        val req = PeriodicWorkRequestBuilder<HealthSyncWorker>(8, TimeUnit.HOURS)
            .setInitialDelay(8, TimeUnit.HOURS)
            .build()
        try {
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                HealthSyncWorker.WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                req,
            )
        } catch (_: Exception) {
            // WorkManager is unavailable only in stripped test contexts.
        }
    }

    fun cancel(context: Context) {
        try {
            WorkManager.getInstance(context).cancelUniqueWork(HealthSyncWorker.WORK_NAME)
        } catch (_: Exception) {
            // Best effort when the module is disabled.
        }
    }
}
