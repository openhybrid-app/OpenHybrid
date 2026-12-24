@file:Suppress("DEPRECATION")

package app.openhybrid.android

import android.content.ComponentName
import android.content.Context
import android.content.pm.PackageManager
import android.webkit.JavascriptInterface

/**
 * Studio 3.0 device-local Android launcher icon switching.
 *
 * The launcher entry for each icon is an exported MAIN/LAUNCHER activity-alias
 * targeting LauncherIconActivity (a transparent trampoline that forwards to
 * MainActivity). MainActivity stays enabled and keeps all non-launcher intent
 * filters, so switching never disables the activity, never kills the WebView
 * task and never changes app data/identity. Aliases are enabled/disabled with
 * DONT_KILL_APP; the new alias is enabled before old aliases are disabled and
 * state is repaired deterministically on every launch. Never synced remotely.
 */
class Studio3LauncherIconBridge(private val context: Context) {

    companion object {
        private const val PREFS = "studio3_launcher_icon"
        private const val KEY = "selected"
        private val ALIASES: Map<String, String> = linkedMapOf(
            "original" to "LauncherIconOriginal",
            "studio" to "LauncherIconStudio",
            "midnight" to "LauncherIconMidnight",
            "arctic" to "LauncherIconArctic",
            "signature-teal" to "LauncherIconSignatureTeal",
            "performance-blue" to "LauncherIconPerformanceBlue",
            "stealth" to "LauncherIconStealth",
            "christmas" to "LauncherIconChristmas",
            "halloween" to "LauncherIconHalloween",
        )
        private fun component(context: Context, id: String): ComponentName {
            val alias = ALIASES[id] ?: ALIASES.getValue("original")
            return ComponentName(context.packageName, "${context.packageName}.$alias")
        }
        private fun available(context: Context, id: String): Boolean {
            if (!ALIASES.containsKey(id)) return false
            return try {
                context.packageManager.getActivityInfo(component(context, id), 0)
                true
            } catch (_: Exception) { false }
        }
        private fun isEffectiveEnabled(context: Context, id: String): Boolean {
            if (!available(context, id)) return false
            val comp = component(context, id)
            val state = context.packageManager.getComponentEnabledSetting(comp)
            if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) return true
            if (state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED ||
                state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED_USER) return false
            return try {
                context.packageManager.getActivityInfo(comp, 0).enabled
            } catch (_: Exception) { false }
        }
        fun repair(context: Context) {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val stored = prefs.getString(KEY, "original") ?: "original"
            val target = if (available(context, stored)) stored else "original"
            if (target == "original" && stored != "original") prefs.edit().putString(KEY, "original").apply()
            enableOnly(context, target)
        }
        private fun enableOnly(context: Context, id: String) {
            val target = if (available(context, id)) id else "original"
            val pm = context.packageManager
            try {
                // Enable the new alias first so there is never a moment with zero
                // launcher components; then disable every other alias.
                pm.setComponentEnabledSetting(component(context, target), PackageManager.COMPONENT_ENABLED_STATE_ENABLED, PackageManager.DONT_KILL_APP)
                for (candidate in ALIASES.keys) {
                    if (candidate == target || !available(context, candidate)) continue
                    if (isEffectiveEnabled(context, candidate)) {
                        pm.setComponentEnabledSetting(component(context, candidate), PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP)
                    }
                }
            } catch (_: Exception) { /* repair retried on next launch */ }
        }
    }

    @JavascriptInterface
    fun supported(): Boolean = available(context, "original") && ALIASES.keys.all { available(context, it) }

    @JavascriptInterface
    fun getSelected(): String {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val stored = prefs.getString(KEY, "original") ?: "original"
        return if (available(context, stored)) stored else "original"
    }

    @JavascriptInterface
    fun setIcon(id: String): Boolean {
        if (!available(context, id)) return false
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        enableOnly(context, id)
        // Persist after enabling: a crash mid-switch repairs from the previous
        // selection or falls back to Original without leaving no launcher icon.
        prefs.edit().putString(KEY, id).apply()
        return true
    }
}
