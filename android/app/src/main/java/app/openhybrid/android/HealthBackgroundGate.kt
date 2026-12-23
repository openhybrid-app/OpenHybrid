package app.openhybrid.android

import android.content.Context

/**
 * App-private mirror of the JS Health module switch.
 *
 * Training presets never touch health preferences, while the Health module
 * switch in Settings is the athlete's explicit enablement decision for
 * connected health and background sync. Native WorkManager jobs (Health
 * Connect cache and Garmin sync) consult this gate before doing any work, and
 * switching it off cancels both one-time and periodic work. Defaults to true
 * so existing installs and installs that never persisted the module keep
 * their existing behaviour until the WebView reports otherwise.
 */
object HealthBackgroundGate {
    const val PREFS_NAME = "openhybrid_health_background"
    const val KEY_ENABLED = "module_enabled"

    private fun prefs(context: Context) = context.applicationContext
        .getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    @Synchronized
    fun isEnabled(context: Context): Boolean = try {
        prefs(context).getBoolean(KEY_ENABLED, true)
    } catch (_: Exception) {
        true
    }

    /** Persist the explicit switch and gate/cancel or resume native work. */
    @Synchronized
    fun setEnabled(context: Context, enabled: Boolean): Boolean {
        val saved = try {
            prefs(context).edit().putBoolean(KEY_ENABLED, enabled).commit()
        } catch (_: Exception) {
            false
        }
        if (!enabled) {
            HealthSyncScheduler.cancel(context)
            GarminSyncScheduler.cancel(context)
        } else if (saved) {
            HealthSyncScheduler.schedule(context)
            if (BuildConfig.GARMIN_PERSONAL_API) GarminSyncScheduler.schedulePeriodic(context)
        }
        return saved
    }

    /** Re-apply the stored gate on app launch/resume. Never bypasses `false`. */
    @Synchronized
    fun reconcile(context: Context) {
        if (isEnabled(context)) {
            HealthSyncScheduler.schedule(context)
            if (BuildConfig.GARMIN_PERSONAL_API) GarminSyncScheduler.schedulePeriodic(context)
        } else {
            HealthSyncScheduler.cancel(context)
            GarminSyncScheduler.cancel(context)
        }
    }
}
