package app.openhybrid.android

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import java.time.LocalDate
import java.util.Calendar

/**
 * Schedules training reminders as real OS alarms, one per PLANNED calendar date.
 *
 * The JS reminder model decides which dates deserve a prompt (a planned session
 * that is not already logged; rest and moved-away days are absent). This class
 * only schedules the dates it is given, so a fixed daily alarm can no longer
 * nag on a rest day or after a workout is finished.
 *
 * The JS re-syncs the plan on boot, on finish/discard/move and on resume. A
 * 14-day lookahead bounds staleness; a reboot re-arms only the dates still
 * ahead. The receiver records the delivered date so the web layer can count it
 * as the morning slot, and it refuses a stale delivery for another day.
 */
object ReminderScheduler {
    private const val PREFS        = "openhybrid_reminders"
    private const val KEY_ENABLED  = "daily_enabled"
    private const val KEY_HOUR     = "daily_hour"
    private const val KEY_MINUTE   = "daily_minute"
    private const val KEY_DATES    = "plan_dates"
    private const val KEY_LAST_PROMPT = "last_prompt_date"
    private const val LEGACY_REQUEST_CODE = 4001
    private const val WINDOW_MS    = 10 * 60 * 1000L
    const val ACTION_FIRE = "app.openhybrid.android.reminder.DAILY"
    const val EXTRA_DATE = "reminder_date"

    /**
     * Replace the schedule with the planned dates the web layer computed.
     * Cancels every previously scheduled date first, so a moved or finished
     * session cannot leave a stale alarm behind.
     */
    fun sync(context: Context, datesJson: String, hour: Int, minute: Int) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val previous = ReminderPlan.parseDates(prefs.getString(KEY_DATES, null))
        cancelScheduled(context, previous)
        cancelLegacy(context)

        val dates = ReminderPlan.parseDates(datesJson)
        val safeHour = hour.coerceIn(0, 23)
        val safeMinute = minute.coerceIn(0, 59)
        prefs.edit()
            .putBoolean(KEY_ENABLED, true)
            .putInt(KEY_HOUR, safeHour)
            .putInt(KEY_MINUTE, safeMinute)
            .putString(KEY_DATES, ReminderPlan.toJson(dates))
            .apply()

