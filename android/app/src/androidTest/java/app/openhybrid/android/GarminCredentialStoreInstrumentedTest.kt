package app.openhybrid.android

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec

/**
 * Genuine AndroidKeyStore instrumentation coverage (runs only on an Android
 * device/emulator, not the JVM). All credentials below are synthetic.
 */
@RunWith(AndroidJUnit4::class)
class GarminCredentialStoreInstrumentedTest {
    private lateinit var context: Context
    private lateinit var store: GarminCredentialStore

    @Before
    fun setUp() {
        context = CredentialInstrumentationFixtures.targetContext()
        store = GarminCredentialStore(context)
        store.clear()
        prefs().edit().clear().commit()
        CredentialInstrumentationFixtures.cleanupExistingData(context)
    }

    @After
    fun tearDown() {
        store.clear()
        prefs().edit().clear().commit()
        CredentialInstrumentationFixtures.cleanupExistingData(context)
    }

    private fun prefs() =
        context.getSharedPreferences(GarminCredentialStore.PREFS_NAME, Context.MODE_PRIVATE)

    private fun secretKey(alias: String = GarminCredentialStore.KEY_ALIAS) =
        (CredentialInstrumentationFixtures.keyStore().getEntry(alias, null) as java.security.KeyStore.SecretKeyEntry).secretKey

    @Test
    fun generatesAndroidKeystoreKeyAndEncryptsDecryptsWithProviderIv() {
        assertFalse(CredentialInstrumentationFixtures.keystoreContains(GarminCredentialStore.KEY_ALIAS))
        assertTrue(store.saveApiKey(CredentialInstrumentationFixtures.SEED_API_KEY))
        assertTrue(CredentialInstrumentationFixtures.keystoreContains(GarminCredentialStore.KEY_ALIAS))
        assertNull(store.lastFailure())

        val key = secretKey()
        // Randomized encryption must stay enabled: caller-provided IVs are
        // rejected by this real AndroidKeyStore key.
        var callerIvRejected = false
        try {
            Cipher.getInstance("AES/GCM/NoPadding").init(
                Cipher.ENCRYPT_MODE,
                key,
                GCMParameterSpec(128, ByteArray(12)),
            )
        } catch (_: Exception) {
            callerIvRejected = true
        }
        assertTrue("AndroidKeyStore must reject caller-provided IVs", callerIvRejected)

        val first = CredentialCipher.encrypt("keystore-credential", key)
        val second = CredentialCipher.encrypt("keystore-credential", key)
        assertNotEquals("provider must generate a fresh IV per encryption", first, second)
        assertEquals("keystore-credential", CredentialCipher.decrypt(first, key))
        assertEquals(12, Base64.getDecoder().decode(first.substringBefore('.')).size)

        assertEquals(CredentialInstrumentationFixtures.SEED_API_KEY, store.loadApiKey())
        val rawValues = prefs().all.values.map { it.toString() }
        assertTrue("prefs must not contain plaintext API key", rawValues.none { it.contains(CredentialInstrumentationFixtures.SEED_API_KEY) })
        val envelope = prefs().getString("api_key_envelope", null)
        assertNotNull(envelope)
        assertEquals(2, envelope!!.split('.').size)
    }

    @Test
    fun apiKeyAndTokenPersistAcrossStoreRecreationAndRespectExpiry() {
        val now = System.currentTimeMillis()
        val expiresAt = now + 24L * 60L * 60L * 1000L
        assertTrue(store.saveApiKey(CredentialInstrumentationFixtures.SEED_API_KEY))
        assertTrue(store.saveToken(CredentialInstrumentationFixtures.SEED_TOKEN, expiresAt))
        assertNull(store.lastFailure())

        val recreated = GarminCredentialStore(context)
        assertEquals(CredentialInstrumentationFixtures.SEED_API_KEY, recreated.loadApiKey())
        val loaded = recreated.loadToken(now)
        assertNotNull(loaded)
        assertEquals(CredentialInstrumentationFixtures.SEED_TOKEN, loaded!!.accessToken)
        assertEquals(expiresAt, loaded.expiresAtMs)
        // One-hour refresh margin: exactly 1h remaining is already stale.
        assertNotNull(recreated.loadToken(expiresAt - 60L * 60L * 1000L - 1L))
        assertNull(recreated.loadToken(expiresAt - 60L * 60L * 1000L))
        assertNull(recreated.loadToken(expiresAt))
        assertNull(recreated.loadToken(expiresAt + 1L))

        val rawValues = prefs().all.values.map { it.toString() }
        assertTrue(rawValues.none { it.contains(CredentialInstrumentationFixtures.SEED_API_KEY) })
        assertTrue(rawValues.none { it.contains(CredentialInstrumentationFixtures.SEED_TOKEN) })

        // A near-expiry token is not treated as cached.
        assertTrue(recreated.saveToken("near-expiry-token", now + 30L * 60L * 1000L))
        assertNull(recreated.loadToken(now))
    }

