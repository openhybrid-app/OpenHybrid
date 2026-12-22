package app.openhybrid.android

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import java.io.File
import java.security.KeyStore
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

/**
 * Shared fixtures for real-device / emulator instrumentation checks. All data
 * is synthetic (no real athlete or Garmin credentials).
 */
object CredentialInstrumentationFixtures {
    const val SEED_API_KEY = "openhybrid-instrumentation-synthetic-api-key"
    const val SEED_TOKEN = "openhybrid-instrumentation-synthetic-bearer-token"
    const val REPLACEMENT_API_KEY = "openhybrid-instrumentation-synthetic-replacement-key"

    const val OTHER_PREFS = "openhybrid_instrumentation_existing_app_data"
    const val OTHER_STATE = "{\"keep\":true,\"existing\":\"app-data\"}"
    const val OTHER_FILE = "openhybrid-instrumentation-existing-data.txt"
    const val OTHER_FILE_CONTENT = "existing-app-file-data"
    const val OTHER_ALIAS = "openhybrid.instrumentation.unrelated.keystore.key"
    const val PHASE_ARG = "openhybridPhase"

    const val KEYSTORE = "AndroidKeyStore"

    fun args() = InstrumentationRegistry.getArguments()
    fun phase(): String = args().getString(PHASE_ARG).orEmpty()
    fun targetContext(): Context = InstrumentationRegistry.getInstrumentation().targetContext

    fun keyStore(): KeyStore = KeyStore.getInstance(KEYSTORE).also { it.load(null) }

    fun keystoreContains(alias: String): Boolean {
        val keyStore = keyStore()
        return keyStore.containsAlias(alias)
    }

    fun deleteKeystoreAlias(alias: String) {
        val keyStore = keyStore()
        if (keyStore.containsAlias(alias)) keyStore.deleteEntry(alias)
    }

    fun generateAesKey(alias: String): SecretKey {
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE)
        generator.init(
            KeyGenParameterSpec.Builder(
                alias,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setRandomizedEncryptionRequired(true)
                .build(),
        )
        return generator.generateKey()
    }

    /** Synthetic pre-existing OpenHybrid-style app data that credential
     * operations and an in-place APK upgrade must never delete/alter. */
    fun seedExistingData(context: Context) {
        val prefs = context.getSharedPreferences(OTHER_PREFS, Context.MODE_PRIVATE)
        assertTrue(
            prefs.edit()
                .putString("state", OTHER_STATE)
                .putLong("count", 42L)
                .commit(),
        )
        File(context.filesDir, OTHER_FILE).writeText(OTHER_FILE_CONTENT)
        deleteKeystoreAlias(OTHER_ALIAS)
        generateAesKey(OTHER_ALIAS)
    }

    fun assertExistingData(context: Context) {
        val prefs = context.getSharedPreferences(OTHER_PREFS, Context.MODE_PRIVATE)
        assertEquals(OTHER_STATE, prefs.getString("state", null))
        assertEquals(42L, prefs.getLong("count", 0L))
        val file = File(context.filesDir, OTHER_FILE)
        assertTrue("existing app file must survive", file.exists())
        assertEquals(OTHER_FILE_CONTENT, file.readText())
        assertTrue("unrelated AndroidKeyStore entry must survive", keystoreContains(OTHER_ALIAS))
    }

    fun cleanupExistingData(context: Context) {
        context.deleteSharedPreferences(OTHER_PREFS)
        File(context.filesDir, OTHER_FILE).delete()
        deleteKeystoreAlias(OTHER_ALIAS)
    }
}
