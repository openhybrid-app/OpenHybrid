package app.openhybrid.android

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Receives the single rest alarm. Non-exported in the manifest; it validates the
 * snapshot inside [RestAlertScheduler] before considering a notification.
 */
class RestAlertReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != RestAlertScheduler.ACTION_FIRE) return
        val restId = intent.getStringExtra(RestAlertScheduler.EXTRA_REST_ID)
        val endsAt = intent.getLongExtra(RestAlertScheduler.EXTRA_ENDS_AT, 0L)
        if (endsAt <= 0L) return
        RestAlertScheduler.deliverIfDue(context, restId, endsAt)
    }
}
