package app.openhybrid.android

import android.content.Context
import androidx.lifecycle.Observer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.work.WorkInfo
import androidx.work.WorkManager
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * Verifies the native Health module gate that mirrors the JS switch: turning
 * it off persists app-privately, blocks Garmin background scheduling and
 * cancels queued WorkManager work; turning it back on resumes normal gating.
 * Synthetic credential only; no provider network call is made.
 */
@RunWith(AndroidJUnit4::class)
class HealthBackgroundGateInstrumentedTest {
    private lateinit var context: Context
    private lateinit var credentials: GarminCredentialStore

    @Before
    fun setUp() {
        context = CredentialInstrumentationFixtures.targetContext()
        credentials = GarminCredentialStore(context)
        HealthBackgroundGate.setEnabled(context, true)
        credentials.clear()
        assertTrue(credentials.saveApiKey(CredentialInstrumentationFixtures.SEED_API_KEY))
    }

    @After
    fun tearDown() {
        HealthBackgroundGate.setEnabled(context, true)
        credentials.clear()
    }

    @Test
    fun disabledGatePersistsBlocksSchedulingAndReenableResumes() {
        // Enabled by default: Garmin background work may run when configured.
        assertTrue(HealthBackgroundGate.isEnabled(context))
        if (BuildConfig.GARMIN_PERSONAL_API) {
            assertTrue(GarminSyncScheduler.canRun(context))
        }

        // Disable: persisted flag blocks scheduling and cancels queued work.
        assertTrue(HealthBackgroundGate.setEnabled(context, false))
        assertFalse(HealthBackgroundGate.isEnabled(context))
        assertFalse(GarminSyncScheduler.canRun(context))
        if (BuildConfig.GARMIN_PERSONAL_API) {
            // Scheduling while disabled must not enqueue runnable work.
            GarminSyncScheduler.schedule(context, "background", 0L)
            val infos = workInfos(GarminSyncScheduler.UNIQUE_ONCE)
            assertTrue(
                "disabled gate must leave no runnable Garmin work",
                infos.none { it.state == WorkInfo.State.ENQUEUED || it.state == WorkInfo.State.RUNNING },
            )
        }

        // A fresh store/read still observes the explicit disablement.
        val prefs = context.getSharedPreferences(HealthBackgroundGate.PREFS_NAME, Context.MODE_PRIVATE)
        assertFalse(prefs.getBoolean(HealthBackgroundGate.KEY_ENABLED, true))

        // Re-enable: preference is cleared and normal scheduling gate resumes.
        assertTrue(HealthBackgroundGate.setEnabled(context, true))
        assertTrue(HealthBackgroundGate.isEnabled(context))
        if (BuildConfig.GARMIN_PERSONAL_API) {
            assertTrue(GarminSyncScheduler.canRun(context))
            GarminSyncScheduler.schedule(context, "background", 60_000L)
            val infos = workInfos(GarminSyncScheduler.UNIQUE_ONCE)
            assertTrue(
                "re-enabled gate should enqueue deferred Garmin work",
                infos.any { it.state == WorkInfo.State.ENQUEUED || it.state == WorkInfo.State.RUNNING },
            )
            GarminSyncScheduler.cancelScheduled(context)
        }
    }

    private fun workInfos(name: String): List<WorkInfo> {
        val live = WorkManager.getInstance(context).getWorkInfosForUniqueWorkLiveData(name)
        val latch = CountDownLatch(1)
        val result = AtomicReference<List<WorkInfo>>(emptyList())
        val observer = Observer<List<WorkInfo>> { value ->
            result.set(value ?: emptyList())
            latch.countDown()
        }
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        instrumentation.runOnMainSync { live.observeForever(observer) }
        try {
            latch.await(5, TimeUnit.SECONDS)
        } finally {
            instrumentation.runOnMainSync { live.removeObserver(observer) }
        }
        return result.get()
    }
}
