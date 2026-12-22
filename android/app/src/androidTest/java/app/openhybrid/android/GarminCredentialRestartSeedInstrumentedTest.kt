package app.openhybrid.android

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Phase 1 of the process-restart persistence contract. Run through
 * `scripts/android-personal-upgrade-check.sh` (or am instrument with
 * `-e openhybridPhase restart-seed`), then force-stop the app and run
 * [GarminCredentialRestartVerifyInstrumentedTest] in a fresh process.
 */
@RunWith(AndroidJUnit4::class)
class GarminCredentialRestartSeedInstrumentedTest {
    @Test
    fun seedCredentialsAndExistingDataBeforeProcessRestart() {
        assumeTrue(
            "restart seed only runs in the restart-seed phase",
            CredentialInstrumentationFixtures.phase() == "restart-seed",
        )
        val context = CredentialInstrumentationFixtures.targetContext()
        CredentialInstrumentationFixtures.cleanupExistingData(context)
        val store = GarminCredentialStore(context)
        assertTrue(store.clear())
        assertTrue(store.saveApiKey(CredentialInstrumentationFixtures.SEED_API_KEY))
        assertTrue(
            store.saveToken(
                CredentialInstrumentationFixtures.SEED_TOKEN,
                System.currentTimeMillis() + 24L * 60L * 60L * 1000L,
            ),
        )
        CredentialInstrumentationFixtures.seedExistingData(context)
    }
}
