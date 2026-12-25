package app.openhybrid.android

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.max

/**
 * Ongoing native notification for the active workout and rest countdown.
 *
 * Authority split:
 *  - The web timer is canonical. JS mirrors a bounded snapshot with an absolute
 *    startedAt / rest endsAt. Native never invents durations.
 *  - The Android system renders the chronometer from those absolute timestamps,
 *    so countdown/elapsed stay accurate while the WebView is paused or the
 *    screen is locked without continuous JavaScript.
 *  - Rest actions (Add 30 s / Skip / Return) are handled by a BroadcastReceiver
 *    with no WebView: the one deterministic mutation is persisted, mirrored to
 *    the rest alarm, recorded as an ordered event, and dispatched to JS when it
 *    is alive. JS deduplicates by event sequence and applies the same canonical
 *    mutation. No action completes a set or alters training data.
 */
object WorkoutLiveNotification {
    const val CHANNEL_ID = "workout_live"
    const val NOTIFICATION_ID = 1002
    const val ACTION_REST_ADD = "app.openhybrid.android.workout.REST_ADD"
    const val ACTION_REST_SKIP = "app.openhybrid.android.workout.REST_SKIP"
    const val ACTION_WORKOUT_PAUSE = "app.openhybrid.android.workout.PAUSE"
    const val ACTION_WORKOUT_RESUME = "app.openhybrid.android.workout.RESUME"
    const val ACTION_DISMISSED = "app.openhybrid.android.workout.DISMISSED"
    const val ACTION_OPEN_WORKOUT = "app.openhybrid.android.OPEN_WORKOUT"
    const val EXTRA_REST_ID = "rest_id"

    private const val PREFS = "openhybrid_workout_live"
    private const val KEY_SNAPSHOT = "snapshot"
    private const val KEY_SEQ = "event_seq"
    private const val KEY_EVENTS = "events"
    private const val KEY_DISMISSED = "dismissed_session"
    private const val KEY_PERMISSION_ASKED = "permission_asked"
    private const val MAX_EVENTS = 30

    private const val REQ_OPEN = 4300
    private const val REQ_ADD = 4301
    private const val REQ_SKIP = 4302
    private const val REQ_DISMISS = 4303
    private const val REQ_PAUSE = 4304
    private const val REQ_RESUME = 4305

