package app.openhybrid.android

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import java.security.SecureRandom
import java.time.Instant
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Android Keystore-backed secret storage for the WebDAV app password and the
 * backup encryption password. Only these two device-bound secrets live here;
 * they are never written to appState, localStorage, logs, backups, public
 * preferences or exported diagnostics. On a replacement device the athlete
 * re-enters their own WebDAV app password and the portable backup password.
 */
class SecretVault(context: Context) {
    private val prefs = context.getSharedPreferences(VAULT_PREFS, Context.MODE_PRIVATE)

    fun save(key: String, value: String): Boolean {
        if (key !in ALLOWED_KEYS) return false
        return try {
            val encrypted = encrypt(value) ?: return false
            prefs.edit().putString(key, encrypted).commit()
        } catch (_: Throwable) {
            false
        }
    }

    fun read(key: String): String? {
        if (key !in ALLOWED_KEYS) return null
        val encoded = prefs.getString(key, null) ?: return null
        return try { decrypt(encoded) } catch (_: Throwable) { null }
    }

    fun clear() {
        try { prefs.edit().clear().commit() } catch (_: Throwable) { /* best-effort */ }
        try {
            val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            if (keyStore.containsAlias(ALIAS)) keyStore.deleteEntry(ALIAS)
        } catch (_: Throwable) { /* key may not exist on this runtime */ }
    }

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        (keyStore.getEntry(ALIAS, null) as? KeyStore.SecretKeyEntry)?.secretKey?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        generator.init(spec)
        return generator.generateKey()
    }

    private fun encrypt(plain: String): String? {
        // nosemgrep: kotlin.lang.security.gcm-detection.gcm-detection -- no caller IV: Android Keystore generates a fresh random IV for each encryption; the IV is stored in the envelope below.
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
        val iv = cipher.iv
        val encrypted = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
        val encoder = Base64.getEncoder()
        return encoder.encodeToString(iv) + ":" + encoder.encodeToString(encrypted)
    }

    private fun decrypt(encoded: String): String? {
        val parts = RemoteBackupSafe.vaultEnvelopeParts(encoded) ?: return null
        val decoder = Base64.getDecoder()
        val iv = decoder.decode(parts.first)
        val data = decoder.decode(parts.second)
        if (iv.size != 12 || data.isEmpty()) return null
        // nosemgrep: kotlin.lang.security.gcm-detection.gcm-detection -- decrypt uses the single IV stored with this envelope; it is never reused for encryption.
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        // nosemgrep: kotlin.lang.security.gcm-detection.gcm-detection -- per-envelope stored IV; fresh encryption IVs are provider-generated above.
        cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), GCMParameterSpec(128, iv))
        return cipher.doFinal(data).toString(Charsets.UTF_8)
    }

    companion object {
        private const val VAULT_PREFS = "openhybrid_remote_backup_vault"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val ALIAS = "openhybrid_backup_vault_v1"
        const val WEBDAV_PASSWORD = "webdav_password"
        const val BACKUP_PASSWORD = "backup_password"
        private val ALLOWED_KEYS = setOf(WEBDAV_PASSWORD, BACKUP_PASSWORD)
    }
}

data class StoredRemoteConfig(
    val url: String,
    val host: String,
    val username: String,
    val password: String,
    val backupPassword: String,
    val folder: String,
    val folderParts: List<String>,
    val schedule: String,
    val wifiOnly: Boolean,
    val chargingOnly: Boolean,
    val retention: RemoteBackupSafe.RetentionSettings,
) {
    fun webDavConfig(): WebDavConfig = WebDavConfig(url, host, username, password, folder, folderParts)
}

/**
 * Public (non-secret) remote-backup preferences + Keystore-sealed secrets.
 * Pending staged upload metadata is app-private so an interrupted worker can
 * resume after process death without touching training storage.
 */
