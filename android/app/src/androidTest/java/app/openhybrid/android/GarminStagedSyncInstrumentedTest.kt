package app.openhybrid.android

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.json.JSONObject
import java.io.File

/**
 * Genuine AndroidKeyStore coverage for the durable staged handoff and
 * non-sensitive automatic-sync metadata. Payloads below are synthetic.
 */
@RunWith(AndroidJUnit4::class)
class GarminStagedSyncInstrumentedTest {
    private lateinit var context: Context
    private lateinit var staged: GarminStagedSyncStore
    private lateinit var metadata: GarminSyncMetadataStore
    private lateinit var credentials: GarminCredentialStore

    @Before
    fun setUp() {
        context = CredentialInstrumentationFixtures.targetContext()
        credentials = GarminCredentialStore(context)
        staged = GarminStagedSyncStore(context)
        metadata = GarminSyncMetadataStore(context)
        staged.clear()
        metadata.clear()
        credentials.clear()
        CredentialInstrumentationFixtures.cleanupExistingData(context)
        assertTrue(credentials.saveApiKey(CredentialInstrumentationFixtures.SEED_API_KEY))
    }

    @After
    fun tearDown() {
        staged.clear()
        metadata.clear()
        credentials.clear()
        CredentialInstrumentationFixtures.cleanupExistingData(context)
    }

    private fun stageFile() = File(context.noBackupFilesDir, GarminStagedSyncStore.FILE_NAME)

    private fun payload(id: String = "sync_1000_1"): String = JSONObject().apply {
        put("ok", true)
        put("id", id)
        put("stagedAt", 1000L)
        put("reason", "periodic")
        put("results", org.json.JSONArray().put(JSONObject().apply {
            put("endpoint", "dailySummaries")
            put("status", 200)
            put("body", "{\"userSummaries\":[{\"calendarDate\":\"2026-12-21\",\"totalSteps\":8421}]}")
        }))
    }.toString()

    @Test
    fun stagesEncryptedPayloadOutsidePreferencesAndSurvivesStoreRecreation() {
        val raw = payload("sync_1234_99")
        assertTrue(staged.save(raw))
        assertTrue(staged.hasStaged())
        val file = stageFile()
        assertTrue("stage must live in noBackupFilesDir", file.exists())
        assertTrue(file.parentFile?.absolutePath == context.noBackupFilesDir.absolutePath)
        val onDisk = file.readText()
        assertFalse("stage must never contain plaintext health values", onDisk.contains("8421"))
        assertFalse(onDisk.contains("dailySummaries"))
        assertFalse(onDisk.contains(CredentialInstrumentationFixtures.SEED_API_KEY))
        val loaded = GarminStagedSyncStore(context).readPayload()
        assertNotNull(loaded)
        assertEquals("sync_1234_99", loaded!!.optString("id"))
        staged.clear()
        assertNull(staged.readPayload())
    }

    @Test
    fun readsStagedPayloadAndAcknowledgesOnlyTheExactStageId() {
        assertTrue(staged.save(payload("sync_2000_1")))
        val recreated = GarminStagedSyncStore(context)
        val loaded = recreated.readPayload()
        assertNotNull(loaded)
        assertEquals("sync_2000_1", loaded!!.optString("id"))
        assertEquals(true, loaded.optBoolean("ok"))
        assertEquals("periodic", loaded.optString("reason"))

        // Wrong/exact missing ids never delete the pending stage.
        assertFalse(recreated.ack("sync_other"))
        assertTrue(recreated.hasStaged())
        assertTrue(recreated.ack("sync_2000_1"))
        assertFalse(recreated.hasStaged())
        assertFalse(stageFile().exists())
        assertNull(recreated.readPayload())
    }

    @Test
    fun rejectsOversizeStagesAndDegradesCorruptFilesWithoutCrashing() {
        assertFalse(staged.save(""))
        val huge = "x".repeat(GarminSyncPlan.MAX_STAGED_BYTES + 1)
        assertFalse(staged.save(huge))
        assertFalse(staged.hasStaged())

        assertTrue(staged.save(payload("sync_3000_1")))
        stageFile().writeText("not-a-valid-envelope")
        assertNull(staged.readPayload())
        assertFalse(staged.ack("sync_3000_1"))
        staged.clear()
        assertFalse(staged.hasStaged())
    }

    @Test
    fun metadataStoresBoundedScopeAndSanitisedFailuresOnly() {
        val defaults = metadata.config()
        assertEquals(true, defaults.syncHealth)
        assertEquals(true, defaults.syncActivities)
        assertEquals(GarminSyncPlan.DEFAULT_DAYS, defaults.days)
        assertEquals(GarminSyncPlan.DEFAULT_ACTIVITY_LIMIT, defaults.activityLimit)

        assertTrue(metadata.saveConfig(GarminSyncPlan.SyncConfig(
            syncHealth = false, syncActivities = true, days = 900, recentDays = 99, activityLimit = 9999,
        )))
        val saved = metadata.config()
        assertFalse(saved.syncHealth)
        assertEquals(90, saved.days)
        assertEquals(14, saved.recentDays)
        assertEquals(GarminSyncPlan.MAX_ACTIVITY_LIMIT, saved.activityLimit)

        metadata.recordAttempt(" Post-Workout ", 5000L)
        assertEquals(5000L, metadata.lastAttemptAt())
        metadata.recordFailure("Network Error: secret=leak", 6000L, "periodic")
        val failed = metadata.metadata()
        assertEquals("networkerrorsecretleak", failed.optString("lastError"))
        assertFalse(failed.toString().contains(CredentialInstrumentationFixtures.SEED_API_KEY))
        assertFalse(failed.toString().contains("dailySummaries"))

        val zone = java.time.ZoneId.of("Australia/Sydney")
        metadata.recordSuccess(7000L, zone.id, GarminSyncPlan.SyncWindow("2026-12-08", "2026-12-21", 14), 4, "periodic", staged = true)
        val ok = metadata.metadata()
        assertEquals(0, ok.optInt("consecutiveFailures"))
        assertEquals("2026-12-08", ok.optString("lastStartDate"))
        assertEquals("2026-12-21", ok.optString("lastEndDate"))
        assertEquals(4, ok.optInt("lastResultCount"))
        assertFalse(ok.has("lastError"))
        val prefs = context.getSharedPreferences(GarminSyncMetadataStore.PREFS_NAME, Context.MODE_PRIVATE)
        assertFalse(prefs.all.values.any { it.toString().contains("8421") })
        metadata.clear()
        assertEquals(0L, metadata.lastAttemptAt())
    }
}
