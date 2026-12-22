package app.openhybrid.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class CredentialCipherTest {
    private fun key(): SecretKey {
        val generator = KeyGenerator.getInstance("AES")
        generator.init(256)
        return generator.generateKey()
    }

    @Test
    fun roundTripsSecretsAndUsesAFreshIvEachTime() {
        val secret = key()
        val plain = "garmin-personal-api-key-value"
        val first = CredentialCipher.encrypt(plain, secret)
        val second = CredentialCipher.encrypt(plain, secret)
        assertNotEquals(first, second)
        assertEquals(plain, CredentialCipher.decrypt(first, secret))
        assertEquals(plain, CredentialCipher.decrypt(second, secret))
        // Envelope never contains the plaintext; the stored IV is 12 bytes.
        assert(!first.contains(plain))
        assertEquals(12, Base64.getDecoder().decode(first.substringBefore('.')).size)
    }

    @Test
    fun decryptsExistingEnvelopeFormatWithStoredIv() {
        val secret = key()
        val iv = ByteArray(12) { (it + 1).toByte() }
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, secret, GCMParameterSpec(128, iv))
        val ciphertext = cipher.doFinal("legacy-format-secret".toByteArray(Charsets.UTF_8))
        val encoder = Base64.getEncoder()
        val envelope = encoder.encodeToString(iv) + "." + encoder.encodeToString(ciphertext)
        assertEquals("legacy-format-secret", CredentialCipher.decrypt(envelope, secret))
    }

    @Test
    fun rejectsTamperingWrongKeyAndMalformedEnvelopes() {
        val secret = key()
        val envelope = CredentialCipher.encrypt("secret-token", secret)
        val parts = envelope.split('.')
        val tampered = parts[0] + "." + parts[1].dropLast(2) + "AA"
        assertNull(CredentialCipher.decrypt(tampered, secret))
        assertNull(CredentialCipher.decrypt(envelope, key()))
        assertNull(CredentialCipher.decrypt("", secret))
        assertNull(CredentialCipher.decrypt("no-dot", secret))
        assertNull(CredentialCipher.decrypt("a.b", secret))
        assertNull(CredentialCipher.decrypt("a".repeat(8193), secret))
        assertNull(CredentialCipher.decrypt("", secret, maxEnvelopeChars = 0))
    }
}