    @Test
    fun replacingCredentialsReplacesEnvelopesAndInvalidatesOldToken() {
        val now = System.currentTimeMillis()
        val expiresAt = now + 24L * 60L * 60L * 1000L
        assertTrue(store.saveApiKey(CredentialInstrumentationFixtures.SEED_API_KEY))
        assertTrue(store.saveToken(CredentialInstrumentationFixtures.SEED_TOKEN, expiresAt))
        val oldEnvelope = prefs().getString("api_key_envelope", null)

        assertTrue(store.saveApiKey(CredentialInstrumentationFixtures.REPLACEMENT_API_KEY))
        val newEnvelope = prefs().getString("api_key_envelope", null)
        assertNotNull(newEnvelope)
        assertNotEquals(oldEnvelope, newEnvelope)
        assertEquals(CredentialInstrumentationFixtures.REPLACEMENT_API_KEY, store.loadApiKey())
        assertNull("replacing the API key invalidates the cached token", store.loadToken(now))
        assertNull(prefs().getString("token_envelope", null))
        assertFalse(prefs().contains("token_expires_at_ms"))

        assertTrue(store.saveToken("first-token", expiresAt))
        assertTrue(store.saveToken("second-token", expiresAt + 5_000L))
        val replaced = store.loadToken(now)
        assertNotNull(replaced)
        assertEquals("second-token", replaced!!.accessToken)
        assertEquals(expiresAt + 5_000L, replaced.expiresAtMs)
    }

    @Test
    fun disconnectSecurelyDeletesCiphertextAndKeystoreKey() {
        val now = System.currentTimeMillis()
        assertTrue(store.saveApiKey(CredentialInstrumentationFixtures.SEED_API_KEY))
        assertTrue(store.saveToken(CredentialInstrumentationFixtures.SEED_TOKEN, now + 24L * 60L * 60L * 1000L))
        val oldEnvelope = prefs().getString("api_key_envelope", null)
        assertNotNull(oldEnvelope)
        val oldKey = secretKey()

        assertTrue(store.clear())
        assertFalse(CredentialInstrumentationFixtures.keystoreContains(GarminCredentialStore.KEY_ALIAS))
        assertTrue(prefs().all.isEmpty())
        assertNull(store.loadApiKey())
        assertNull(store.loadToken(now))

        // A newly generated key must not decrypt the old ciphertext.
        assertTrue(store.saveApiKey(CredentialInstrumentationFixtures.REPLACEMENT_API_KEY))
        val newKey = secretKey()
        assertNull(CredentialCipher.decrypt(oldEnvelope!!, newKey))
        assertFalse(oldKey.encoded?.contentEquals(newKey.encoded ?: ByteArray(0)) == true)
    }

    @Test
    fun preservesExistingAppDataAndUnrelatedKeystoreEntries() {
        CredentialInstrumentationFixtures.seedExistingData(context)
        CredentialInstrumentationFixtures.assertExistingData(context)

        val now = System.currentTimeMillis()
        assertTrue(store.saveApiKey(CredentialInstrumentationFixtures.SEED_API_KEY))
        assertTrue(store.saveToken(CredentialInstrumentationFixtures.SEED_TOKEN, now + 24L * 60L * 60L * 1000L))
        assertTrue(store.saveApiKey(CredentialInstrumentationFixtures.REPLACEMENT_API_KEY))
        CredentialInstrumentationFixtures.assertExistingData(context)
        assertTrue(store.clear())
        CredentialInstrumentationFixtures.assertExistingData(context)
    }

    @Test
    fun reportsFixedSanitisedCategoriesForTokenAndKeyStorageFailures() {
        assertFalse(
            store.saveToken(
                CredentialInstrumentationFixtures.SEED_TOKEN,
                System.currentTimeMillis() + 24L * 60L * 60L * 1000L,
            ),
        )
        assertEquals(GarminCredentialStore.FAILURE_KEY_MISSING, store.lastFailure())
        assertFalse(store.saveApiKey("invalid key with whitespace"))
        assertEquals(GarminCredentialStore.FAILURE_INVALID_KEY, store.lastFailure())
        assertFalse(store.saveToken("", System.currentTimeMillis()))
        assertEquals(GarminCredentialStore.FAILURE_INVALID_TOKEN, store.lastFailure())
        val category = store.lastFailure().orEmpty()
        assertTrue(category.isNotEmpty())
        assertFalse(category.contains(CredentialInstrumentationFixtures.SEED_API_KEY))
        assertFalse(category.contains(CredentialInstrumentationFixtures.SEED_TOKEN))
    }

    @Test
    fun readsExistingEnvelopeFormatAfterUpgradeWithoutRewritingAppData() {
        // Simulate data already stored by the previous envelope format under
        // the Keystore key alias, then read it with a fresh store instance.
        CredentialInstrumentationFixtures.seedExistingData(context)
        assertTrue(store.clear())
        val key = CredentialInstrumentationFixtures.generateAesKey(GarminCredentialStore.KEY_ALIAS)
        val apiEnvelope = CredentialCipher.encrypt(CredentialInstrumentationFixtures.SEED_API_KEY, key)
        val tokenEnvelope = CredentialCipher.encrypt(CredentialInstrumentationFixtures.SEED_TOKEN, key)
        val expiresAt = System.currentTimeMillis() + 24L * 60L * 60L * 1000L
        assertTrue(
            prefs().edit()
                .putString("api_key_envelope", apiEnvelope)
                .putString("token_envelope", tokenEnvelope)
                .putLong("token_expires_at_ms", expiresAt)
                .commit(),
        )

        val upgraded = GarminCredentialStore(context)
        assertEquals(CredentialInstrumentationFixtures.SEED_API_KEY, upgraded.loadApiKey())
        val token = upgraded.loadToken(System.currentTimeMillis())
        assertNotNull(token)
        assertEquals(CredentialInstrumentationFixtures.SEED_TOKEN, token!!.accessToken)
        assertEquals(expiresAt, token.expiresAtMs)
        CredentialInstrumentationFixtures.assertExistingData(context)
    }
}
