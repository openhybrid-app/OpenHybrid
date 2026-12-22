package app.openhybrid.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * The native live notification mirrors JS state and may only perform the one
 * deterministic +30 s extension. These tests pin the pure boundaries.
 */
class WorkoutLivePlanTest {
    private fun rest(
        id: String = "rest-abc_123",
        lift: String = "Bench Press",
        setNumber: Int = 3,
        setTotal: Int = 4,
        endsAt: Long = 2_000_000L,
        totalSec: Int = 90,
        remainingSec: Int = 42,
        paused: Boolean = false,
        silent: Boolean = false,
    ) = WorkoutLivePlan.Rest(id, lift, setNumber, setTotal, endsAt, totalSec, remainingSec, paused, silent)

    @Test
    fun restIsLiveOnlyWhileTimeRemainsAndNotExpired() {
        val r = rest()
        assertTrue(WorkoutLivePlan.isRestLive(r, 1_900_000L))
        assertFalse(WorkoutLivePlan.isRestLive(r, 2_000_000L))
        assertFalse(WorkoutLivePlan.isRestLive(r.copy(remainingSec = 0), 1_900_000L))
        assertTrue(WorkoutLivePlan.isRestLive(r.copy(paused = true, endsAt = 1_000L), 3_000_000L))
        assertTrue(WorkoutLivePlan.isRestExpired(r, 2_100_000L))
        assertFalse(WorkoutLivePlan.isRestExpired(r.copy(paused = true), 3_000_000L))
    }

    @Test
    fun extendRestAddsThirtySecondsAndClampsToTenMinutes() {
        val extended = WorkoutLivePlan.extendRest(rest(endsAt = 2_000_000L, remainingSec = 42, totalSec = 90))
        assertEquals(2_030_000L, extended.endsAt)
        assertEquals(72, extended.remainingSec)
        assertEquals(120, extended.totalSec)
        val capped = WorkoutLivePlan.extendRest(rest(remainingSec = 590, totalSec = 590))
        assertEquals(600, capped.remainingSec)
        assertEquals(600, capped.totalSec)
    }

    @Test
    fun labelsDescribeRestAndActiveStatesWithoutInventingData() {
        assertEquals("Bench Press · Set 3 of 4", WorkoutLivePlan.restLine(rest()))
        assertEquals("Set 2", WorkoutLivePlan.setLabel(rest(setNumber = 2, setTotal = 0)))
        assertEquals("", WorkoutLivePlan.setLabel(rest(setNumber = 0, setTotal = 0)))
        assertEquals("12/22 sets · Next: Squat 100 kg × 5", WorkoutLivePlan.activeLine(
            WorkoutLivePlan.Snapshot("s", "Upper A", 1L, 12, 22, "Squat 100 kg × 5", true, "private", null),
        ))
    }

    @Test
    fun sanitizeTextStripsControlsAndCapsLength() {
        assertEquals("Upper A", WorkoutLivePlan.sanitizeText("  Upper\nA\u0000  ", 40))
        assertEquals(10, WorkoutLivePlan.sanitizeText("x".repeat(100), 10).length)
        assertFalse(WorkoutLivePlan.isValidRestId("bad id"))
        assertTrue(WorkoutLivePlan.isValidRestId("rest-abc_123"))
    }
    @Test
    fun pauseFreezesActiveTimeAndRunningRestAndResumeAccumulatesPause() {
        val running = WorkoutLivePlan.Snapshot(
            "session-key", "Upper A", 1_000_000L, 4, 20, "Bench 100 kg x 5",
            true, "private", null,
            paused = false, pausedAt = 0L, pausedMs = 0L, activeMs = 0L,
        )
        val restState = rest(endsAt = 1_042_000L, remainingSec = 42)
        val withRest = running.copy(rest = restState)
        val frozen = WorkoutLivePlan.pauseSnapshot(withRest, 1_010_000L)
        assertTrue(frozen.paused)
        assertEquals(10_000L, frozen.activeMs)
        assertEquals(1_010_000L, frozen.pausedAt)
        assertEquals(0L, frozen.startedAt)
        assertTrue(frozen.rest?.paused == true)
        assertEquals(32, frozen.rest?.remainingSec)
        assertEquals(true, frozen.rest?.pausedByWorkout)
        // Idempotent pause does not move time.
        assertEquals(frozen, WorkoutLivePlan.pauseSnapshot(frozen, 1_020_000L))
        // Paused active time is frozen; paused elapsed grows.
        assertEquals(10_000L, WorkoutLivePlan.activeElapsedMs(frozen, 1_050_000L))
        assertEquals(40_000L, WorkoutLivePlan.pausedElapsedMs(frozen, 1_050_000L))
        // Resume accumulates the pause and restarts the rest from its frozen remaining.
        val resumed = WorkoutLivePlan.resumeSnapshot(frozen, 1_050_000L)
        assertFalse(resumed.paused)
        assertEquals(40_000L, resumed.pausedMs)
        assertEquals(1_040_000L, resumed.startedAt)
        assertEquals(25_000L, WorkoutLivePlan.activeElapsedMs(resumed, 1_065_000L))
        assertEquals(false, resumed.rest?.paused)
        assertEquals(1_082_000L, resumed.rest?.endsAt)
        // A manually paused rest is not auto-resumed by workout resume.
        val manual = withRest.copy(rest = restState.copy(paused = true, pausedByWorkout = false))
        val frozenManual = WorkoutLivePlan.pauseSnapshot(manual, 1_010_000L)
        val resumedManual = WorkoutLivePlan.resumeSnapshot(frozenManual, 1_020_000L)
        assertTrue(resumedManual.rest?.paused == true)
        assertEquals(false, resumedManual.rest?.pausedByWorkout)
    }

}
