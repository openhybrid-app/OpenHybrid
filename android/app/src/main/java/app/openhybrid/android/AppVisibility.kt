package app.openhybrid.android

/**
 * Process-local foreground flag for notification delivery.
 *
 * AlarmManager can start the process without an Activity. MainActivity updates
 * this on resume/pause; a background receiver therefore knows not to duplicate
 * the in-app UX4 rest dock with a system notification.
 */
object AppVisibility {
    @Volatile
    var resumed: Boolean = false
}
