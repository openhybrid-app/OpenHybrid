@file:Suppress("DEPRECATION")

package app.openhybrid.android

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.webkit.JavascriptInterface

/**
 * Studio 3.0 device-local Android launcher icon switching.
 *
 * Each launcher entry is an exported MAIN/LAUNCHER activity-alias targeting
 * MainActivity. MainActivity itself is never disabled, so switching aliases
 * never kills the WebView task, never interrupts an active workout/rest/GPS
 * session and never changes app data or package identity.
 *
 * Component discovery uses PackageManager.MATCH_DISABLED_COMPONENTS so the
 * eleven manifest-disabled alternatives are recognised as existing without
 * being treated as enabled. Effective enablement comes from the explicit
 * component state, falling back to ActivityInfo.enabled for DEFAULT.
 */
class Studio3LauncherIconBridge(context: Context) {

    private val appContext: Context = context.applicationContext

    companion object {
        private const val PREFS = "studio3_launcher_icon"
        private const val KEY = "selected"
        private val LOCK = Any()
        internal val ALIASES: Map<String, String> = linkedMapOf(
            "original" to "LauncherIconOriginal",
            "studio" to "LauncherIconStudio",
            "midnight" to "LauncherIconMidnight",
            "arctic" to "LauncherIconArctic",
            "signature-teal" to "LauncherIconSignatureTeal",
            "performance-blue" to "LauncherIconPerformanceBlue",
            "stealth" to "LauncherIconStealth",
            "christmas" to "LauncherIconChristmas",
            "halloween" to "LauncherIconHalloween",
            "newyear" to "LauncherIconNewYear",
            "easter" to "LauncherIconEaster",
            "birthday" to "LauncherIconBirthday",
        )
        private fun component(context: Context, id: String): ComponentName {
            val alias = ALIASES[id] ?: ALIASES.getValue("original")
            return ComponentName(context.packageName, "${context.packageName}.$alias")
        }

        /** True when the component is declared in the manifest, even if disabled. */
        internal fun exists(context: Context, id: String): Boolean {
            if (!ALIASES.containsKey(id)) return false
            return try {
                context.packageManager.getActivityInfo(
                    component(context, id),
                    PackageManager.MATCH_DISABLED_COMPONENTS,
                )
                true
            } catch (_: Exception) { false }
        }

        private fun manifestEnabled(context: Context, id: String): Boolean {
            if (!ALIASES.containsKey(id)) return false
            return try {
                context.packageManager.getActivityInfo(
                    component(context, id),
                    PackageManager.MATCH_DISABLED_COMPONENTS,
                ).enabled
            } catch (_: Exception) { false }
        }

        /** Effective enabled state: explicit PackageManager state, else manifest flag. */
        internal fun effectivelyEnabled(context: Context, id: String): Boolean {
            if (!exists(context, id)) return false
            val comp = component(context, id)
            return when (context.packageManager.getComponentEnabledSetting(comp)) {
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED_USER,
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED_UNTIL_USED -> false
                else -> manifestEnabled(context, id)
            }
        }

        internal fun enabledAliases(context: Context): List<String> =
            ALIASES.keys.filter { effectivelyEnabled(context, it) }

        /** All twelve alternatives exist and can be addressed on this build. */
        internal fun supported(context: Context): Boolean =
            ALIASES.keys.all { exists(context, it) }

        private fun rawPreference(context: Context): String? = try {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "original")
        } catch (_: Exception) { null }

        private fun readPreference(context: Context): String? {
            val raw = rawPreference(context)
            return if (raw != null && ALIASES.containsKey(raw) && exists(context, raw)) raw else null
        }

        private fun writePreference(context: Context, id: String): Boolean {
            return try {
                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .edit().putString(KEY, id).commit()
            } catch (_: Exception) { false }
        }

        private fun applyAtomic(context: Context, target: String): Boolean {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return false
            return try {
                val settings = ALIASES.keys.map { id ->
                    PackageManager.ComponentEnabledSetting(
                        component(context, id),
                        if (id == target) PackageManager.COMPONENT_ENABLED_STATE_ENABLED
                        else PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP,
                    )
                }
                context.packageManager.setComponentEnabledSettings(settings)
                true
            } catch (_: Exception) { false }
        }

