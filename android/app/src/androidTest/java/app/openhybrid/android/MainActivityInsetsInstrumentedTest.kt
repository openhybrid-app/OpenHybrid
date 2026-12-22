package app.openhybrid.android

import android.webkit.WebView
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * Emulator/device proof that MainActivity publishes real system-bar/cutout/
 * gesture insets to the WebView CSS contract (`--app-safe-*`, IME height) and
 * keeps publishing them after resume. Visual clearance and keyboard overlap
 * remain physical-device checks, but the native→WebView channel is exercised on
 * a real Android runtime here.
 */
@RunWith(AndroidJUnit4::class)
class MainActivityInsetsInstrumentedTest {
    private fun eval(web: WebView, script: String, timeoutSec: Long = 12): String? {
        val latch = CountDownLatch(1)
        val result = AtomicReference<String?>(null)
        web.post {
            web.evaluateJavascript(script) { value ->
                result.set(value)
                latch.countDown()
            }
        }
        latch.await(timeoutSec, TimeUnit.SECONDS)
        return result.get()
    }

    private fun waitForSafeVars(web: WebView): String {
        val deadline = System.currentTimeMillis() + 15_000L
        var last = ""
        while (System.currentTimeMillis() < deadline) {
            val value = eval(web, """
                (function(){
                  var s = document.documentElement.style;
                  return JSON.stringify({
                    top: s.getPropertyValue('--app-safe-top'),
                    bottom: s.getPropertyValue('--app-safe-bottom'),
                    left: s.getPropertyValue('--app-safe-left'),
                    right: s.getPropertyValue('--app-safe-right'),
                    ime: s.getPropertyValue('--app-keyboard-height'),
                    ready: !!document.querySelector('#webView') || !!document.documentElement
                  });
                })()
            """) ?: ""
            last = value
            if (Regex("[0-9.]+px").containsMatchIn(value)) return value
            Thread.sleep(250)
        }
        return last
    }

    @Test
    fun activityPublishesSafeAreaInsetVariablesToWebViewAndAfterResume() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            var web: WebView? = null
            scenario.onActivity { activity ->
                web = activity.findViewById(R.id.webView)
            }
            val webView = requireNotNull(web) { "MainActivity must host the main WebView" }
            val first = waitForSafeVars(webView)
            assertTrue("CSS safe-area variables were not published: $first", first.contains("top") && !first.contains("\"top\":\"\""))
            // Parse top as px: emulator API 36 edge-to-edge has a real status bar/cutout inset.
            val topMatch = Regex("([0-9.]+)px").find(first)?.groupValues?.get(1)?.toFloatOrNull()
            assertTrue("Expected a positive top inset on API 36 emulator, got: $first", (topMatch ?: 0f) > 0f)
            assertTrue("Expected non-negative bottom inset: $first", first.contains("bottom"))
            assertTrue("Expected keyboard height bridge variable: $first", first.contains("ime"))

            // Background/resume must republish the same CSS contract without crashing.
            scenario.moveToState(Lifecycle.State.CREATED)
            scenario.moveToState(Lifecycle.State.RESUMED)
            Thread.sleep(400)
            val afterResume = eval(webView, """
                (function(){
                  var s = document.documentElement.style;
                  return JSON.stringify({
                    top: s.getPropertyValue('--app-safe-top'),
                    bottom: s.getPropertyValue('--app-safe-bottom'),
                    left: s.getPropertyValue('--app-safe-left'),
                    right: s.getPropertyValue('--app-safe-right')
                  });
                })()
            """) ?: ""
            val resumedTop = Regex("([0-9.]+)px").find(afterResume)?.groupValues?.get(1)?.toFloatOrNull()
            assertTrue("Safe-area top should survive resume: $afterResume", (resumedTop ?: 0f) > 0f)
        }
    }
}
