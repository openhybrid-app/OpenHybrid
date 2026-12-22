package app.openhybrid.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId

class GarminSyncPlanTest {
    private val zone = ZoneId.of("Australia/Sydney")

    @Test
    fun buildsInclusiveLocalDateWindowAcrossMonthAndDaylightSavingBoundaries() {
        val now = java.time.ZonedDateTime.of(2026, 12, 21, 21, 30, 0, 0, zone).toInstant().toEpochMilli()
        val window = GarminSyncPlan.window(now, zone, days = 14)
        assertEquals("2026-12-08", window.startDate)
        assertEquals("2026-12-21", window.endDate)
        assertEquals(14, window.days)

        val dstNow = java.time.ZonedDateTime.of(2026, 10, 5, 0, 15, 0, 0, zone).toInstant().toEpochMilli()
        val dst = GarminSyncPlan.window(dstNow, zone, days = 3)
        assertEquals(LocalDate.parse("2026-10-03").toString(), dst.startDate)
        assertEquals(LocalDate.parse("2026-10-05").toString(), dst.endDate)
    }

    @Test
    fun clampsScopeAndActivityPagingToBoundedRanges() {
        val config = GarminSyncPlan.SyncConfig(
            syncHealth = false, syncActivities = true, days = 900, recentDays = 99, activityLimit = 9999,
        ).normalized()
        assertEquals(90, config.days)
        assertEquals(14, config.recentDays)
        assertEquals(GarminSyncPlan.MAX_ACTIVITY_LIMIT, config.activityLimit)
        assertFalse(config.syncHealth)
        assertTrue(config.syncActivities)
        assertEquals(1, GarminSyncPlan.window(0L, zone, 0).days)
    }

    @Test
    fun coalescesFrequentTriggersButAlwaysRunsExplicitOnes() {
        val now = 1_000_000L
        assertTrue(GarminSyncPlan.shouldSkip("foreground", now - 60_000L, now))
        assertFalse(GarminSyncPlan.shouldSkip("foreground", now - GarminSyncPlan.FOREGROUND_MIN_INTERVAL_MS, now))
        assertTrue(GarminSyncPlan.shouldSkip("periodic", now - 10_000L, now))
        assertTrue(GarminSyncPlan.shouldSkip("background", now - 60_000L, now))
        assertFalse(GarminSyncPlan.shouldSkip("connect", now - 10L, now))
        assertFalse(GarminSyncPlan.shouldSkip("post-workout", now - 10L, now))
        assertFalse(GarminSyncPlan.shouldSkip("manual", now - 10L, now))
        assertFalse(GarminSyncPlan.shouldSkip("foreground", 0L, now))
    }

    @Test
    fun distinguishesRetryableFailuresAndBoundedStaging() {
        assertTrue(GarminSyncPlan.retryableError("network-error"))
        assertTrue(GarminSyncPlan.retryableError("rate-limited"))
        assertFalse(GarminSyncPlan.retryableError("key-rejected"))
        assertFalse(GarminSyncPlan.retryableError("storage-error"))
        assertTrue(GarminSyncPlan.stagedWithinLimit(1024))
        assertFalse(GarminSyncPlan.stagedWithinLimit(0))
        assertFalse(GarminSyncPlan.stagedWithinLimit(GarminSyncPlan.MAX_STAGED_BYTES + 1))
        assertEquals("post-workout", GarminSyncPlan.normalizeReason(" Post-Workout "))
        assertEquals("background", GarminSyncPlan.normalizeReason("unexpected"))
    }
}
