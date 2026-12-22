package app.openhybrid.android

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.app.NotificationCompat
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs

/**
 * Android JavascriptInterface injected as `window.HybridNotifyBridge`.
 *
 * Android System WebView does not implement the Web Notifications API, so the
 * app's training reminders (daily / weekly / streak / missed) can't use
 * `new Notification()` here. This bridge gives the web layer a native path for
 * both the POST_NOTIFICATIONS permission (Android 13+) and showing a
 * notification through the OS.
 *
 * JS contract:
 *   hasPermission()                   → Boolean (always true below Android 13)
 *   requestPermission(callbackId)     → void; resolves window.__notifCB[id]('true'|'false')
 *   showNotification(title, body, tag) → void
 *   syncTrainingReminders(datesJson, hour, minute) → void
 *   noteMorningPrompt(dateISO)        → void
 *   lastReminderPromptDate()          → String ("" when none)
 */
class NotifyBridge(
    private val context: Context,
    private val webView: WebView,
    private val requestOsPermission: () -> Unit,
) {
    private val pendingCallbackId = AtomicReference<String?>()
    private val webViewRef = java.lang.ref.WeakReference(webView)

    init {
        activeWebView = webViewRef
    }

    companion object {
        const val CHANNEL_ID = "reminders"
        private const val NOTIFICATION_ID_BASE = 3000

        @Volatile
        private var activeWebView: java.lang.ref.WeakReference<WebView>? = null

        /** Dispatch a payload script to the live WebView (if any) from a receiver. */
        fun dispatchToWeb(script: String) {
            val view = activeWebView?.get() ?: return
            view.post { runCatching { view.evaluateJavascript(script, null) } }
        }

        fun clearWebView(view: WebView) {
            if (activeWebView?.get() === view) activeWebView = null
        }

        fun createChannel(context: Context) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.createNotificationChannel(
                NotificationChannel(
                    CHANNEL_ID,
                    "Training Reminders",
                    NotificationManager.IMPORTANCE_DEFAULT,
                ).apply {
                    description = "Daily training reminders, streak alerts, and weekly summaries"
                }
            )
        }

        // Static poster shared by the JS bridge and the background alarm receiver.
        fun post(context: Context, title: String, body: String, tag: String) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED) return
            val intent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            val pi = PendingIntent.getActivity(
                context, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val notification = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                .setAutoCancel(true)
                .setContentIntent(pi)
                .build()
            // Stable id per tag so re-firing the same kind replaces instead of stacking.
            val id = NOTIFICATION_ID_BASE + abs(tag.hashCode() % 1000)
            (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
                .notify(id, notification)
        }
    }

    @JavascriptInterface
    fun hasPermission(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true
        return context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
    }

    @JavascriptInterface
    fun requestPermission(callbackId: String) {
        val safeId = BridgeSafe.callbackId(callbackId) ?: return
        if (hasPermission()) { resolve(safeId, true); return }
        pendingCallbackId.set(safeId)
        webView.post { requestOsPermission() }
    }

    /** Called by MainActivity when the OS permission dialog resolves. */
    fun onPermissionResult(granted: Boolean) {
        val id = pendingCallbackId.getAndSet(null) ?: return
        resolve(id, granted)
    }

    @JavascriptInterface
    fun showNotification(title: String, body: String, tag: String) {
        post(context, title, body, tag)
    }

    // Background planned-date reminders (survive app close / screen off, unlike
    // the JS setTimeout path). JS computes the dates; see ReminderScheduler.
    @JavascriptInterface
    fun syncTrainingReminders(datesJson: String, hour: Int, minute: Int) {
        ReminderScheduler.sync(context, datesJson, hour, minute)
    }

    @JavascriptInterface
    fun noteMorningPrompt(dateISO: String) {
        ReminderScheduler.noteMorningPrompt(context, dateISO)
    }

    @JavascriptInterface
    fun lastReminderPromptDate(): String = ReminderScheduler.lastPromptDate(context)

    // Background rest alert contract. The web timer is authoritative; this
    // bridge only mirrors a validated snapshot and schedules/cancels one alarm.
    @JavascriptInterface
    fun supportsRestAlerts(): Boolean = true

    @JavascriptInterface
    fun syncRestAlert(payloadJson: String) {
        if (payloadJson.length > RestAlertPlan.MAX_PAYLOAD_CHARS) return
        RestAlertScheduler.sync(context, payloadJson)
    }

    @JavascriptInterface
    fun cancelRestAlert() {
        RestAlertScheduler.cancel(context)
    }

    // Ongoing active-workout / rest notification. The web timer remains
    // authoritative; this bridge mirrors a bounded snapshot with absolute
    // timestamps so Android can render the chronometer natively.
    @JavascriptInterface
    fun supportsWorkoutNotification(): Boolean = true

    @JavascriptInterface
    fun syncWorkoutNotification(payloadJson: String) {
        if (payloadJson.length > WorkoutLivePlan.MAX_PAYLOAD_CHARS) return
        WorkoutLiveNotification.sync(context, payloadJson)
    }

    @JavascriptInterface
    fun cancelWorkoutNotification() {
        WorkoutLiveNotification.cancel(context)
    }

    @JavascriptInterface
    fun consumeWorkoutNotificationEvents(sinceSeq: Int): String =
        WorkoutLiveNotification.consumeEvents(context, sinceSeq)

    @JavascriptInterface
    fun workoutNotificationPermissionState(): String =
        WorkoutLiveNotification.permissionState(context)

    @JavascriptInterface
    fun requestWorkoutNotificationPermissions() {
        val asked = RestAlertScheduler.wasPermissionAsked(context)
        RestAlertScheduler.markPermissionAsked(context)
        when {
            !RestAlertScheduler.hasNotificationPermission(context) -> {
                if (asked) RestAlertScheduler.openNotificationSettings(context)
                else webView.post { requestOsPermission() }
            }
            !RestAlertScheduler.appNotificationsEnabled(context) ||
                !RestAlertScheduler.notificationsChannelEnabled(context) -> {
                RestAlertScheduler.openNotificationSettings(context)
            }
        }
    }

    @JavascriptInterface
    fun restAlertPermissionState(): String = RestAlertScheduler.permissionState(context)

    @JavascriptInterface
    fun requestRestAlertPermissions() {
        val asked = RestAlertScheduler.wasPermissionAsked(context)
        RestAlertScheduler.markPermissionAsked(context)
        when {
            !RestAlertScheduler.hasNotificationPermission(context) -> {
                if (asked) RestAlertScheduler.openNotificationSettings(context)
                else webView.post { requestOsPermission() }
            }
            !RestAlertScheduler.appNotificationsEnabled(context) -> {
                RestAlertScheduler.openNotificationSettings(context)
            }
            !RestAlertScheduler.notificationsChannelEnabled(context) -> {
                RestAlertScheduler.openChannelSettings(context)
            }
            !RestAlertScheduler.canScheduleExact(context) -> {
                RestAlertScheduler.openExactAlarmSettings(context)
            }
            else -> Unit
        }
    }


    // Legacy fixed-time alarm retained for older JS bundles; `sync` cancels it.
    @JavascriptInterface
    fun scheduleDailyReminder(hour: Int, minute: Int) {
        ReminderScheduler.schedule(context, hour, minute)
    }

    @JavascriptInterface
    fun cancelDailyReminder() {
        ReminderScheduler.cancel(context)
    }

    private fun resolve(id: String, granted: Boolean) {
        // One shared escaping API (validates the id, escapes the payload).
        val script = BridgeSafe.callbackScript("__notifCB", id, granted.toString()) ?: return
        webView.post { webView.evaluateJavascript(script, null) }
    }
}
