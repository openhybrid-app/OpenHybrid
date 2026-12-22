package app.openhybrid.android

import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.app.NotificationCompat
import org.json.JSONObject

/**
 * One-shot OS alarm for a rest that must complete while the WebView is paused.
 *
 * The web timer is the source of truth. This object only mirrors the bounded
 * snapshot it receives, holds one pending intent, and posts one notification
 * when the app is not resumed. No service, polling, wakelock or network is used.
 *
 * Exact alarms can still be delayed or rate-limited by Doze and OEM battery
 * policy. The inexact fallback and the 120-second stale cutoff are deliberate
 * honesty boundaries, not a promise of second-perfect delivery.
 */
object RestAlertScheduler {
    const val ACTION_FIRE = "app.openhybrid.android.rest.FIRE"
    const val EXTRA_REST_ID = "rest_id"
    const val EXTRA_ENDS_AT = "ends_at"
    const val REQUEST_CODE = 4101

    private const val PREFS = "openhybrid_rest_alert"
    private const val KEY_SNAPSHOT = "snapshot"
    private const val KEY_APPROXIMATE = "approximate"
    private const val KEY_PERMISSION_ASKED = "permission_asked"

    @Synchronized
    fun sync(context: Context, payloadJson: String) {
        val snapshot = RestAlertPlan.parse(payloadJson) ?: return
        val now = System.currentTimeMillis()
        if (!snapshot.paused && snapshot.endsAt > now + RestAlertPlan.MAX_AHEAD_MS + 5_000L) return

        cancelAlarm(context)
        cancelNotification(context)
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        if (snapshot.paused || snapshot.remainingSec <= 0 || snapshot.endsAt <= now) {
            prefs.edit().remove(KEY_SNAPSHOT).putBoolean(KEY_APPROXIMATE, false).apply()
            return
        }
        prefs.edit().putString(KEY_SNAPSHOT, payloadJson).apply()
        schedule(context, snapshot)
    }

    @Synchronized
    fun cancel(context: Context) {
        cancelAlarm(context)
        cancelNotification(context)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .remove(KEY_SNAPSHOT)
            .putBoolean(KEY_APPROXIMATE, false)
            .apply()
    }

