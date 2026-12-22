package app.openhybrid.android

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Seed phase run while the base APK is installed, before `adb install -r`
 * upgrades in place to the corrected APK. Deliberately uses only platform
 * APIs so it also runs against the previous (pre-hotfix) target APK.
 */
@RunWith(AndroidJUnit4::class)
class GarminCredentialUpgradeSeedInstrumentedTest {
    @Test
    fun seedExistingAppDataBeforeInPlaceUpgrade() {
        assumeTrue(
            "upgrade seed only runs in the upgrade-seed phase",
            CredentialInstrumentationFixtures.phase() == "upgrade-seed",
        )
        val context = CredentialInstrumentationFixtures.targetContext()
        CredentialInstrumentationFixtures.cleanupExistingData(context)
        CredentialInstrumentationFixtures.seedExistingData(context)
        CredentialInstrumentationFixtures.assertExistingData(context)
    }
}
