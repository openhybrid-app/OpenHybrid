package app.openhybrid.android

import android.app.Notification
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.ParcelFileDescriptor
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Real-device/emulator instrumentation for the native workout notification:
 * channel creation, active/rest/paused card rendering, receiver Pause/Resume/
 * Add30/Skip actions, ordered event queue, privacy visibility, stale action
 * protection and dismissal cleanup. Not a JVM substitute — these assertions
 * inspect the system NotificationManager's posted notifications.
 */
@RunWith(AndroidJUnit4::class)
class WorkoutLiveNotificationInstrumentedTest {
    private lateinit var context: Context
    private lateinit var nm: NotificationManager

    private fun grantNotifications() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            runCatching {
                val pfd = InstrumentationRegistry.getInstrumentation().uiAutomation
                    .executeShellCommand("pm grant ${context.packageName} android.permission.POST_NOTIFICATIONS")
                ParcelFileDescriptor.AutoCloseInputStream(pfd).use { it.readBytes() }
            }
        }
        runCatching {
            val pfd = InstrumentationRegistry.getInstrumentation().uiAutomation
                .executeShellCommand("cmd appops set ${context.packageName} POST_NOTIFICATION allow")
            ParcelFileDescriptor.AutoCloseInputStream(pfd).use { it.readBytes() }
        }
    }

    @Before
    fun setUp() {
        context = InstrumentationRegistry.getInstrumentation().targetContext
        nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        grantNotifications()
        WorkoutLiveNotification.createChannel(context)
        WorkoutLiveNotification.cancel(context)
        waitUntil { active() == null }
    }

    @After
    fun tearDown() {
        WorkoutLiveNotification.cancel(context)
    }

    private fun latestSeq(): Int {
        val arr = JSONArray(WorkoutLiveNotification.consumeEvents(context, 0))
        return if (arr.length() == 0) 0 else arr.getJSONObject(arr.length() - 1).getInt("seq")
    }

    private fun active(): Notification? = nm.activeNotifications
        .firstOrNull { it.id == WorkoutLiveNotification.NOTIFICATION_ID }?.notification

    private fun waitUntil(timeoutMs: Long = 3000, condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            if (condition()) return
            Thread.sleep(40)
        }
    }

    private fun activePayload(now: Long, paused: Boolean = false, rest: JSONObject? = null): String =
        JSONObject().apply {
            put("v", 1)
            put("enabled", true)
            put("sessionKey", "session:instrumented")
            put("workoutTitle", "Upper Strength")
            put("startedAt", if (paused) 0L else now - 120_000L)
            put("setsDone", 2)
            put("setsTotal", 10)
            put("nextText", "Bench Press · S3")
            put("sound", true)
            put("visibility", "private")
            put("paused", paused)
            put("pausedAt", if (paused) now - 5_000L else 0L)
            put("pausedMs", 0L)
            put("activeMs", if (paused) 115_000L else 0L)
            if (rest != null) put("rest", rest) else put("rest", JSONObject.NULL)
        }.toString()

    private fun restPayload(now: Long, id: String = "rest_inst"): JSONObject =
        JSONObject().apply {
            put("id", id)
            put("lift", "Bench Press")
            put("setNumber", 3)
            put("setTotal", 10)
            put("endsAt", now + 120_000L)
            put("totalSec", 180)
            put("remainingSec", 120)
            put("paused", false)
            put("silent", false)
            put("pausedByWorkout", false)
        }

    @Test
    fun ongoingAndRestAlertsShareTheReturnToWorkoutIntent() {
        val intent = WorkoutLiveNotification.openWorkoutIntent(context)
        assertEquals(WorkoutLiveNotification.ACTION_OPEN_WORKOUT, intent.action)
        assertEquals(MainActivity::class.java.name, intent.component?.className)
        assertTrue(intent.flags and android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP != 0)
        assertTrue(intent.flags and android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP != 0)
        val first = WorkoutLiveNotification.openPendingIntent(context)
        val second = WorkoutLiveNotification.openPendingIntent(context)
        assertEquals(first, second)
    }

    @Test
    fun activeCardPostsWithChronometerPauseAndReturnActions() {
        val now = System.currentTimeMillis()
        WorkoutLiveNotification.sync(context, activePayload(now))
        waitUntil { active() != null }
        val posted = active()
        assertNotNull("active workout notification must post", posted)
        assertEquals(WorkoutLiveNotification.CHANNEL_ID, posted!!.channelId)
        assertEquals(Notification.CATEGORY_WORKOUT, posted.category)
        assertTrue(posted.flags and Notification.FLAG_ONGOING_EVENT != 0)
        assertTrue(posted.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
        assertEquals(2, posted.actions.size)
        assertEquals("Pause workout", posted.actions[0].title)
        assertEquals("Return to workout", posted.actions[1].title)
        assertEquals("OpenHybrid · Upper Strength", posted.extras.getCharSequence(Notification.EXTRA_TITLE).toString())
        assertTrue(posted.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains("2/10 sets"))
        // Android 16 promotion request is attached and falls back gracefully.
        if (Build.VERSION.SDK_INT >= 36) {
            assertTrue(posted.extras.getBoolean("android.requestPromotedOngoing", false))
        }
        val channel = nm.getNotificationChannel(WorkoutLiveNotification.CHANNEL_ID)
        assertNotNull(channel)
        assertEquals(NotificationManager.IMPORTANCE_LOW, channel!!.importance)
    }

    @Test
    fun receiverPauseResumeFreezesAndReconcilesOrderedEvents() {
        val now = System.currentTimeMillis()
        val baseline = latestSeq()
        WorkoutLiveNotification.sync(context, activePayload(now))
        waitUntil { active()?.actions?.any { it.title == "Pause workout" } == true }
        val receiver = WorkoutLiveActionReceiver()
        receiver.onReceive(context, Intent(WorkoutLiveNotification.ACTION_WORKOUT_PAUSE).setPackage(context.packageName))
        waitUntil { active()?.actions?.any { it.title == "Resume workout" } == true }
        val paused = active()
        assertNotNull(paused)
        assertEquals("Resume workout", paused!!.actions[0].title)
        assertTrue(paused.extras.getCharSequence(Notification.EXTRA_TEXT).toString().contains("paused", ignoreCase = true))
        assertFalse(paused.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
        // A stale/rest action while paused must be ignored and record no event.
        val beforeSeq = latestSeq()
        receiver.onReceive(context, Intent(WorkoutLiveNotification.ACTION_REST_ADD)
            .setPackage(context.packageName)
            .putExtra(WorkoutLiveNotification.EXTRA_REST_ID, "rest_inst"))
        Thread.sleep(150)
        val afterPausedRest = JSONArray(WorkoutLiveNotification.consumeEvents(context, beforeSeq))
        assertEquals(0, afterPausedRest.length())

        receiver.onReceive(context, Intent(WorkoutLiveNotification.ACTION_WORKOUT_RESUME).setPackage(context.packageName))
        waitUntil { active()?.actions?.any { it.title == "Pause workout" } == true }
        val resumed = active()
        assertNotNull(resumed)
        assertEquals("Pause workout", resumed!!.actions[0].title)
        assertTrue(resumed.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
        val events = JSONArray(WorkoutLiveNotification.consumeEvents(context, baseline))
        assertEquals(2, events.length())
        assertEquals("workout-pause", events.getJSONObject(0).getString("action"))
        assertEquals("workout-resume", events.getJSONObject(1).getString("action"))
        assertTrue(events.getJSONObject(1).getInt("seq") > events.getJSONObject(0).getInt("seq"))
    }

    @Test
    fun restCardUsesSystemCountdownAndAdd30SkipValidateRestId() {
        val now = System.currentTimeMillis()
        val baseline = latestSeq()
        val rest = restPayload(now)
        WorkoutLiveNotification.sync(context, activePayload(now, rest = rest))
        waitUntil { active()?.actions?.any { it.title == "Add 30 seconds" } == true }
        val posted = active()
        assertNotNull(posted)
        assertTrue(posted!!.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
        assertEquals("Add 30 seconds", posted.actions[0].title)
        assertEquals("Skip rest", posted.actions[1].title)
        val receiver = WorkoutLiveActionReceiver()
        // Stale/unknown rest id is ignored.
        receiver.onReceive(context, Intent(WorkoutLiveNotification.ACTION_REST_ADD)
            .setPackage(context.packageName)
            .putExtra(WorkoutLiveNotification.EXTRA_REST_ID, "other_rest"))
        Thread.sleep(120)
        assertEquals(0, JSONArray(WorkoutLiveNotification.consumeEvents(context, baseline)).length())
        // Correct id extends by 30 seconds and mirrors the rest alarm.
        receiver.onReceive(context, Intent(WorkoutLiveNotification.ACTION_REST_ADD)
            .setPackage(context.packageName)
            .putExtra(WorkoutLiveNotification.EXTRA_REST_ID, "rest_inst"))
        waitUntil { JSONArray(WorkoutLiveNotification.consumeEvents(context, baseline)).length() == 1 }
        val added = JSONArray(WorkoutLiveNotification.consumeEvents(context, baseline)).getJSONObject(0)
        assertEquals("rest-add", added.getString("action"))
        assertEquals(30, added.getInt("delta"))
        assertEquals("rest_inst", added.getString("restId"))
        // Skip clears rest and falls back to the active workout card.
        receiver.onReceive(context, Intent(WorkoutLiveNotification.ACTION_REST_SKIP)
            .setPackage(context.packageName)
            .putExtra(WorkoutLiveNotification.EXTRA_REST_ID, "rest_inst"))
        waitUntil { JSONArray(WorkoutLiveNotification.consumeEvents(context, baseline)).length() == 2 }
        waitUntil { active()?.actions?.any { it.title == "Pause workout" } == true }
        assertEquals("Pause workout", active()!!.actions[0].title)
        val events = JSONArray(WorkoutLiveNotification.consumeEvents(context, baseline))
        assertEquals("rest-skip", events.getJSONObject(1).getString("action"))
    }

    @Test
    fun pausedWorkoutWithFrozenRestShowsFrozenPausedCardWithoutCountdown() {
        val now = System.currentTimeMillis()
        val pausedRest = restPayload(now).apply {
            put("paused", true)
            put("pausedByWorkout", true)
        }
        val payload = JSONObject(activePayload(now, paused = true, rest = pausedRest)).apply {
            put("pausedAt", now - 5_000L)
            put("activeMs", 115_000L)
        }.toString()
        WorkoutLiveNotification.sync(context, payload)
        waitUntil { active() != null }
        val card = active()
        assertNotNull(card)
        val text = card!!.extras.getCharSequence(Notification.EXTRA_TEXT).toString()
        assertTrue(text.contains("paused", ignoreCase = true))
        assertTrue(text.contains("Rest paused", ignoreCase = true))
        assertFalse(card.extras.getBoolean(Notification.EXTRA_SHOW_CHRONOMETER))
        assertEquals("Resume workout", card.actions[0].title)
    }

    @Test
    fun privacyVisibilityAndDismissCleanupRespectSession() {
        val now = System.currentTimeMillis()
        val secretPayload = JSONObject(activePayload(now)).apply { put("visibility", "secret") }.toString()
        WorkoutLiveNotification.sync(context, secretPayload)
        waitUntil { active() != null }
        assertEquals(Notification.VISIBILITY_SECRET, active()!!.visibility)
        // Dismiss hides the card for this session; a later unrelated payload with rest shows again.
        WorkoutLiveNotification.handleAction(context, WorkoutLiveNotification.ACTION_DISMISSED, null)
        waitUntil { active() == null }
        assertTrue(active() == null)
        WorkoutLiveNotification.sync(context, activePayload(now, rest = restPayload(now)))
        waitUntil { active() != null }
        assertNotNull(active())
        // Finish/discard cancels cleanly.
        WorkoutLiveNotification.cancel(context)
        waitUntil { active() == null }
        assertTrue(active() == null)
    }
}
