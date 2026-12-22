package app.openhybrid.android

import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Sanitised failure category from the AES-GCM envelope layer. Never contains
 * credentials, tokens, ciphertext or raw provider exception messages.
 */
class CredentialCipherException(val category: String) : Exception(category)

/**
 * AES-256-GCM envelope used by GarminCredentialStore. Pure JVM so the crypto
 * round-trip, tamper rejection and unique-IV properties are unit-tested; the
 * AndroidKeyStore-backed SecretKey is supplied by the store at runtime.
 *
 * Encryption lets the provider generate the IV (`Cipher.init` without a
 * GCMParameterSpec). Android Keystore keys created with
 * `setRandomizedEncryptionRequired(true)` MUST use a provider-generated IV;
 * supplying an app-generated IV there throws
 * `InvalidAlgorithmParameterException` and broke credential storage. The IV is
 * then read back from the initialised cipher and stored in the envelope.
 * Decryption consumes that stored IV, which Android Keystore permits.
 *
 * Format: base64(iv) + "." + base64(ciphertext+tag). Never logs or exposes the
 * plaintext.
 */
object CredentialCipher {
    private const val TRANSFORMATION = "AES/GCM/NoPadding"
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128
    const val IV_UNAVAILABLE = "iv-unavailable"

    fun encrypt(plaintext: String, key: SecretKey): String {
        require(plaintext.isNotEmpty()) { "empty secret" }
        // nosemgrep: kotlin.lang.security.gcm-detection.gcm-detection -- encryption has no caller IV; the provider generates a fresh random 12-byte IV for every call (see class docs and CredentialCipherTest).
        val cipher = Cipher.getInstance(TRANSFORMATION)
        // No caller IV: the provider (AndroidKeyStore hardware/software key or
        // JVM AES provider) generates a fresh random IV for every encryption.
        cipher.init(Cipher.ENCRYPT_MODE, key)
        val iv = cipher.iv
        if (iv == null || iv.size != IV_BYTES) {
            throw CredentialCipherException(IV_UNAVAILABLE)
        }
        val ciphertext = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        val encoder = Base64.getEncoder()
        return encoder.encodeToString(iv) + "." + encoder.encodeToString(ciphertext)
    }

    fun decrypt(envelope: String, key: SecretKey, maxEnvelopeChars: Int = 8192): String? {
        if (envelope.isEmpty() || envelope.length > maxEnvelopeChars.coerceAtLeast(1)) return null
        return try {
            val parts = envelope.split('.')
            if (parts.size != 2) return null
            val decoder = Base64.getDecoder()
            val iv = decoder.decode(parts[0])
            val ciphertext = decoder.decode(parts[1])
            if (iv.size != IV_BYTES || ciphertext.isEmpty()) return null
            // nosemgrep: kotlin.lang.security.gcm-detection.gcm-detection -- decrypt deliberately consumes the 12-byte IV stored with this envelope; the IV is validated above and tampering is unit-tested.
            val cipher = Cipher.getInstance(TRANSFORMATION)
            // nosemgrep: kotlin.lang.security.gcm-detection.gcm-detection -- stored per-envelope IV, never reused for a second encryption.
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, iv))
            String(cipher.doFinal(ciphertext), Charsets.UTF_8)
        } catch (_: Exception) {
            null
        }
    }
}