        scheduleDates(context, dates, safeHour, safeMinute)
    }

    /** Cancel every reminder (the master switch was turned off). */
    fun cancel(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        cancelScheduled(context, ReminderPlan.parseDates(prefs.getString(KEY_DATES, null)))
        cancelLegacy(context)
        prefs.edit()
            .putBoolean(KEY_ENABLED, false)
            .putString(KEY_DATES, ReminderPlan.toJson(emptyList()))
            .apply()
    }

    /** Re-arm only the dates still ahead (used after a reboot). */
    fun rescheduleFromPrefs(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (!prefs.getBoolean(KEY_ENABLED, false)) return
        val hour = prefs.getInt(KEY_HOUR, 7)
        val minute = prefs.getInt(KEY_MINUTE, 30)
        val stored = ReminderPlan.parseDates(prefs.getString(KEY_DATES, null))
        val upcoming = ReminderPlan.futureDates(stored, hour, minute)
        prefs.edit().putString(KEY_DATES, ReminderPlan.toJson(upcoming)).apply()
        scheduleDates(context, upcoming, hour, minute)
    }

    /** Record that a morning prompt was delivered today (web or native). */
    fun noteMorningPrompt(context: Context, dateISO: String) {
        if (!ReminderPlan.validDate(dateISO)) return
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_LAST_PROMPT, dateISO)
            .apply()
    }

    /** The last date a morning prompt was delivered, or "" when none. */
    fun lastPromptDate(context: Context): String =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString(KEY_LAST_PROMPT, "") ?: ""

    /** Is the master schedule enabled? */
    fun isEnabled(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getBoolean(KEY_ENABLED, false)

    /** Remove `today` and every past date from the stored plan. */
    fun pruneThrough(context: Context, today: LocalDate) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val hour = prefs.getInt(KEY_HOUR, 7)
        val minute = prefs.getInt(KEY_MINUTE, 30)
        val stored = ReminderPlan.parseDates(prefs.getString(KEY_DATES, null))
        val upcoming = stored.filter { date ->
            val parsed = try { LocalDate.parse(date) } catch (_: Exception) { null }
            parsed != null && !parsed.isBefore(today)
        }
        prefs.edit().putString(KEY_DATES, ReminderPlan.toJson(upcoming)).apply()
    }

    private fun scheduleDates(context: Context, dates: List<String>, hour: Int, minute: Int) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val now = System.currentTimeMillis()
        for (date in dates) {
            val trigger = ReminderPlan.triggerMillis(date, hour, minute) ?: continue
            if (trigger <= now) continue
            am.setWindow(
                AlarmManager.RTC_WAKEUP,
                trigger,
                WINDOW_MS,
                pendingForDate(context, date),
            )
        }
    }

    private fun cancelScheduled(context: Context, dates: List<String>) {
        if (dates.isEmpty()) return
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        for (date in dates) am.cancel(pendingForDate(context, date))
    }

    private fun pendingForDate(context: Context, date: String): PendingIntent {
        val intent = Intent(context, ReminderReceiver::class.java).apply {
            action = ACTION_FIRE
            putExtra(EXTRA_DATE, date)
        }
        return PendingIntent.getBroadcast(
            context,
            ReminderPlan.requestCode(date),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    // ── Legacy repeating alarm (older JS bundles only) ───────────────────────
    // Kept so a bridge call cannot crash; `sync` cancels it. New JS uses sync.

    fun schedule(context: Context, hour: Int, minute: Int) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean(KEY_ENABLED, true)
            .putInt(KEY_HOUR, hour)
            .putInt(KEY_MINUTE, minute)
            .apply()
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.setInexactRepeating(
            AlarmManager.RTC_WAKEUP,
            legacyNextTrigger(hour, minute),
            AlarmManager.INTERVAL_DAY,
            legacyPending(context),
        )
    }

    private fun cancelLegacy(context: Context) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.cancel(legacyPending(context))
    }

    private fun legacyNextTrigger(hour: Int, minute: Int): Long {
        val now = Calendar.getInstance()
        val t = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, hour.coerceIn(0, 23))
            set(Calendar.MINUTE, minute.coerceIn(0, 59))
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        if (t.timeInMillis <= now.timeInMillis) t.add(Calendar.DAY_OF_YEAR, 1)
        return t.timeInMillis
    }

    private fun legacyPending(context: Context): PendingIntent {
        val i = Intent(context, ReminderReceiver::class.java).apply { action = ACTION_FIRE }
        return PendingIntent.getBroadcast(
            context, LEGACY_REQUEST_CODE, i,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }
}

/** Fired by one planned-date alarm; posts the reminder notification. */
class ReminderReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (!ReminderScheduler.isEnabled(context)) return

        val today = LocalDate.now()
        val delivered = intent.getStringExtra(ReminderScheduler.EXTRA_DATE)
        // An inexact alarm can be delivered after midnight; a reminder for
        // yesterday must not prompt today. A missing extra is the legacy alarm.
        if (delivered != null && delivered != today.toString()) return
        // The web layer may already have prompted (missed-session catch-up).
        if (ReminderScheduler.lastPromptDate(context) == today.toString()) return

        NotifyBridge.post(
            context,
            "openHybrid",
            "Today's session is waiting — open openHybrid to see your plan.",
            "training-reminder",
        )
        ReminderScheduler.noteMorningPrompt(context, today.toString())
        ReminderScheduler.pruneThrough(context, today)
    }
}

/** Re-arms the planned-date alarms after a device reboot. */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) {
            ReminderScheduler.rescheduleFromPrefs(context)
            RestAlertScheduler.rescheduleFromPrefs(context)
        }
    }
}
