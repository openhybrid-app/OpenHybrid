package app.openhybrid.android

import java.io.File
import java.time.Instant

data class RemoteUploadOutcome(
    val status: String,
    val code: String? = null,
    val message: String? = null,
    val retryable: Boolean = false,
    val uploadedName: String? = null,
    val deleted: List<String> = emptyList(),
    val pruneWarning: Boolean = false,
)

interface RemoteUploadStore {
    fun pendingMeta(): RemoteBackupSafe.PendingMeta?
    fun pendingFile(): File
    fun readConfig(): StoredRemoteConfig?
    fun attemptInFlight(): Boolean
    fun recordAttempt(at: String)
    fun recordSuccess(meta: RemoteBackupSafe.PendingMeta, uploadedName: String, at: String)
    fun recordFailure(code: String?, message: String?, at: String)
    fun clearPending()
}

/**
 * Atomic, verified and resumable upload of one staged encrypted archive:
 *   1. delete a stale `.part` temporary object from an interrupted attempt;
 *   2. PUT the staged bytes to `<name>.part` and verify the remote size;
 *   3. MOVE to the unique final name with Overwrite:F and verify the final size;
 *   4. only then apply retention to positively identified automatic backups.
 *
 * If the process died after MOVE but before prefs were updated, the persisted
 * in-flight marker lets the next attempt recognise the already-uploaded final
 * object (same expected length) instead of failing or overwriting anything.
 */
class RemoteBackupUploader(
    private val store: RemoteUploadStore,
    private val transportFactory: (StoredRemoteConfig) -> WebDavTransport,
    private val now: () -> Instant = { Instant.now() },
) {
    fun upload(): RemoteUploadOutcome {
        val meta = store.pendingMeta() ?: return RemoteUploadOutcome("no-pending")
        val file = store.pendingFile()
        if (!file.exists() || file.length() <= 0L) {
            store.clearPending()
            return RemoteUploadOutcome(
                "failed", "pending-corrupt",
                "The pending backup file is missing. Use Back up now to create a new one.", false,
            )
        }
        val config = store.readConfig()
        if (config == null) {
            val at = now().toString()
            store.recordFailure("not-configured", "The remote backup is not configured. Reconnect the server, then try again.", at)
            return RemoteUploadOutcome(
                "failed", "not-configured",
                "The remote backup is not configured. Reconnect the server, then try again.", false,
            )
        }
        val transport = transportFactory(config)
        val interrupted = store.attemptInFlight()
        val at = now().toString()
        store.recordAttempt(at)
        val tempName = "${meta.filename}.part"
        var moved = false
        try {
            transport.ensureFolder()
            val existingFinal = try { transport.remoteSize(meta.filename) } catch (_: Throwable) { null }
            if (existingFinal != null) {
                if (interrupted && existingFinal == file.length()) {
                    // A previous process committed the final MOVE and died before
                    // recording success; the expected file is already in place.
                    moved = true
                } else {
                    throw WebDavException(
                        "conflict",
                        "A backup with this name already exists on the server. Use Back up now to create a new unique backup.",
                        412, false,
                    )
                }
            }
            if (!moved) {
                try { transport.delete(tempName) } catch (_: Throwable) { /* stale temp may not exist */ }
                transport.put(tempName, file)
                val tempSize = transport.remoteSize(tempName)
                if (tempSize == null || tempSize != file.length()) {
                    throw WebDavException(
                        "verification-failed",
                        "The uploaded backup did not match the expected size on the server. Nothing was replaced.",
                        null, true,
                    )
                }
                transport.move(tempName, meta.filename)
                moved = true
                val finalSize = transport.remoteSize(meta.filename)
                if (finalSize == null || finalSize != file.length()) {
                    // This unique name was created by this attempt; remove the
                    // unverified object so a retry can succeed and previous
                    // known-good backups remain untouched.
                    try { transport.delete(meta.filename) } catch (_: Throwable) { /* best-effort */ }
                    throw WebDavException(
                        "verification-failed",
                        "The uploaded backup is on the server but its size did not match. It was not treated as a successful backup.",
                        null, true,
                    )
                }
            }

            var deleted = emptyList<String>()
            var pruneWarning = false
            try {
                val names = mutableSetOf(meta.filename)
                for (entry in transport.listBackups()) names.add(entry.name)
                val toDelete = RemoteBackupSafe.retentionToDelete(names, config.retention)
                val removed = ArrayList<String>()
                for (name in toDelete) {
                    if (name == meta.filename) continue
                    val parsed = RemoteBackupSafe.parseRemoteName(name) ?: continue
                    if (!parsed.managed) continue
                    try {
                        transport.delete(name)
                        removed.add(name)
                    } catch (_: Throwable) {
                        pruneWarning = true
                    }
                }
                deleted = removed
            } catch (_: Throwable) {
                pruneWarning = true
            }

            store.recordSuccess(meta, meta.filename, at)
            store.clearPending()
            return RemoteUploadOutcome(
                "success",
                uploadedName = meta.filename,
                deleted = deleted,
                pruneWarning = pruneWarning,
            )
        } catch (error: Throwable) {
            val failure = when (error) {
                is WebDavException -> error
                else -> WebDavException(
                    "error",
                    error.message ?: "The remote backup upload failed.",
                    null, true,
                )
            }
            if (!moved) {
                try { transport.delete(tempName) } catch (_: Throwable) { /* best-effort cleanup */ }
            }
            store.recordFailure(failure.code, failure.message, at)
            return RemoteUploadOutcome(
                "failed", failure.code, failure.message, failure.retryable,
            )
        }
    }
}