        private fun applySequential(context: Context, target: String): Boolean {
            val pm = context.packageManager
            return try {
                // Enable the replacement first so there is never a moment with
                // zero launcher components; then disable the old entry.
                if (!effectivelyEnabled(context, target)) {
                    pm.setComponentEnabledSetting(
                        component(context, target),
                        PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                        PackageManager.DONT_KILL_APP,
                    )
                }
                for (candidate in ALIASES.keys) {
                    if (candidate == target || !effectivelyEnabled(context, candidate)) continue
                    pm.setComponentEnabledSetting(
                        component(context, candidate),
                        PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                        PackageManager.DONT_KILL_APP,
                    )
                }
                true
            } catch (_: Exception) { false }
        }

        private fun verifyOnly(context: Context, target: String): Boolean {
            val enabled = enabledAliases(context)
            return enabled.size == 1 && enabled[0] == target && effectivelyEnabled(context, target)
        }

        private fun restoreSnapshot(context: Context, previousPreference: String?, initialEnabled: List<String>) {
            val fallback = when {
                previousPreference != null && exists(context, previousPreference) -> previousPreference
                initialEnabled.size == 1 && exists(context, initialEnabled[0]) -> initialEnabled[0]
                else -> "original"
            }
            val switched = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                applyAtomic(context, fallback) && verifyOnly(context, fallback)
            } else {
                applySequential(context, fallback) && verifyOnly(context, fallback)
            }
            if (!switched) {
                // Last-resort recovery: guarantee at least one manifest launcher
                // component remains enabled if the platform refused the switch.
                try {
                    context.packageManager.setComponentEnabledSetting(
                        component(context, fallback),
                        PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                        PackageManager.DONT_KILL_APP,
                    )
                } catch (_: Exception) { /* next launch repair retries */ }
            }
        }

        private fun switchTo(context: Context, target: String, previousPreference: String?): Boolean {
            val initialEnabled = enabledAliases(context)
            val switched = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                applyAtomic(context, target)
            } else {
                applySequential(context, target)
            }
            if (!switched || !verifyOnly(context, target)) {
                restoreSnapshot(context, previousPreference, initialEnabled)
                return false
            }
            return true
        }

        /** Repair launcher state on launch without writing when already correct. */
        fun repair(context: Context) {
            synchronized(LOCK) {
                val app = context.applicationContext
                if (!supported(app)) {
                    // Partial/legacy builds: make sure Original is usable if present.
                    if (exists(app, "original") && !effectivelyEnabled(app, "original")) {
                        try {
                            app.packageManager.setComponentEnabledSetting(
                                component(app, "original"),
                                PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                                PackageManager.DONT_KILL_APP,
                            )
                        } catch (_: Exception) { /* leave platform default */ }
                    }
                    return
                }
                val raw = rawPreference(app) ?: "original"
                val validRaw = ALIASES.containsKey(raw) && exists(app, raw)
                val target = if (validRaw) raw else "original"
                if (!validRaw) writePreference(app, target)
                val enabled = enabledAliases(app)
                if (enabled.size == 1 && enabled[0] == target) return
                if (!switchTo(app, target, if (validRaw) target else "original")) {
                    // If the stored target was valid but could not be applied,
                    // leave it for the next launch and ensure Original works now.
                    if (target != "original") switchTo(app, "original", target)
                }
            }
        }
    }

    @JavascriptInterface
    fun supported(): Boolean = synchronized(LOCK) { supported(appContext) }

    @JavascriptInterface
    fun getSelected(): String = synchronized(LOCK) {
        val stored = readPreference(appContext)
        val enabled = enabledAliases(appContext)
        if (enabled.size == 1 && exists(appContext, enabled[0])) {
            if (stored != enabled[0]) writePreference(appContext, enabled[0])
            return@synchronized enabled[0]
        }
        return@synchronized stored ?: "original"
    }

    @JavascriptInterface
    fun setIcon(id: String): Boolean = synchronized(LOCK) {
        if (!supported(appContext) || !exists(appContext, id)) return@synchronized false
        val previous = try {
            appContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "original")
        } catch (_: Exception) {
            // Without a readable preference store the selection cannot be
            // persisted or rolled back reliably; fail before touching launcher state.
            return@synchronized false
        }
        if (!switchTo(appContext, id, previous)) return@synchronized false
        if (!writePreference(appContext, id)) {
            // Components changed but the preference could not be committed:
            // restore the previous working launcher entry and report failure.
            restoreSnapshot(appContext, previous, if (previous != null && exists(appContext, previous)) listOf(previous) else listOf("original"))
            return@synchronized false
        }
        if (!verifyOnly(appContext, id)) {
            restoreSnapshot(appContext, previous, if (previous != null && exists(appContext, previous)) listOf(previous) else listOf("original"))
            return@synchronized false
        }
        true
    }
}
