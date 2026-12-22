package app.openhybrid.android

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Android Keystore-backed storage for the Garmin Personal API key and cached
 * bearer token.
 *
 * Security boundaries:
 *  - Both values are encrypted with an AES-256-GCM key generated inside
 *    AndroidKeyStore (non-exportable, randomized-encryption-required so the
 *    provider generates every IV). Only ciphertext envelopes live in
 *    app-private SharedPreferences.
 *  - Never returned to JavaScript after saving; never logged; never written to
 *    appState, backup/export, the WebView or the state mirror.
 *  - allowBackup=false + dataExtractionRules already exclude app data from
 *    Android backups and device transfer; `clear()` also deletes the Keystore
 *    key entry so a removed credential is unrecoverable.
 *  - The caller performs all network calls; this store only holds secrets.
 *  - Exceptions are reduced to fixed sanitised failure categories exposed via
 *    `lastFailure()` for diagnostics; no key, token, ciphertext or raw
 *    provider message is ever returned or logged.
 */
class GarminCredentialStore(context: Context) {
    private val appContext = context.applicationContext
    private val prefs = appContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    /** Last sanitised storage failure category; cleared by a successful save/clear. */
    @Volatile
    private var lastFailureCategory: String? = null

    companion object {
        const val PREFS_NAME = "openhybrid_garmin_personal_credentials"
        const val KEY_ALIAS = "openhybrid.garmin.personal.api.v1"
        private const val KEY_API = "api_key_envelope"
        private const val KEY_TOKEN = "token_envelope"
        private const val KEY_TOKEN_EXPIRY = "token_expires_at_ms"
        private const val KEYSTORE = "AndroidKeyStore"

        // Fixed, non-sensitive diagnostic categories. Never raw exceptions.
        const val FAILURE_INVALID_KEY = "invalid-key"
        const val FAILURE_INVALID_TOKEN = "invalid-token"
        const val FAILURE_KEYSTORE_UNAVAILABLE = "keystore-unavailable"
        const val FAILURE_KEY_GENERATION_FAILED = "key-generation-failed"
        const val FAILURE_KEY_MISSING = "key-missing"
        const val FAILURE_ENCRYPTION_FAILED = "encryption-failed"
        const val FAILURE_DECRYPTION_FAILED = "decryption-failed"
        const val FAILURE_PREFERENCES_READ_FAILED = "preferences-read-failed"
        const val FAILURE_PREFERENCES_WRITE_FAILED = "preferences-write-failed"
        const val FAILURE_CLEAR_FAILED = "clear-failed"
    }

    /** Last sanitised storage failure category for diagnostics (never a secret). */
    fun lastFailure(): String? = lastFailureCategory

    /** Encrypt bounded staged sync data for the durable native handoff. */
    @Synchronized
    fun encryptForStaging(plaintext: String): String? {
        val secret = secretKey(create = false) ?: return null
        return encryptSecret(plaintext, secret)
    }

    /** Decrypt bounded staged sync data; defaults keep the credential envelope
     * size limit unchanged when callers use the two-argument form. */
    @Synchronized
    fun decryptFromStaging(envelope: String, maxEnvelopeChars: Int = 8 * 1024 * 1024): String? {
        val secret = secretKey(create = false) ?: return null
        val plain = CredentialCipher.decrypt(envelope, secret, maxEnvelopeChars)
        if (plain == null) lastFailureCategory = FAILURE_DECRYPTION_FAILED
        return plain
    }

    @Synchronized
    private fun keyStoreOrNull(): KeyStore? {
        return try {
            KeyStore.getInstance(KEYSTORE).also { it.load(null) }
        } catch (_: Exception) {
            lastFailureCategory = FAILURE_KEYSTORE_UNAVAILABLE
            null
        }
    }

    @Synchronized
    private fun secretKey(create: Boolean): SecretKey? {
        val keyStore = keyStoreOrNull() ?: return null
        val existing = try {
            (keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry)?.secretKey
        } catch (_: Exception) {
            lastFailureCategory = FAILURE_KEYSTORE_UNAVAILABLE
            return null
        }
        if (existing != null) return existing
        if (!create) {
            lastFailureCategory = FAILURE_KEY_MISSING
            return null
        }
        return try {
            val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
            generator.init(
                KeyGenParameterSpec.Builder(
                    KEY_ALIAS,
                    KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
                )
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    // Keep Android's randomized-encryption guarantee: the
                    // provider generates the IV, never the app.
                    .setRandomizedEncryptionRequired(true)
                    .build(),
            )
            generator.generateKey()
        } catch (_: Exception) {
            lastFailureCategory = FAILURE_KEY_GENERATION_FAILED
            null
        }
    }

