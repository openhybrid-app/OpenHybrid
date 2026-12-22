package app.openhybrid.android

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Phase 2 of the process-restart persistence contract and the verification
 * phase of the in-place APK upgrade contract. Runs in a fresh process (after
 * force-stop or `adb install -r`) and never runs during an ordinary
 * `connectedDebugAndroidTest` invocation without a phase argument.
 */
@RunWith(AndroidJUnit4::class)
class GarminCredentialRestartVerifyInstrumentedTest {
    @Test
    fun verifyCredentialsAndExistingDataAfterRestartOrUpgrade() {
        val phase = CredentialInstrumentationFixtures.phase()
        assumeTrue(
            "verify only runs in a restart-verify/upgrade-verify phase",
            phase == "restart-verify" || phase == "upgrade-verify",
        )
        val context = CredentialInstrumentationFixtures.targetContext()
        val store = GarminCredentialStore(context)

        if (phase == "restart-verify") {
            assertEquals(CredentialInstrumentationFixtures.SEED_API_KEY, store.loadApiKey())
            val token = store.loadToken()
            assertNotNull("cached token must survive an app process restart", token)
            assertEquals(CredentialInstrumentationFixtures.SEED_TOKEN, token!!.accessToken)
            assertTrue(token.expiresAtMs > System.currentTimeMillis() + 60L * 60L * 1000L)
            CredentialInstrumentationFixtures.assertExistingData(context)

            // Replacement persists and invalidates the old cached token.
            assertTrue(store.saveApiKey(CredentialInstrumentationFixtures.REPLACEMENT_API_KEY))
            assertEquals(CredentialInstrumentationFixtures.REPLACEMENT_API_KEY, store.loadApiKey())
            assertNull(store.loadToken())
            CredentialInstrumentationFixtures.assertExistingData(context)
        } else {
            // The in-place upgrade must preserve the base install's app data
            // as well as the production package identity.
            CredentialInstrumentationFixtures.assertExistingData(context)
            assertEquals("app.openhybrid.android", context.packageName)
            val packageInfo = context.packageManager.getPackageInfo(context.packageName, 0)
            assertTrue("upgraded versionCode must be positive", packageInfo.longVersionCode > 0L)

            // The corrected store must now work on the upgraded install.
            assertTrue(store.clear())
            assertTrue(store.saveApiKey(CredentialInstrumentationFixtures.SEED_API_KEY))
            assertTrue(
                store.saveToken(
                    CredentialInstrumentationFixtures.SEED_TOKEN,
                    System.currentTimeMillis() + 24L * 60L * 60L * 1000L,
                ),
            )
            val recreated = GarminCredentialStore(context)
            assertEquals(CredentialInstrumentationFixtures.SEED_API_KEY, recreated.loadApiKey())
            assertEquals(CredentialInstrumentationFixtures.SEED_TOKEN, recreated.loadToken()?.accessToken)
            CredentialInstrumentationFixtures.assertExistingData(context)
        }

        // Disconnect securely deletes ciphertext + Keystore key without
        // touching existing OpenHybrid app data.
        assertTrue(store.clear())
        assertFalse(CredentialInstrumentationFixtures.keystoreContains(GarminCredentialStore.KEY_ALIAS))
        assertNull(store.loadApiKey())
        assertNull(store.loadToken())
        CredentialInstrumentationFixtures.assertExistingData(context)
        CredentialInstrumentationFixtures.cleanupExistingData(context)
    }
}
