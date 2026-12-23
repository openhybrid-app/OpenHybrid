package app.openhybrid.android

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/** WorkManager scheduling for native Garmin sync. No foreground service or
 * polling loop is introduced; periodic work is deferred and network-gated. */
object GarminSyncScheduler {
    const val UNIQUE_ONCE = "openhybrid_garmin_sync_once"
    const val UNIQUE_PERIODIC = "openhybrid_garmin_periodic_sync"
    const val TAG = "openhybrid_garmin_sync"

    private fun networkConstraints(): Constraints = Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED)
        .build()

    fun canRun(context: Context): Boolean =
        BuildConfig.GARMIN_PERSONAL_API
            && HealthBackgroundGate.isEnabled(context)
            && GarminCredentialStore(context).hasApiKey()

    fun schedule(context: Context, reason: String, delayMs: Long = 0L) {
        if (!HealthBackgroundGate.isEnabled(context)) {
            cancelScheduled(context)
            return
        }
        if (!canRun(context)) return
        val safeReason = GarminSyncPlan.normalizeReason(reason)
        val delay = delayMs.coerceIn(0L, TimeUnit.DAYS.toMillis(1))
        val request = OneTimeWorkRequestBuilder<GarminSyncWorker>()
            .setConstraints(networkConstraints())
            .setInitialDelay(delay, TimeUnit.MILLISECONDS)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30L, TimeUnit.SECONDS)
            .setInputData(Data.Builder().putString(GarminSyncWorker.KEY_REASON, safeReason).build())
            .addTag(TAG)
            .build()
        try {
            WorkManager.getInstance(context).enqueueUniqueWork(
                UNIQUE_ONCE,
                ExistingWorkPolicy.REPLACE,
                request,
            )
        } catch (_: Exception) {
            // WorkManager is unavailable only in stripped test contexts.
        }
    }

    fun schedulePeriodic(context: Context) {
        if (!BuildConfig.GARMIN_PERSONAL_API) return
        if (!HealthBackgroundGate.isEnabled(context)) {
            try {
                WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_PERIODIC)
            } catch (_: Exception) {
                // Best effort when the module is disabled.
            }
            return
        }
        val request = PeriodicWorkRequestBuilder<GarminSyncWorker>(
            GarminSyncPlan.PERIODIC_HOURS,
            TimeUnit.HOURS,
        )
            .setConstraints(networkConstraints())
            .setInputData(Data.Builder().putString(GarminSyncWorker.KEY_REASON, "periodic").build())
            .addTag(TAG)
            .build()
        try {
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                UNIQUE_PERIODIC,
                ExistingPeriodicWorkPolicy.KEEP,
                request,
            )
        } catch (_: Exception) {
            // Diagnostic scheduling only.
        }
    }

    fun cancelScheduled(context: Context) {
        try {
            WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_ONCE)
        } catch (_: Exception) {
            // Best effort when foreground work supersedes a deferred retry.
        }
    }

    fun cancel(context: Context) {
        try {
            WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_ONCE)
            WorkManager.getInstance(context).cancelUniqueWork(UNIQUE_PERIODIC)
        } catch (_: Exception) {
            // Best effort on disconnect.
        }
    }
}