    private fun encryptSecret(plaintext: String, secret: SecretKey): String? {
        return try {
            CredentialCipher.encrypt(plaintext, secret)
        } catch (error: CredentialCipherException) {
            lastFailureCategory = error.category
            null
        } catch (_: Exception) {
            lastFailureCategory = FAILURE_ENCRYPTION_FAILED
            null
        }
    }

    @Synchronized
    fun saveApiKey(rawKey: String): Boolean {
        val key = GarminPersonalApiContract.normalizeApiKey(rawKey)
        if (key == null) {
            lastFailureCategory = FAILURE_INVALID_KEY
            return false
        }
        val secret = secretKey(create = true) ?: return false
        val envelope = encryptSecret(key, secret) ?: return false
        val committed = try {
            // Replacing a key invalidates any cached bearer token from the old key.
            prefs.edit()
                .putString(KEY_API, envelope)
                .remove(KEY_TOKEN)
                .remove(KEY_TOKEN_EXPIRY)
                .commit()
        } catch (_: Exception) {
            false
        }
        if (!committed) {
            lastFailureCategory = FAILURE_PREFERENCES_WRITE_FAILED
            return false
        }
        lastFailureCategory = null
        return true
    }

    @Synchronized
    fun hasApiKey(): Boolean = loadApiKey() != null

    @Synchronized
    fun loadApiKey(): String? {
        val envelope = try {
            prefs.getString(KEY_API, null)
        } catch (_: Exception) {
            lastFailureCategory = FAILURE_PREFERENCES_READ_FAILED
            return null
        } ?: return null
        val secret = secretKey(create = false) ?: return null
        val key = CredentialCipher.decrypt(envelope, secret)
        if (key == null) {
            lastFailureCategory = FAILURE_DECRYPTION_FAILED
            return null
        }
        return key
    }

    @Synchronized
    fun saveToken(token: String, expiresAtMs: Long): Boolean {
        if (token.isEmpty() || token.length > 8192) {
            lastFailureCategory = FAILURE_INVALID_TOKEN
            return false
        }
        val secret = secretKey(create = false) ?: return false
        val envelope = encryptSecret(token, secret) ?: return false
        val committed = try {
            prefs.edit()
                .putString(KEY_TOKEN, envelope)
                .putLong(KEY_TOKEN_EXPIRY, expiresAtMs)
                .commit()
        } catch (_: Exception) {
            false
        }
        if (!committed) {
            lastFailureCategory = FAILURE_PREFERENCES_WRITE_FAILED
            return false
        }
        lastFailureCategory = null
        return true
    }

    @Synchronized
    fun loadToken(nowMs: Long = System.currentTimeMillis()): GarminBearerToken? {
        val envelope = try {
            prefs.getString(KEY_TOKEN, null)
        } catch (_: Exception) {
            lastFailureCategory = FAILURE_PREFERENCES_READ_FAILED
            return null
        } ?: return null
        val expiresAt = try {
            prefs.getLong(KEY_TOKEN_EXPIRY, 0L)
        } catch (_: Exception) {
            lastFailureCategory = FAILURE_PREFERENCES_READ_FAILED
            return null
        }
        // Refresh one hour before expiry, matching the official Personal API
        // client. An expired or malformed cache is ignored.
        if (expiresAt - nowMs <= 60L * 60L * 1000L) return null
        val secret = secretKey(create = false) ?: return null
        val token = CredentialCipher.decrypt(envelope, secret)
        if (token == null) {
            lastFailureCategory = FAILURE_DECRYPTION_FAILED
            return null
        }
        return GarminBearerToken(token, expiresAt)
    }

    @Synchronized
    fun clearToken() {
        val committed = try {
            prefs.edit().remove(KEY_TOKEN).remove(KEY_TOKEN_EXPIRY).commit()
        } catch (_: Exception) {
            false
        }
        if (!committed) lastFailureCategory = FAILURE_PREFERENCES_WRITE_FAILED
    }

    /** Forget both the key, token cache and the Keystore key entry.
     * Returns false if ciphertext or the Keystore entry could not be removed. */
    @Synchronized
    fun clear(): Boolean {
        var prefsCleared = false
        try {
            prefsCleared = prefs.edit().clear().commit()
        } catch (_: Exception) {
            prefsCleared = false
        }
        var keyDeleted = false
        try {
            val keyStore = KeyStore.getInstance(KEYSTORE)
            keyStore.load(null)
            if (keyStore.containsAlias(KEY_ALIAS)) keyStore.deleteEntry(KEY_ALIAS)
            keyDeleted = !keyStore.containsAlias(KEY_ALIAS)
        } catch (_: Exception) {
            keyDeleted = false
        }
        if (!prefsCleared || !keyDeleted) {
            lastFailureCategory = FAILURE_CLEAR_FAILED
            return false
        }
        lastFailureCategory = null
        return true
    }
}
