package app.openhybrid.android

import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeParseException

/**
 * Pure date/time rules for the per-date training reminder alarms.
 *
 * JS owns WHICH dates deserve a reminder (`js/notifications/reminder-plan.js`);
 * this object only validates and schedules the dates it receives. Keeping it
 * pure makes the parsing, DST-safe trigger maths and request codes unit-testable
 * without an Android device.
 */
object ReminderPlan {
    /** Ceiling for one schedule; the JS lookahead is 14 days. */
    const val MAX_DATES = 31

    /**
     * A safe request code per calendar date. Stable across app restarts (the
     * same date must cancel the same PendingIntent) and unique across a short
     * lookahead.
     */
    fun requestCode(date: String): Int {
        val epochDay = try {
            LocalDate.parse(date).toEpochDay()
        } catch (_: DateTimeParseException) {
            return 0
        }
        return BASE_REQUEST_CODE + (epochDay % 10000L).toInt()
    }

    /** Validate one YYYY-MM-DD date. */
    fun validDate(value: String?): Boolean {
        val text = value ?: return false
        if (text.isBlank()) return false
        return try {
            LocalDate.parse(text)
            true
        } catch (_: DateTimeParseException) {
            false
        }
    }

    /**
     * Extract valid ISO dates from the JS array. Forgiving about surrounding
     * JSON noise, strict about the dates themselves: anything that is not a real
     * calendar day is dropped rather than scheduled.
     */
    fun parseDates(json: String?): List<String> {
        if (json.isNullOrBlank()) return emptyList()
        return DATE_PATTERN.findAll(json)
            .map { it.groupValues[1] }
            .filter { validDate(it) }
            .distinct()
            .sorted()
            .take(MAX_DATES)
            .toList()
    }

    /** Serialize the persisted date list in the same shape parseDates reads. */
    fun toJson(dates: List<String>): String =
        dates.joinToString(separator = ",", prefix = "[", postfix = "]") { "\"$it\"" }

    /**
     * The absolute instant for a date at hour:minute in the device timezone.
     * A DST gap resolves forward (02:30 on a spring-forward day fires at 03:30).
     */
    fun triggerMillis(
        date: String,
        hour: Int,
        minute: Int,
        zone: ZoneId = ZoneId.systemDefault(),
    ): Long? {
        val day = try {
            LocalDate.parse(date)
        } catch (_: DateTimeParseException) {
            return null
        }
        val safeHour = hour.coerceIn(0, 23)
        val safeMinute = minute.coerceIn(0, 59)
        return try {
            ZonedDateTime.of(day, LocalTime.of(safeHour, safeMinute), zone).toInstant().toEpochMilli()
        } catch (_: Exception) {
            null
        }
    }

    /** Dates whose trigger is still ahead of `nowMillis`, oldest first. */
    fun futureDates(
        dates: List<String>,
        hour: Int,
        minute: Int,
        nowMillis: Long = System.currentTimeMillis(),
        zone: ZoneId = ZoneId.systemDefault(),
    ): List<String> = dates.filter { date ->
        val trigger = triggerMillis(date, hour, minute, zone) ?: return@filter false
        trigger > nowMillis
    }

    private const val BASE_REQUEST_CODE = 5000
    private val DATE_PATTERN = Regex("\"(\\d{4}-\\d{2}-\\d{2})\"")
}
