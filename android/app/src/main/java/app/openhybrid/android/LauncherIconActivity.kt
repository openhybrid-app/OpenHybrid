package app.openhybrid.android

import android.app.Activity
import android.content.Intent
import android.os.Bundle

/**
 * Transparent launcher trampoline targeted by the Studio 3.0 icon activity
 * aliases. MainActivity stays the root of the task and keeps its WebView and
 * active session untouched while aliases switch; this trampoline immediately
 * forwards to MainActivity with launcher semantics and finishes.
 */
class LauncherIconActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val launch = Intent(this, MainActivity::class.java).apply {
            action = Intent.ACTION_MAIN
            addCategory(Intent.CATEGORY_LAUNCHER)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        }
        startActivity(launch)
        finish()
    }
}