class RemoteBackupStore(private val context: Context, private val vault: SecretVault = SecretVault(context)) {
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val pendingDir: File get() = File(context.filesDir, "remote-backup-pending")
    val pendingFile: File get() = File(pendingDir, "pending.ohb")
    val downloadDir: File get() = File(context.cacheDir, "remote-backup-download")

    fun publicUrl(): String = prefs.getString(KEY_URL, "").orEmpty()
    fun publicHost(): String = prefs.getString(KEY_HOST, "").orEmpty()
    fun publicUsername(): String = prefs.getString(KEY_USERNAME, "").orEmpty()
    fun publicFolder(): String = prefs.getString(KEY_FOLDER, "").orEmpty()
    fun schedule(): String = RemoteBackupSafe.normalizeSchedule(prefs.getString(KEY_SCHEDULE, "off"))
    fun wifiOnly(): Boolean = prefs.getBoolean(KEY_WIFI_ONLY, true)
    fun chargingOnly(): Boolean = prefs.getBoolean(KEY_CHARGING_ONLY, false)
    fun retention(): RemoteBackupSafe.RetentionSettings = RemoteBackupSafe.RetentionSettings(
        daily = prefs.getInt(KEY_RETENTION_DAILY, RemoteBackupSafe.DEFAULT_DAILY),
        weekly = prefs.getInt(KEY_RETENTION_WEEKLY, RemoteBackupSafe.DEFAULT_WEEKLY),
        monthly = prefs.getInt(KEY_RETENTION_MONTHLY, RemoteBackupSafe.DEFAULT_MONTHLY),
    )

    private fun hasPublicIdentity(): Boolean = publicUrl().isNotBlank() && publicUsername().isNotBlank()

    fun readConfig(): StoredRemoteConfig? {
        if (!hasPublicIdentity()) return null
        val password = vault.read(SecretVault.WEBDAV_PASSWORD) ?: return null
        val backupPassword = vault.read(SecretVault.BACKUP_PASSWORD) ?: return null
        val normalized = try { RemoteBackupSafe.validateUrl(publicUrl()) } catch (_: Exception) { return null }
        val (folder, parts) = try { RemoteBackupSafe.normalizeFolder(publicFolder()) } catch (_: Exception) { return null }
        return StoredRemoteConfig(
            url = normalized,
            host = RemoteBackupSafe.hostOf(normalized),
            username = publicUsername(),
            password = password,
            backupPassword = backupPassword,
            folder = folder,
            folderParts = parts,
            schedule = schedule(),
            wifiOnly = wifiOnly(),
            chargingOnly = chargingOnly(),
            retention = retention(),
        )
    }

    fun isConfigured(): Boolean = readConfig() != null

    fun statusJson(): JSONObject {
        val hasPublic = hasPublicIdentity()
        val config = readConfig()
        val lastStats = prefs.getString(KEY_LAST_STATS, null)?.let { raw ->
            try { JSONObject(raw) } catch (_: Exception) { null }
        }
        val status = JSONObject()
            .put("status", if (hasPublic && config == null) "error" else "ready")
            .put("available", true)
            .put("configured", config != null)
            .put("url", publicUrl())
            .put("host", publicHost())
            .put("username", publicUsername())
            .put("folder", publicFolder())
            .put("schedule", schedule())
            .put("wifiOnly", wifiOnly())
            .put("chargingOnly", chargingOnly())
            .put("retention", retention().toJson())
            .put("hasBackupPassword", vault.read(SecretVault.BACKUP_PASSWORD) != null)
            .put("lastSuccessAt", prefs.getString(KEY_LAST_SUCCESS_AT, null) ?: JSONObject.NULL)
            .put("lastAttemptAt", prefs.getString(KEY_LAST_ATTEMPT_AT, null) ?: JSONObject.NULL)
            .put("lastError", prefs.getString(KEY_LAST_ERROR, null) ?: JSONObject.NULL)
            .put("lastErrorCode", prefs.getString(KEY_LAST_ERROR_CODE, null) ?: JSONObject.NULL)
            .put("lastUploadedName", prefs.getString(KEY_LAST_UPLOADED_NAME, null) ?: JSONObject.NULL)
            .put("lastStats", lastStats ?: JSONObject.NULL)
            .put("lastFingerprint", prefs.getString(KEY_LAST_FINGERPRINT, null) ?: JSONObject.NULL)
            .put("pendingUpload", prefs.getBoolean(KEY_PENDING_UPLOAD, false))
            .put("pendingName", prefs.getString(KEY_PENDING_NAME, null) ?: JSONObject.NULL)
            .put("scheduleDue", false)
        if (hasPublic && config == null) {
            status.put("lastError", prefs.getString(KEY_LAST_ERROR, null) ?: "Saved credentials could not be read. Reconnect the server to set the app password and backup password again.")
            status.put("lastErrorCode", prefs.getString(KEY_LAST_ERROR_CODE, null) ?: "credentials-unavailable")
        }
        return status
    }