    /** Re-arm a still-future, unpaused rest after boot or app resume. */
    @Synchronized
    fun rescheduleFromPrefs(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SNAPSHOT, null) ?: return
        val snapshot = RestAlertPlan.parse(raw) ?: run {
            prefs.edit().remove(KEY_SNAPSHOT).apply()
            return
        }
        val now = System.currentTimeMillis()
        if (snapshot.paused || snapshot.remainingSec <= 0 || snapshot.endsAt <= now) {
            prefs.edit().remove(KEY_SNAPSHOT).putBoolean(KEY_APPROXIMATE, false).apply()
            return
        }
        cancelAlarm(context)
        schedule(context, snapshot)
    }

    /** Called from MainActivity.onResume; the in-app dock is authoritative. */
    @Synchronized
    fun onAppResumed(context: Context) {
        cancelNotification(context)
        rescheduleFromPrefs(context)
    }

    /**
     * Receiver entry point. The lock serialises this against JS cancel/sync, so
     * a competing cancellation cannot be followed by a stale notification.
     */
    @Synchronized
    fun deliverIfDue(context: Context, restId: String?, endsAt: Long): Boolean {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SNAPSHOT, null) ?: return false
        val snapshot = RestAlertPlan.parse(raw) ?: run {
            prefs.edit().remove(KEY_SNAPSHOT).apply()
            return false
        }
        if (snapshot.id != restId || snapshot.endsAt != endsAt) return false

        val now = System.currentTimeMillis()
        when (RestAlertPlan.delivery(now, snapshot)) {
            RestAlertPlan.Delivery.EARLY -> {
                schedule(context, snapshot)
                return false
            }
            RestAlertPlan.Delivery.TOO_LATE,
            RestAlertPlan.Delivery.NONE -> {
                prefs.edit().remove(KEY_SNAPSHOT).putBoolean(KEY_APPROXIMATE, false).apply()
                cancelAlarm(context)
                return false
            }
            RestAlertPlan.Delivery.DUE -> {
                // Remove the snapshot before posting so a duplicate broadcast
                // cannot notify twice; the notification id remains stable.
                prefs.edit().remove(KEY_SNAPSHOT).putBoolean(KEY_APPROXIMATE, false).apply()
                cancelAlarm(context)
                if (!AppVisibility.resumed) {
                    // Single-notification rule: the rest-complete alert owns the
                    // shade at completion; suspend the ongoing live card until the
                    // app resumes and JS reconciles it back to the active workout.
                    WorkoutLiveNotification.suspendForRestAlert(context)
                    postNotification(context, snapshot)
                }
                return true
            }
        }
    }

    private fun schedule(context: Context, snapshot: RestAlertPlan.Snapshot) {
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        val pending = pendingFor(context, snapshot)
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val exact = canScheduleExact(context)
        try {
            if (exact) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, snapshot.endsAt, pending)
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, snapshot.endsAt, pending)
            }
            prefs.edit().putBoolean(KEY_APPROXIMATE, !exact).apply()
        } catch (_: SecurityException) {
            // Exact access can be revoked between the check and the call. Fall
            // back rather than losing the rest or crashing the receiver/bridge.
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, snapshot.endsAt, pending)
            prefs.edit().putBoolean(KEY_APPROXIMATE, true).apply()
        }
    }

    private fun cancelAlarm(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_SNAPSHOT, null)
        val snapshot = RestAlertPlan.parse(raw)
        if (snapshot != null) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            am.cancel(pendingFor(context, snapshot))
        }
    }

    private fun pendingFor(context: Context, snapshot: RestAlertPlan.Snapshot): PendingIntent {
        val intent = Intent(context, RestAlertReceiver::class.java).apply {
            action = ACTION_FIRE
            putExtra(EXTRA_REST_ID, snapshot.id)
            putExtra(EXTRA_ENDS_AT, snapshot.endsAt)
        }
        return PendingIntent.getBroadcast(
            context,
            REQUEST_CODE,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun postNotification(context: Context, snapshot: RestAlertPlan.Snapshot) {
        if (!notificationsChannelEnabled(context)) return
        val intent = Intent(context, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pi = PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val (alertTitle, alertBody) = WorkoutLiveNotification.restCompletionCopy(context, snapshot.id)
        val builder = NotificationCompat.Builder(context, HybridHealthBridge.NOTIFICATION_CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(alertTitle)
            .setContentText(alertBody)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(pi)
        if (snapshot.silent) builder.setSilent(true)
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
            .notify(HybridHealthBridge.NOTIFICATION_ID_REST_TIMER, builder.build())
    }

    fun cancelNotification(context: Context) {
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
            .cancel(HybridHealthBridge.NOTIFICATION_ID_REST_TIMER)
    }

    fun canScheduleExact(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
        val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        return am.canScheduleExactAlarms()
    }

    fun notificationsChannelEnabled(context: Context): Boolean {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (!nm.areNotificationsEnabled()) return false
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return true
        val channel: NotificationChannel? = nm.getNotificationChannel(HybridHealthBridge.NOTIFICATION_CHANNEL_ID)
        return channel == null || channel.importance != NotificationManager.IMPORTANCE_NONE
    }

    fun appNotificationsEnabled(context: Context): Boolean =
        (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).areNotificationsEnabled()

    fun hasNotificationPermission(context: Context): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) ==
            android.content.pm.PackageManager.PERMISSION_GRANTED
    }

    fun permissionState(context: Context): String {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        return JSONObject().apply {
            put("supported", true)
            put("notifications", if (hasNotificationPermission(context)) "granted" else "blocked")
            put("channel", if (notificationsChannelEnabled(context)) "allowed" else "blocked")
            put("exact", if (canScheduleExact(context)) "granted" else "denied")
            put("approximate", prefs.getBoolean(KEY_APPROXIMATE, false))
            put("asked", prefs.getBoolean(KEY_PERMISSION_ASKED, false))
        }.toString()
    }

    fun markPermissionAsked(context: Context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putBoolean(KEY_PERMISSION_ASKED, true)
            .apply()
    }

    fun wasPermissionAsked(context: Context): Boolean =
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getBoolean(KEY_PERMISSION_ASKED, false)

    fun openNotificationSettings(context: Context) {
        val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
            putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    fun openChannelSettings(context: Context) {
        val intent = Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS).apply {
            putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
            putExtra(Settings.EXTRA_CHANNEL_ID, HybridHealthBridge.NOTIFICATION_CHANNEL_ID)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    fun openExactAlarmSettings(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        val intent = Intent(
            Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
            Uri.parse("package:${context.packageName}"),
        ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
        context.startActivity(intent)
    }
}
