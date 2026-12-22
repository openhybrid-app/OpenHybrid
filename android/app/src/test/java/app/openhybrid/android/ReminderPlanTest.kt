package app.openhybrid.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/**
 * The per-date reminder scheduler must never turn junk from JS into an alarm,
 * and its trigger maths must be timezone/DST safe. These pure tests cover the
 * parsing, cap, trigger instant and stable request codes.
 */
class ReminderPlanTest {

    @Test
    fun parseDatesKeepsOnlyRealUniqueIsoDatesInOrder() {
        val json = """["2026-07-03","2026-07-01","2026-07-01","2026-02-30","not a date","2026-07-02"]"""
        assertEquals(
            listOf("2026-07-01", "2026-07-02", "2026-07-03"),
            ReminderPlan.parseDates(json),
        )
    }

    @Test
    fun parseDatesTreatsMissingOrJunkInputAsEmpty() {
        assertEquals(emptyList<String>(), ReminderPlan.parseDates(null))
        assertEquals(emptyList<String>(), ReminderPlan.parseDates(""))
        assertEquals(emptyList<String>(), ReminderPlan.parseDates("not json"))
        assertEquals(emptyList<String>(), ReminderPlan.parseDates("""["2026-13-01"]"""))
    }

    @Test
    fun parseDatesIsCapped() {
        val start = LocalDate.parse("2026-01-01")
        val many = (0 until 40).map { start.plusDays(it.toLong()).toString() }
        val parsed = ReminderPlan.parseDates(ReminderPlan.toJson(many))
        assertEquals(ReminderPlan.MAX_DATES, parsed.size)
        assertEquals(many.first(), parsed.first())
        assertEquals(many[ReminderPlan.MAX_DATES - 1], parsed.last())
    }

    @Test
    fun toJsonRoundTripsThroughParse() {
        val dates = listOf("2026-07-01", "2026-07-04")
        assertEquals(dates, ReminderPlan.parseDates(ReminderPlan.toJson(dates)))
    }

    @Test
    fun validDateIsStrictAboutRealCalendarDays() {
        assertTrue(ReminderPlan.validDate("2026-07-01"))
        assertTrue(ReminderPlan.validDate("2028-02-29")) // leap day
        assertFalse(ReminderPlan.validDate("2026-02-29"))
        assertFalse(ReminderPlan.validDate("2026-7-1"))
        assertFalse(ReminderPlan.validDate(""))
        assertFalse(ReminderPlan.validDate(null))
    }

    @Test
    fun triggerMillisIsTheExpectedInstantInUtc() {
        val expected = Instant.parse("2026-07-01T07:30:00Z").toEpochMilli()
        assertEquals(expected, ReminderPlan.triggerMillis("2026-07-01", 7, 30, ZoneOffset.UTC))
    }

    @Test
    fun triggerMillisRejectsAnInvalidDateAndClampsTheClock() {
        assertNull(ReminderPlan.triggerMillis("not-a-date", 7, 30, ZoneOffset.UTC))
        val clamped = ReminderPlan.triggerMillis("2026-07-01", 99, 99, ZoneOffset.UTC)
        val expected = Instant.parse("2026-07-01T23:59:00Z").toEpochMilli()
        assertEquals(expected, clamped)
    }

    @Test
    fun futureDatesDropsPastAndInvalidDates() {
        val now = Instant.parse("2026-07-01T08:00:00Z").toEpochMilli()
        val dates = listOf("2000-01-01", "2026-07-01", "2026-07-02", "2099-01-01")
        assertEquals(
            listOf("2026-07-02", "2099-01-01"),
            ReminderPlan.futureDates(dates, 7, 30, now, ZoneOffset.UTC),
        )
    }

    @Test
    fun requestCodesAreStableAndDistinctPerDate() {
        val a = ReminderPlan.requestCode("2026-07-01")
        assertEquals(a, ReminderPlan.requestCode("2026-07-01"))
        assertNotEquals(a, ReminderPlan.requestCode("2026-07-02"))
    }
}