    /** Save/replace configuration; blank passwords keep the stored value for the same endpoint. */
    fun saveConfigure(payload: JSONObject): JSONObject {
        val existing = readConfig()
        val rawUrl = payload.optString("url", "")
        val rawUsername = payload.optString("username", "")
        val normalizedUrlProbe = RemoteBackupSafe.validateUrl(rawUrl)
        val normalizedUsername = RemoteBackupSafe.validateUsername(rawUsername)
        val sameEndpoint = existing != null && existing.url == normalizedUrlProbe && existing.username == normalizedUsername
        val rawPassword = payload.optString("password", "")
        val password = if (rawPassword.isNotEmpty()) rawPassword
            else if (existing != null && sameEndpoint) existing.password
            else throw RemoteBackupSafe.ConfigException("invalid-config", "Enter the dedicated Nextcloud app password.")
        val rawBackupPassword = payload.optString("backupPassword", "")
        val backupPassword = if (rawBackupPassword.isNotEmpty()) RemoteBackupSafe.validateBackupPassword(rawBackupPassword)
            else if (existing != null) existing.backupPassword
            else throw RemoteBackupSafe.ConfigException("weak-password", "Choose a backup password so every uploaded backup is encrypted.")
        val validated = RemoteBackupSafe.validateConnection(rawUrl, rawUsername, password, payload.optString("folder", ""))
        val schedule = if (payload.has("schedule")) RemoteBackupSafe.normalizeSchedule(payload.optString("schedule", "off")) else (existing?.schedule ?: "off")
        val wifiOnly = if (payload.has("wifiOnly")) payload.optBoolean("wifiOnly", true) else (existing?.wifiOnly ?: true)
        val chargingOnly = if (payload.has("chargingOnly")) payload.optBoolean("chargingOnly", false) else (existing?.chargingOnly ?: false)
        val retention = if (payload.has("retention")) {
            RemoteBackupSafe.RetentionSettings.fromJson(payload.optJSONObject("retention"))
        } else (existing?.retention ?: RemoteBackupSafe.RetentionSettings())

        if (!vault.save(SecretVault.WEBDAV_PASSWORD, validated.password)) {
            throw RemoteBackupSafe.ConfigException("vault-failed", "Android Keystore could not protect the app password. No settings were saved.")
        }
        if (!vault.save(SecretVault.BACKUP_PASSWORD, backupPassword)) {
            throw RemoteBackupSafe.ConfigException("vault-failed", "Android Keystore could not protect the backup password. No settings were saved.")
        }
        val destinationChanged = existing == null || existing.url != validated.url || existing.username != validated.username || existing.folder != validated.folder
        val editor = prefs.edit()
            .putString(KEY_URL, validated.url)
            .putString(KEY_HOST, validated.host)
            .putString(KEY_USERNAME, validated.username)
            .putString(KEY_FOLDER, validated.folder)
            .putString(KEY_SCHEDULE, schedule)
            .putBoolean(KEY_WIFI_ONLY, wifiOnly)
            .putBoolean(KEY_CHARGING_ONLY, chargingOnly)
            .putInt(KEY_RETENTION_DAILY, retention.daily)
            .putInt(KEY_RETENTION_WEEKLY, retention.weekly)
            .putInt(KEY_RETENTION_MONTHLY, retention.monthly)
        if (destinationChanged) {
            editor.remove(KEY_LAST_SUCCESS_AT)
            editor.remove(KEY_LAST_ATTEMPT_AT)
            editor.remove(KEY_LAST_ERROR)
            editor.remove(KEY_LAST_ERROR_CODE)
            editor.remove(KEY_LAST_UPLOADED_NAME)
            editor.remove(KEY_LAST_STATS)
            editor.remove(KEY_LAST_FINGERPRINT)
            editor.remove(KEY_PENDING_UPLOAD)
            editor.remove(KEY_PENDING_NAME)
            editor.remove(KEY_PENDING_META)
            editor.remove(KEY_ATTEMPT_IN_FLIGHT)
            deletePendingFile()
        }
        editor.commit()
        return statusJson()
    }

