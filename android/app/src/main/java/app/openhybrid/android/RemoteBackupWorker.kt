package app.openhybrid.android

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.time.Instant
import java.util.concurrent.TimeUnit

/** Production adapter between RemoteBackupStore and the pure uploader. */
class ProductionRemoteUploadStore(private val store: RemoteBackupStore) : RemoteUploadStore {
    override fun pendingMeta(): RemoteBackupSafe.PendingMeta? = store.readPendingMeta()
    override fun pendingFile(): File = store.pendingFile
    override fun readConfig(): StoredRemoteConfig? = store.readConfig()
    override fun attemptInFlight(): Boolean = store.attemptInFlight()
    override fun recordAttempt(at: String) = store.recordAttempt(at)
    override fun recordSuccess(meta: RemoteBackupSafe.PendingMeta, uploadedName: String, at: String) {
        store.recordSuccess(meta, uploadedName, at)
    }
    override fun recordFailure(code: String?, message: String?, at: String) = store.recordFailure(code, message, at)
    override fun clearPending() = store.clearPending()
}

/**
 * WorkManager scheduling for optional encrypted remote backups. Android wakes
 * the worker even when the WebView is closed; capture of a fresh coherent
 * snapshot happens in the app when it is open, and the worker retries/uploads
 * a staged encrypted archive with bounded exponential backoff.
 */
object RemoteBackupScheduler {
    const val PERIODIC_WORK = "openhybrid-remote-backup-periodic"
    const val UPLOAD_WORK = "openhybrid-remote-backup-upload"

    private fun constraints(wifiOnly: Boolean, chargingOnly: Boolean): Constraints {
        val builder = Constraints.Builder()
            .setRequiredNetworkType(if (wifiOnly) NetworkType.UNMETERED else NetworkType.CONNECTED)
        if (chargingOnly) builder.setRequiresCharging(true)
        return builder.build()
    }

    fun apply(context: Context) {
        val store = RemoteBackupStore(context)
        val manager = WorkManager.getInstance(context)
        val schedule = store.schedule()
        if (!store.isConfigured() || schedule == "off") {
            manager.cancelUniqueWork(PERIODIC_WORK)
            return
        }
        val intervalDays = if (schedule == "weekly") 7L else 1L
        val request = PeriodicWorkRequestBuilder<RemoteBackupWorker>(intervalDays, TimeUnit.DAYS)
            .setConstraints(constraints(store.wifiOnly(), store.chargingOnly()))
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        manager.enqueueUniquePeriodicWork(PERIODIC_WORK, ExistingPeriodicWorkPolicy.UPDATE, request)
    }

    fun enqueueUpload(context: Context): Boolean {
        val store = RemoteBackupStore(context)
        if (!store.isConfigured() || !store.hasPendingFile()) return false
        val request = OneTimeWorkRequestBuilder<RemoteBackupWorker>()
            .setConstraints(constraints(store.wifiOnly(), store.chargingOnly()))
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(UPLOAD_WORK, ExistingWorkPolicy.KEEP, request)
        return true
    }

    fun cancelUpload(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(UPLOAD_WORK)
    }

    fun cancelAll(context: Context) {
        val manager = WorkManager.getInstance(context)
        manager.cancelUniqueWork(PERIODIC_WORK)
        manager.cancelUniqueWork(UPLOAD_WORK)
    }
}

class RemoteBackupWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val context = applicationContext
        val store = RemoteBackupStore(context)
        if (!store.isConfigured() || !store.hasPendingFile()) return@withContext Result.success()
        val outcome = synchronized(UPLOAD_LOCK) {
            val uploader = RemoteBackupUploader(
                store = ProductionRemoteUploadStore(store),
                transportFactory = { config -> WebDavClient(config.webDavConfig()) },
                now = { Instant.now() },
            )
            uploader.upload()
        }
        when {
            outcome.status == "success" || outcome.status == "no-pending" -> Result.success()
            outcome.status == "failed" && outcome.retryable && runAttemptCount < MAX_RETRY_ATTEMPTS -> Result.retry()
            // Keep the staged archive for the next periodic/manual retry; the
            // user-visible error is recorded and no false success is claimed.
            else -> Result.success()
        }
    }

    companion object {
        private const val MAX_RETRY_ATTEMPTS = 4
        val UPLOAD_LOCK = Any()
    }
}
