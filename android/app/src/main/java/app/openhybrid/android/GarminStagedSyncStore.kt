package app.openhybrid.android

import android.content.Context
import org.json.JSONObject
import java.io.File

/**
 * Durable bounded encrypted staging for background Garmin sync results.
 * The payload is encrypted with the AndroidKeyStore Garmin key in
 * `noBackupFilesDir`, never enters SharedPreferences/backups/JS logs, and is
 * only removed after the foreground explicitly acknowledges the applied stage
 * id (transactional handoff; deterministic apply keeps retries idempotent).
 */
class GarminStagedSyncStore(context: Context) {
    private val appContext = context.applicationContext
    private val credentials = GarminCredentialStore(appContext)
    private val file = File(appContext.noBackupFilesDir, FILE_NAME)
    private val temp = File(appContext.noBackupFilesDir, "$FILE_NAME.tmp")

    companion object {
        const val FILE_NAME = "openhybrid_garmin_staged_sync.enc"
        const val MAX_ENVELOPE_CHARS = 8 * 1024 * 1024
    }

    @Synchronized
    fun hasStaged(): Boolean = file.exists() && file.length() > 0L

    @Synchronized
    fun save(payloadJson: String): Boolean {
        val bytes = payloadJson.toByteArray(Charsets.UTF_8)
        if (!GarminSyncPlan.stagedWithinLimit(bytes.size)) return false
        val envelope = credentials.encryptForStaging(payloadJson) ?: return false
        if (envelope.length > MAX_ENVELOPE_CHARS) return false
        return try {
            temp.writeText(envelope, Charsets.UTF_8)
            if (!temp.renameTo(file)) {
                file.delete()
                if (!temp.renameTo(file)) {
                    temp.delete()
                    return false
                }
            }
            true
        } catch (_: Exception) {
            temp.delete()
            false
        }
    }

    @Synchronized
    fun readPayload(): JSONObject? {
        if (!hasStaged()) return null
        return try {
            val envelope = file.readText(Charsets.UTF_8)
            val plain = credentials.decryptFromStaging(envelope, MAX_ENVELOPE_CHARS) ?: return null
            JSONObject(plain)
        } catch (_: Exception) {
            null
        }
    }

    @Synchronized
    fun ack(id: String): Boolean {
        val current = readPayload()?.optString("id").orEmpty()
        if (current.isEmpty() || current != id) return false
        return try {
            file.delete() || !file.exists()
        } catch (_: Exception) {
            false
        }
    }

    @Synchronized
    fun clear() {
        try { file.delete() } catch (_: Exception) { /* best effort */ }
        try { temp.delete() } catch (_: Exception) { /* best effort */ }
    }
}