    fun updatePrefs(payload: JSONObject): JSONObject {
        if (!hasPublicIdentity()) throw RemoteBackupSafe.ConfigException("not-configured", "Connect a backup server first.")
        val editor = prefs.edit()
        if (payload.has("schedule")) editor.putString(KEY_SCHEDULE, RemoteBackupSafe.normalizeSchedule(payload.optString("schedule", "off")))
        if (payload.has("wifiOnly")) editor.putBoolean(KEY_WIFI_ONLY, payload.optBoolean("wifiOnly", true))
        if (payload.has("chargingOnly")) editor.putBoolean(KEY_CHARGING_ONLY, payload.optBoolean("chargingOnly", false))
        if (payload.has("retention")) {
            val retention = RemoteBackupSafe.RetentionSettings.fromJson(payload.optJSONObject("retention"))
            editor.putInt(KEY_RETENTION_DAILY, retention.daily)
            editor.putInt(KEY_RETENTION_WEEKLY, retention.weekly)
            editor.putInt(KEY_RETENTION_MONTHLY, retention.monthly)
        }
        editor.commit()
        return statusJson()
    }

    fun clear() {
        deletePendingFile()
        try { downloadDir.deleteRecursively() } catch (_: Throwable) { /* best-effort */ }
        prefs.edit().clear().commit()
        vault.clear()
    }

    fun attemptInFlight(): Boolean = prefs.getBoolean(KEY_ATTEMPT_IN_FLIGHT, false)

    fun recordAttempt(at: String) {
        prefs.edit()
            .putString(KEY_LAST_ATTEMPT_AT, at)
            .putBoolean(KEY_ATTEMPT_IN_FLIGHT, true)
            .apply()
    }

    fun recordFailure(code: String?, message: String?, at: String) {
        prefs.edit()
            .putString(KEY_LAST_ATTEMPT_AT, at)
            .putBoolean(KEY_ATTEMPT_IN_FLIGHT, false)
            .putString(KEY_LAST_ERROR_CODE, code?.take(80))
            .putString(KEY_LAST_ERROR, message?.take(400))
            .putInt(KEY_CONSECUTIVE_FAILURES, prefs.getInt(KEY_CONSECUTIVE_FAILURES, 0) + 1)
            .apply()
    }

    fun recordSuccess(meta: RemoteBackupSafe.PendingMeta, uploadedName: String, at: String) {
        prefs.edit()
            .putString(KEY_LAST_SUCCESS_AT, at)
            .putString(KEY_LAST_ATTEMPT_AT, at)
            .putBoolean(KEY_ATTEMPT_IN_FLIGHT, false)
            .putString(KEY_LAST_UPLOADED_NAME, uploadedName)
            .putString(KEY_LAST_STATS, meta.statsJson)
            .putString(KEY_LAST_FINGERPRINT, meta.fingerprint)
            .remove(KEY_LAST_ERROR)
            .remove(KEY_LAST_ERROR_CODE)
            .putInt(KEY_CONSECUTIVE_FAILURES, 0)
            .apply()
    }