    fun createChannel(context: Context) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID,
            "Active workout",
            NotificationManager.IMPORTANCE_LOW,
        ).apply {
            description = "Ongoing workout timer and rest countdown; actions stay available on the lock screen"
            setShowBadge(false)
            enableVibration(false)
            setSound(null, null)
        }
        nm.createNotificationChannel(channel)
    }

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun parseSnapshot(raw: String?, now: Long = System.currentTimeMillis()): WorkoutLivePlan.Snapshot? {
        val text = raw?.trim() ?: return null
        if (text.length !in 2..WorkoutLivePlan.MAX_PAYLOAD_CHARS) return null
        return runCatching {
            val obj = JSONObject(text)
            if (obj.optInt("v", 0) != 1) return null
            if (!obj.has("enabled") || obj.optBoolean("enabled", false) != true) return null
            val sessionKey = WorkoutLivePlan.sanitizeText(obj.optString("sessionKey", ""), WorkoutLivePlan.MAX_SESSION_KEY_CHARS)
            val title = WorkoutLivePlan.sanitizeText(obj.optString("workoutTitle", ""), WorkoutLivePlan.MAX_TITLE_CHARS)
                .ifBlank { "Workout" }
            val startedAt = obj.optLong("startedAt", 0L)
            if (startedAt < 0L || startedAt > now + WorkoutLivePlan.MAX_ACTIVE_AHEAD_MS) return null
            val setsTotal = obj.optInt("setsTotal", 0).coerceIn(0, 1000)
            val setsDone = obj.optInt("setsDone", 0).coerceIn(0, 1000)
            val nextText = WorkoutLivePlan.sanitizeText(obj.optString("nextText", ""), WorkoutLivePlan.MAX_NEXT_TEXT_CHARS)
            val sound = obj.optBoolean("sound", true)
            val visibility = obj.optString("visibility", "private").let {
                if (it in WorkoutLivePlan.VISIBILITIES) it else "private"
            }
            val paused = obj.optBoolean("paused", false)
            val pausedAt = obj.optLong("pausedAt", 0L)
            val pausedMs = obj.optLong("pausedMs", 0L)
            val activeMs = obj.optLong("activeMs", 0L)
            if (pausedAt < 0L || pausedAt > now + WorkoutLivePlan.MAX_ACTIVE_AHEAD_MS) return null
            if (pausedMs < 0L || pausedMs > WorkoutLivePlan.MAX_DAY_MS) return null
            if (activeMs < 0L || activeMs > WorkoutLivePlan.MAX_DAY_MS) return null
            if (paused && pausedAt <= 0L) return null
            val restObj = if (obj.has("rest") && !obj.isNull("rest")) obj.optJSONObject("rest") else null
            val rest = restObj?.let { r ->
                val id = r.optString("id", "")
                if (!WorkoutLivePlan.isValidRestId(id)) return null
                val endsAt = r.optLong("endsAt", 0L)
                if (endsAt <= 0L) return null
                val totalSec = r.optInt("totalSec", 0)
                val remainingSec = r.optInt("remainingSec", 0)
                if (totalSec !in 30..600 || remainingSec !in 0..600) return null
                val endDelta = endsAt - now
                // A paused rest keeps a future display timestamp for JS, but its
                // countdown is frozen. Accept a bounded ahead window for either.
                if (endDelta > WorkoutLivePlan.MAX_REST_AHEAD_MS + 35_000L) return null
                WorkoutLivePlan.Rest(
                    id = id,
                    lift = WorkoutLivePlan.sanitizeText(r.optString("lift", ""), WorkoutLivePlan.MAX_LIFT_CHARS),
                    setNumber = r.optInt("setNumber", 0).coerceIn(0, 200),
                    setTotal = r.optInt("setTotal", 0).coerceIn(0, 200),
                    endsAt = endsAt,
                    totalSec = totalSec,
                    remainingSec = remainingSec,
                    paused = r.optBoolean("paused", false),
                    silent = r.optBoolean("silent", false),
                    pausedByWorkout = r.optBoolean("pausedByWorkout", false),
                )
            }
            WorkoutLivePlan.Snapshot(sessionKey, title, startedAt, setsDone, setsTotal, nextText, sound, visibility, rest, paused, pausedAt, pausedMs, activeMs)
        }.getOrNull()
    }

    private fun toJson(snapshot: WorkoutLivePlan.Snapshot): JSONObject = JSONObject().apply {
        put("v", 1)
        put("enabled", true)
        put("sessionKey", snapshot.sessionKey)
        put("workoutTitle", snapshot.title)
        put("startedAt", snapshot.startedAt)
        put("setsDone", snapshot.setsDone)
        put("setsTotal", snapshot.setsTotal)
        put("nextText", snapshot.nextText)
        put("sound", snapshot.sound)
        put("visibility", snapshot.visibility)
        put("paused", snapshot.paused)
        put("pausedAt", snapshot.pausedAt)
        put("pausedMs", snapshot.pausedMs)
        put("activeMs", snapshot.activeMs)
        if (snapshot.rest != null) {
            val r = snapshot.rest
            put("rest", JSONObject().apply {
                put("id", r.id)
                put("lift", r.lift)
                put("setNumber", r.setNumber)
                put("setTotal", r.setTotal)
                put("endsAt", r.endsAt)
                put("totalSec", r.totalSec)
                put("remainingSec", r.remainingSec)
                put("paused", r.paused)
                put("silent", r.silent)
                put("pausedByWorkout", r.pausedByWorkout)
            })
        } else {
            put("rest", JSONObject.NULL)
        }
    }

    private fun readSnapshot(context: Context, now: Long = System.currentTimeMillis()): WorkoutLivePlan.Snapshot? =
        parseSnapshot(prefs(context).getString(KEY_SNAPSHOT, null), now)

    private fun saveSnapshot(context: Context, snapshot: WorkoutLivePlan.Snapshot?) {
        val edit = prefs(context).edit()
        if (snapshot == null) edit.remove(KEY_SNAPSHOT) else edit.putString(KEY_SNAPSHOT, toJson(snapshot).toString())
        edit.apply()
    }

    @Synchronized
    fun sync(context: Context, payloadJson: String) {
        if (payloadJson.length > WorkoutLivePlan.MAX_PAYLOAD_CHARS) return
        val enabled = runCatching { JSONObject(payloadJson).optBoolean("enabled", false) }.getOrDefault(false)
        if (!enabled) {
            cancelInternal(context)
            return
        }
        val now = System.currentTimeMillis()
        val parsed = parseSnapshot(payloadJson, now) ?: return
        // An expired rest must never leave a stale countdown spinning on the
        // lock screen; drop it and fall back to the active-workout state.
        val rest = if (WorkoutLivePlan.isRestExpired(parsed.rest, now)) null else parsed.rest
        val snapshot = parsed.copy(rest = rest)
        if (snapshot.startedAt <= 0L && snapshot.rest == null && !snapshot.paused) {
            cancelInternal(context)
            return
        }
        val prefs = prefs(context)
        if (prefs.getString(KEY_DISMISSED, null) != snapshot.sessionKey) {
            prefs.edit().remove(KEY_DISMISSED).apply()
        }
        saveSnapshot(context, snapshot)
        postSnapshot(context, snapshot, now)
    }

    /** Finish/discard: cancel notification and snapshot, keep ordered events for JS reconciliation. */
    @Synchronized
    fun cancel(context: Context) = cancelInternal(context)

    private fun cancelInternal(context: Context) {
        cancelNotificationOnly(context)
        saveSnapshot(context, null)
        prefs(context).edit().remove(KEY_DISMISSED).apply()
    }

    /** Cancel just the live notification (used when a separate rest-complete alert owns the shade). */
    fun suspendForRestAlert(context: Context) {
        cancelNotificationOnly(context)
    }

    fun cancelNotificationOnly(context: Context) {
        runCatching {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(NOTIFICATION_ID)
        }
    }

    private fun postSnapshot(context: Context, snapshot: WorkoutLivePlan.Snapshot, now: Long) {
        val prefs = prefs(context)
        val dismissed = prefs.getString(KEY_DISMISSED, null) == snapshot.sessionKey && snapshot.rest == null
        if (dismissed) {
            cancelNotificationOnly(context)
            return
        }
        if (!canPost(context)) return
        val notification = runCatching { buildNotification(context, snapshot, now) }.getOrNull() ?: return
        runCatching {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(NOTIFICATION_ID, notification)
        }
    }

    private fun canPost(context: Context): Boolean {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (!nm.areNotificationsEnabled()) return false
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return false
        val channel: NotificationChannel? = nm.getNotificationChannel(CHANNEL_ID)
        return channel == null || channel.importance != NotificationManager.IMPORTANCE_NONE
    }

    /** Shared return-to-workout intent used by ongoing and rest-complete alerts. */
    fun openWorkoutIntent(context: Context): Intent = Intent(context, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP
        action = ACTION_OPEN_WORKOUT
    }

    fun openPendingIntent(context: Context): PendingIntent = PendingIntent.getActivity(
        context, REQ_OPEN, openWorkoutIntent(context),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    private fun actionPendingIntent(context: Context, action: String, requestCode: Int, restId: String?): PendingIntent {
        val intent = Intent(context, WorkoutLiveActionReceiver::class.java).apply {
            this.action = action
            if (restId != null) putExtra(EXTRA_REST_ID, restId)
        }
        return PendingIntent.getBroadcast(
            context, requestCode, intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun action(context: Context, iconRes: Int, title: String, pending: PendingIntent): Notification.Action =
        Notification.Action.Builder(Icon.createWithResource(context, iconRes), title, pending).build()

    private fun fmtClock(ms: Long): String {
        val total = maxOf(0L, ms / 1000L)
        val h = total / 3600L
        val m = (total % 3600L) / 60L
        val sec = total % 60L
        return if (h > 0) String.format(java.util.Locale.US, "%d:%02d:%02d", h, m, sec)
        else String.format(java.util.Locale.US, "%02d:%02d", m, sec)
    }

    private fun buildNotification(context: Context, snapshot: WorkoutLivePlan.Snapshot, now: Long): Notification {
        val rest = snapshot.rest
        val restLive = WorkoutLivePlan.isRestLive(rest, now)
        val visibility = when (snapshot.visibility) {
            "public" -> Notification.VISIBILITY_PUBLIC
            "secret" -> Notification.VISIBILITY_SECRET
            else -> Notification.VISIBILITY_PRIVATE
        }
        val color = 0xFF77C8AE.toInt()
        val builder = Notification.Builder(context, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_hybrid)
            .setContentIntent(openPendingIntent(context))
            .setDeleteIntent(actionPendingIntent(context, ACTION_DISMISSED, REQ_DISMISS, null))
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(true)
            .setVisibility(visibility)
            .setCategory(Notification.CATEGORY_WORKOUT)
            .setColor(color)

        val openAction = action(
            context, R.drawable.ic_notif_open, "Return to workout", openPendingIntent(context),
        )

        if (snapshot.paused) {
            val active = WorkoutLivePlan.activeElapsedMs(snapshot, now)
            val restNote = if (rest?.paused == true) " · Rest paused" else ""
            val setsLine = if (snapshot.setsTotal > 0) "${snapshot.setsDone}/${snapshot.setsTotal} sets · " else ""
            builder.setContentTitle("OpenHybrid · ${snapshot.title}")
                .setContentText("Workout paused · ${fmtClock(active)} active$restNote")
                .setSubText("Paused")
                .setStyle(Notification.BigTextStyle().bigText(
                    listOf(
                        "Workout paused · ${fmtClock(active)} active$restNote",
                        "${setsLine}Tap to return or resume",
                    ).joinToString("\n"),
                ))
                // A paused card is frozen: never attach a running system chronometer
                // starting at pausedAt (it would count upward while paused). The
                // frozen active time is shown in the content text instead.
                .setShowWhen(false)
                .setUsesChronometer(false)
            builder.addAction(action(
                context, R.drawable.ic_notif_open, "Resume workout",
                actionPendingIntent(context, ACTION_WORKOUT_RESUME, REQ_RESUME, null),
            ))
            builder.addAction(openAction)
        } else if (restLive && rest != null) {
            val line = WorkoutLivePlan.restLine(rest)
            builder.setContentTitle("OpenHybrid · ${snapshot.title}")
                .setContentText(line.ifBlank { if (rest.paused) "Rest paused" else "Rest timer" })
                .setSubText(if (rest.paused) "Rest paused" else "Rest")
                .setStyle(Notification.BigTextStyle().bigText(
                    listOf(line, if (rest.paused) "Rest paused · tap to return" else "Rest timer · tap to return")
                        .filter { it.isNotBlank() }.joinToString("\n"),
                ))
            if (rest.paused) {
                builder.setShowWhen(false)
            } else {
                builder.setWhen(rest.endsAt)
                    .setUsesChronometer(true)
                    .setChronometerCountDown(true)
                    .setShowWhen(true)
            }
            builder.addAction(action(
                context, R.drawable.ic_notif_add, "Add 30 seconds",
                actionPendingIntent(context, ACTION_REST_ADD, REQ_ADD, rest.id),
            ))
            builder.addAction(action(
                context, R.drawable.ic_notif_skip, "Skip rest",
                actionPendingIntent(context, ACTION_REST_SKIP, REQ_SKIP, rest.id),
            ))
            builder.addAction(openAction)
        } else {
            val line = WorkoutLivePlan.activeLine(snapshot)
            builder.setContentTitle("OpenHybrid · ${snapshot.title}")
                .setContentText(line.ifBlank { "Workout in progress" })
                .setSubText("Workout in progress")
                .setStyle(Notification.BigTextStyle().bigText(
                    listOf(line.ifBlank { "Workout in progress" }, "Tap to return to your workout").joinToString("\n"),
                ))
            if (snapshot.startedAt > 0L) {
                builder.setWhen(snapshot.startedAt)
                    .setUsesChronometer(true)
                    .setChronometerCountDown(false)
                    .setShowWhen(true)
            } else {
                builder.setShowWhen(false)
            }
            builder.addAction(action(
                context, R.drawable.ic_notif_skip, "Pause workout",
                actionPendingIntent(context, ACTION_WORKOUT_PAUSE, REQ_PAUSE, null),
            ))
            builder.addAction(openAction)
        }

        // Android 16+ Live Updates: ask for promotion when the platform exposes
        // the API. Older releases keep the same ongoing chronometer notification
        // in the standard shade; the countdown/elapsed stays system-rendered.
        if (Build.VERSION.SDK_INT >= 36) {
            runCatching {
                builder.javaClass
                    .getMethod("setRequestPromotedOngoing", java.lang.Boolean.TYPE)
                    .invoke(builder, true)
            }
        }
        val built = builder.build()
        // The promoted-ongoing extra key is stable across Android 16/17 builds
        // even where the compile SDK predates the builder setter.
        runCatching { built.extras?.putBoolean("android.requestPromotedOngoing", true) }
        return built
    }

    /**
     * Receiver entry. Applies one action against the persisted snapshot, records
     * an ordered event for JS, updates the rest alarm and re-posts the card.
     */
    @Synchronized
    fun handleAction(context: Context, actionName: String, restId: String? = null) {
        val now = System.currentTimeMillis()
        val snapshot = readSnapshot(context, now) ?: return
        if (actionName == ACTION_DISMISSED) {
            prefs(context).edit().putString(KEY_DISMISSED, snapshot.sessionKey).apply()
            cancelNotificationOnly(context)
            return
        }
        if (actionName == ACTION_WORKOUT_PAUSE) {
            if (snapshot.paused) return
            val updated = WorkoutLivePlan.pauseSnapshot(snapshot, now)
            saveSnapshot(context, updated)
            val event = appendEvent(context, "workout-pause", "", 0)
            // A paused workout must never let a rest alarm fire.
            RestAlertScheduler.cancel(context)
            prefs(context).edit().remove(KEY_DISMISSED).apply()
            postSnapshot(context, updated, now)
            dispatchEventToWeb(event)
            return
        }
        if (actionName == ACTION_WORKOUT_RESUME) {
            if (!snapshot.paused) return
            val updated = WorkoutLivePlan.resumeSnapshot(snapshot, now)
            saveSnapshot(context, updated)
            val event = appendEvent(context, "workout-resume", "", 0)
            val resumedRest = updated.rest
            if (resumedRest != null && !resumedRest.paused) syncRestAlarm(context, resumedRest)
            prefs(context).edit().remove(KEY_DISMISSED).apply()
            postSnapshot(context, updated, now)
            dispatchEventToWeb(event)
            return
        }
        if (snapshot.paused) return
        val rest = snapshot.rest ?: return
        if (restId != null && rest.id != restId) return
        when (actionName) {
            ACTION_REST_ADD -> {
                val updatedRest = WorkoutLivePlan.extendRest(rest)
                val updated = snapshot.copy(rest = updatedRest)
                saveSnapshot(context, updated)
                val event = appendEvent(context, "rest-add", updatedRest.id, 30)
                syncRestAlarm(context, updatedRest)
                prefs(context).edit().remove(KEY_DISMISSED).apply()
                postSnapshot(context, updated, now)
                dispatchEventToWeb(event)
            }
            ACTION_REST_SKIP -> {
                val updated = snapshot.copy(rest = null)
                saveSnapshot(context, updated)
                val event = appendEvent(context, "rest-skip", rest.id, 0)
                RestAlertScheduler.cancel(context)
                prefs(context).edit().remove(KEY_DISMISSED).apply()
                if (updated.startedAt > 0L) {
                    postSnapshot(context, updated, now)
                } else {
                    cancelNotificationOnly(context)
                }
                dispatchEventToWeb(event)
            }
        }
    }

    private fun syncRestAlarm(context: Context, rest: WorkoutLivePlan.Rest) {
        val payload = JSONObject().apply {
            put("v", 1)
            put("id", rest.id)
            put("endsAt", rest.endsAt)
            put("totalSec", rest.totalSec)
            put("remainingSec", rest.remainingSec)
            put("paused", rest.paused)
            put("silent", rest.silent)
        }.toString()
        RestAlertScheduler.sync(context, payload)
    }

    private fun appendEvent(context: Context, action: String, restId: String, delta: Int): JSONObject {
        val prefs = prefs(context)
        val seq = prefs.getInt(KEY_SEQ, 0) + 1
        val event = JSONObject().apply {
            put("seq", seq)
            put("action", action)
            put("restId", restId)
            put("delta", delta)
            put("at", System.currentTimeMillis())
        }
        val events = readEvents(prefs)
        events.add(event.toString())
        while (events.size > MAX_EVENTS) events.removeAt(0)
        prefs.edit()
            .putInt(KEY_SEQ, seq)
            .putString(KEY_EVENTS, JSONArray(events).toString())
            .apply()
        return event
    }

    private fun readEvents(prefs: android.content.SharedPreferences): MutableList<String> {
        val list = ArrayList<String>()
        val raw = prefs.getString(KEY_EVENTS, null) ?: return list
        runCatching {
            val array = JSONArray(raw)
            for (i in 0 until array.length()) {
                val entry = array.optString(i, "")
                if (entry.isNotBlank()) list.add(entry)
            }
        }
        return list
    }

    /** Ordered events newer than [sinceSeq]. JS persists its last applied seq. */
    fun consumeEvents(context: Context, sinceSeq: Int): String {
        val prefs = prefs(context)
        val out = JSONArray()
        for (raw in readEvents(prefs)) {
            val obj = runCatching { JSONObject(raw) }.getOrNull() ?: continue
            if (obj.optInt("seq", 0) > sinceSeq) out.put(obj)
        }
        return out.toString()
    }

    /** Copy for the separate rest-completion alert, naming the next set when known. */
    fun restCompletionCopy(context: Context, restId: String?): Pair<String, String> {
        val snapshot = readSnapshot(context) ?: return "Rest complete" to "Time for your next set."
        val rest = snapshot.rest
        val line = if (rest == null || (restId != null && rest.id != restId)) "" else WorkoutLivePlan.restLine(rest)
        val body = when {
            snapshot.nextText.isNotBlank() -> "Next: ${snapshot.nextText}"
            line.isNotBlank() -> "Time for $line"
            else -> "Time for your next set."
        }
        return "Rest complete" to body
    }

    fun permissionState(context: Context): String {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val prefs = prefs(context)
        val promoted = if (Build.VERSION.SDK_INT >= 36) {
            runCatching { nm.canPostPromotedNotifications() }.getOrDefault(false)
        } else false
        return JSONObject().apply {
            put("supported", true)
            put("notifications", if (!nm.areNotificationsEnabled()) "blocked"
                else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                    context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) "blocked"
                else "granted")
            put("channel", if (canPost(context)) "allowed" else "blocked")
            put("promotedAvailable", Build.VERSION.SDK_INT >= 36)
            put("promoted", promoted)
            put("asked", prefs.getBoolean(KEY_PERMISSION_ASKED, false))
        }.toString()
    }

    private fun dispatchEventToWeb(event: JSONObject) {
        val script = "window.dispatchEvent(new CustomEvent('hybrid:rest-action',{detail:JSON.parse(" +
            BridgeSafe.javascriptString(event.toString()) + ")}));"
        NotifyBridge.dispatchToWeb(script)
    }
}
