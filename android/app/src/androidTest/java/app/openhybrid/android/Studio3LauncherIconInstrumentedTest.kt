package app.openhybrid.android

import android.content.ComponentName
import android.content.Context
import android.content.ContextWrapper
import android.content.pm.PackageManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Real-device/emulator behavioural tests for Studio 3.0 launcher icon switching.
 * These verify actual PackageManager component discovery (including disabled
 * aliases), switching outcomes, preference reconciliation and failure handling.
 */
@RunWith(AndroidJUnit4::class)
class Studio3LauncherIconInstrumentedTest {
    private lateinit var context: Context
    private lateinit var bridge: Studio3LauncherIconBridge
    private val aliases = linkedMapOf(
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

    private fun component(id: String) = ComponentName(context.packageName, "${context.packageName}.${aliases.getValue(id)}")

    private fun exists(id: String): Boolean = try {
        context.packageManager.getActivityInfo(component(id), PackageManager.MATCH_DISABLED_COMPONENTS)
        true
    } catch (_: Exception) { false }

    private fun effectiveEnabled(id: String): Boolean {
        if (!exists(id)) return false
        val state = context.packageManager.getComponentEnabledSetting(component(id))
        return when (state) {
            PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
            PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            PackageManager.COMPONENT_ENABLED_STATE_DISABLED_USER,
            PackageManager.COMPONENT_ENABLED_STATE_DISABLED_UNTIL_USED -> false
            else -> try {
                context.packageManager.getActivityInfo(component(id), PackageManager.MATCH_DISABLED_COMPONENTS).enabled
            } catch (_: Exception) { false }
        }
    }

    private fun enabledAliases(): List<String> = aliases.keys.filter { effectiveEnabled(it) }

    private fun resetToOriginal() {
        context.getSharedPreferences("studio3_launcher_icon", Context.MODE_PRIVATE).edit().clear().commit()
        assertTrue(bridge.setIcon("original"))
    }

    @Before
    fun setUp() {
        context = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext
        bridge = Studio3LauncherIconBridge(context)
        // Start from a known working launcher state regardless of previous test runs.
        resetToOriginal()
    }

    @After
    fun tearDown() {
        bridge.setIcon("original")
    }

    @Test
    fun allAliasesAreDiscoverableIncludingManifestDisabledOnes() {
        assertTrue("all twelve launcher aliases should be discoverable", bridge.supported())
        for (id in aliases.keys) assertTrue("$id should exist even when disabled", exists(id))
        assertEquals(listOf("original"), enabledAliases())
        assertEquals("original", bridge.getSelected())
    }

    @Test
    fun everyIconSwitchWorksAndLeavesExactlyOneEnabledLauncherEntry() {
        val order = listOf("studio", "midnight", "arctic", "signature-teal", "performance-blue", "stealth", "christmas", "halloween", "newyear", "easter", "birthday", "studio", "original", "arctic", "original")
        for (id in order) {
            assertTrue("switch to $id should succeed", bridge.setIcon(id))
            assertEquals("$id should be selected after switch", id, bridge.getSelected())
            assertEquals("exactly one launcher alias enabled after switching to $id", listOf(id), enabledAliases())
            val resolved = context.packageManager.queryIntentActivities(
                android.content.Intent(android.content.Intent.ACTION_MAIN).addCategory(android.content.Intent.CATEGORY_LAUNCHER).setPackage(context.packageName),
                0,
            )
            assertEquals("launcher must resolve one entry for $id", 1, resolved.size)
        }
        assertTrue(bridge.setIcon("original"))
        assertEquals(listOf("original"), enabledAliases())
    }

    @Test
    fun repairIsIdempotentAndRestoresCorruptedPreferenceToOriginal() {
        assertTrue(bridge.setIcon("midnight"))
        assertEquals(listOf("midnight"), enabledAliases())
        // Repair with correct stored state keeps the selection.
        Studio3LauncherIconBridge.repair(context)
        assertEquals(listOf("midnight"), enabledAliases())
        assertEquals("midnight", bridge.getSelected())

        // Corrupt preference value: repair must fall back to Original and persist it.
        context.getSharedPreferences("studio3_launcher_icon", Context.MODE_PRIVATE)
            .edit().putString("selected", "not-an-icon").commit()
        Studio3LauncherIconBridge.repair(context)
        assertEquals("original", bridge.getSelected())
        assertEquals(listOf("original"), enabledAliases())
        assertEquals("original", context.getSharedPreferences("studio3_launcher_icon", Context.MODE_PRIVATE).getString("selected", null))

        // Missing preference: repair returns to Original without leaving two/no entries.
        context.getSharedPreferences("studio3_launcher_icon", Context.MODE_PRIVATE).edit().remove("selected").commit()
        Studio3LauncherIconBridge.repair(context)
        assertEquals("original", bridge.getSelected())
        assertEquals(listOf("original"), enabledAliases())
    }

    @Test
    fun failedPreferenceCommitRollsBackLauncherSelection() {
        assertTrue(bridge.setIcon("studio"))
        val failing = object : ContextWrapper(context) {
            override fun getApplicationContext(): Context = this
            override fun getSharedPreferences(name: String?, mode: Int): android.content.SharedPreferences {
                throw IllegalStateException("simulated preference failure")
            }
        }
        val failingBridge = Studio3LauncherIconBridge(failing)
        assertFalse("setIcon must not report success when preference cannot persist", failingBridge.setIcon("christmas"))
        // Selection must roll back to the previous working launcher entry.
        assertEquals(listOf("studio"), enabledAliases())
        assertEquals("studio", bridge.getSelected())
    }

    @Test
    fun unsupportedBridgeAndInvalidIdsFailSafelyWithoutPersisting() {
        assertTrue(bridge.setIcon("stealth"))
        val unavailable = object : ContextWrapper(context) {
            override fun getApplicationContext(): Context = this
            override fun getPackageManager(): PackageManager = throw IllegalStateException("simulated unsupported platform")
        }
        val unavailableBridge = Studio3LauncherIconBridge(unavailable)
        assertFalse("unsupported platform must not claim support", unavailableBridge.supported())
        assertFalse("invalid icon id must fail", bridge.setIcon("not-an-icon"))
        assertEquals("stealth", bridge.getSelected())
        assertEquals(listOf("stealth"), enabledAliases())
    }

    @Test
    fun newBridgeInstanceReadsPersistedSelectionAfterRestartLikeReconciliation() {
        assertTrue(bridge.setIcon("halloween"))
        val relaunched = Studio3LauncherIconBridge(context)
        Studio3LauncherIconBridge.repair(context)
        assertEquals("halloween", relaunched.getSelected())
        assertEquals(listOf("halloween"), enabledAliases())
        assertTrue(relaunched.setIcon("original"))
        assertEquals(listOf("original"), enabledAliases())
    }
    @Test
    fun mainActivityStaysEnabledAndLauncherAliasesTargetItDirectly() {
        val pm = context.packageManager
        val main = ComponentName(context.packageName, "${context.packageName}.MainActivity")
        fun mainEnabled(): Boolean {
            val state = pm.getComponentEnabledSetting(main)
            return when (state) {
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED -> true
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED_USER,
                PackageManager.COMPONENT_ENABLED_STATE_DISABLED_UNTIL_USED -> false
                else -> try {
                    pm.getActivityInfo(main, PackageManager.MATCH_DISABLED_COMPONENTS).enabled
                } catch (_: Exception) { false }
            }
        }
        assertTrue("MainActivity starts enabled", mainEnabled())
        val launcherIntent = android.content.Intent(android.content.Intent.ACTION_MAIN)
            .addCategory(android.content.Intent.CATEGORY_LAUNCHER)
            .setPackage(context.packageName)
        for (id in listOf("original", "studio", "midnight", "halloween")) {
            assertTrue("switch to $id should succeed", bridge.setIcon(id))
            assertTrue("MainActivity must remain enabled after switching to $id", mainEnabled())
            val resolved = pm.queryIntentActivities(launcherIntent, 0)
            assertEquals("one launcher alias after switching to $id", 1, resolved.size)
            val info = resolved[0].activityInfo
            val target = info.targetActivity ?: ""
            assertTrue(
                "launcher alias for $id must target MainActivity directly (was $target)",
                target == "${context.packageName}.MainActivity" || target == ".MainActivity",
            )
        }
        assertTrue(bridge.setIcon("original"))
        assertEquals(listOf("original"), enabledAliases())
    }

}