    fun stagePending(meta: RemoteBackupSafe.PendingMeta, stagedFile: File): Boolean {
        if (!stagedFile.exists() || stagedFile.length() <= 0L) return false
        pendingDir.mkdirs()
        val target = pendingFile
        if (target.exists()) target.delete()
        val moved = try {
            if (stagedFile.renameTo(target)) true else {
                stagedFile.copyTo(target, overwrite = true)
                stagedFile.delete()
                true
            }
        } catch (_: Throwable) { false }
        if (!moved) return false
        prefs.edit()
            .putBoolean(KEY_PENDING_UPLOAD, true)
            .putString(KEY_PENDING_NAME, meta.filename)
            .putString(KEY_PENDING_META, meta.toJson().toString())
            .putString(KEY_PENDING_CREATED_AT, meta.createdAt)
            .commit()
        return true
    }

    fun readPendingMeta(): RemoteBackupSafe.PendingMeta? {
        if (!prefs.getBoolean(KEY_PENDING_UPLOAD, false)) return null
        val meta = RemoteBackupSafe.parsePendingMeta(prefs.getString(KEY_PENDING_META, null)) ?: return null
        if (!pendingFile.exists() || pendingFile.length() <= 0L) return null
        return meta
    }

    fun hasPendingFile(): Boolean = pendingFile.exists() && pendingFile.length() > 0L

    fun clearPending() {
        deletePendingFile()
        prefs.edit()
            .remove(KEY_PENDING_UPLOAD)
            .remove(KEY_PENDING_NAME)
            .remove(KEY_PENDING_META)
            .remove(KEY_PENDING_CREATED_AT)
            .remove(KEY_ATTEMPT_IN_FLIGHT)
            .apply()
    }

    fun deletePendingFile() {
        try { if (pendingFile.exists()) pendingFile.delete() } catch (_: Throwable) { /* best-effort */ }
    }

    fun consecutiveFailures(): Int = prefs.getInt(KEY_CONSECUTIVE_FAILURES, 0)

    companion object {
        const val PREFS = "openhybrid_remote_backup"
        private const val KEY_URL = "url"
        private const val KEY_HOST = "host"
        private const val KEY_USERNAME = "username"
        private const val KEY_FOLDER = "folder"
        private const val KEY_SCHEDULE = "schedule"
        private const val KEY_WIFI_ONLY = "wifi_only"
        private const val KEY_CHARGING_ONLY = "charging_only"
        private const val KEY_RETENTION_DAILY = "retention_daily"
        private const val KEY_RETENTION_WEEKLY = "retention_weekly"
        private const val KEY_RETENTION_MONTHLY = "retention_monthly"
        private const val KEY_LAST_SUCCESS_AT = "last_success_at"
        private const val KEY_LAST_ATTEMPT_AT = "last_attempt_at"
        private const val KEY_LAST_ERROR = "last_error"
        private const val KEY_LAST_ERROR_CODE = "last_error_code"
        private const val KEY_LAST_UPLOADED_NAME = "last_uploaded_name"
        private const val KEY_LAST_STATS = "last_stats"
        private const val KEY_LAST_FINGERPRINT = "last_fingerprint"
        private const val KEY_PENDING_UPLOAD = "pending_upload"
        private const val KEY_PENDING_NAME = "pending_name"
        private const val KEY_PENDING_META = "pending_meta"
        private const val KEY_PENDING_CREATED_AT = "pending_created_at"
        private const val KEY_CONSECUTIVE_FAILURES = "consecutive_failures"
        private const val KEY_ATTEMPT_IN_FLIGHT = "attempt_in_flight"
    }
}
