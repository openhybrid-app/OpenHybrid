package app.openhybrid.android

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Non-exported target for the ongoing workout notification actions. Runs even
 * when the Activity/WebView is gone; WorkoutLiveNotification validates the
 * persisted rest id before applying the bounded action.
 */
class WorkoutLiveActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != WorkoutLiveNotification.ACTION_REST_ADD &&
            action != WorkoutLiveNotification.ACTION_REST_SKIP &&
            action != WorkoutLiveNotification.ACTION_DISMISSED &&
            action != WorkoutLiveNotification.ACTION_WORKOUT_PAUSE &&
            action != WorkoutLiveNotification.ACTION_WORKOUT_RESUME
        ) return
        val restId = intent.getStringExtra(WorkoutLiveNotification.EXTRA_REST_ID)
        WorkoutLiveNotification.handleAction(context, action, restId)
    }
}
