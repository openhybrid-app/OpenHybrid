package app.openhybrid.android

import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * Pure, JVM-testable policy for automatic Garmin synchronisation.
 *
 * The Android host owns durable background retrieval; this object decides the
 * inclusive local-date window, bounded scope, request coalescing rules and
 * retry eligibility without touching Android APIs.
 */
object GarminSyncPlan {
    const val MAX_STAGED_BYTES = 4 * 1024 * 1024
    const val MAX_ACTIVITY_LIMIT = 100
    const val DEFAULT_DAYS = 14
    const val DEFAULT_RECENT_DAYS = 2
    const val DEFAULT_ACTIVITY_LIMIT = 100
    const val FOREGROUND_MIN_INTERVAL_MS = 2L * 60L * 1000L
    const val BACKGROUND_MIN_INTERVAL_MS = 10L * 60L * 1000L
    const val PERIODIC_MIN_INTERVAL_MS = 45L * 60L * 1000L
    const val PERIODIC_HOURS = 6L

    val REASONS = setOf(
        "connect", "cold-start", "foreground", "surface", "post-workout", "online",
        "manual", "periodic", "background",
    )

    data class SyncConfig(
        val syncHealth: Boolean = true,
        val syncActivities: Boolean = true,
        val days: Int = DEFAULT_DAYS,
        val recentDays: Int = DEFAULT_RECENT_DAYS,
        val activityLimit: Int = DEFAULT_ACTIVITY_LIMIT,
    ) {
        fun normalized(): SyncConfig = copy(
            days = days.coerceIn(1, 90),
            recentDays = recentDays.coerceIn(0, 14),
            activityLimit = activityLimit.coerceIn(1, MAX_ACTIVITY_LIMIT),
        )
    }

    data class SyncWindow(val startDate: String, val endDate: String, val days: Int)

    /** Inclusive local calendar window ending on the device's current day. */
    fun window(nowMs: Long, zone: ZoneId = ZoneId.systemDefault(), days: Int = DEFAULT_DAYS): SyncWindow {
        val bounded = days.coerceIn(1, 90)
        val end: LocalDate = Instant.ofEpochMilli(nowMs).atZone(zone).toLocalDate()
        val start = end.minusDays((bounded - 1).toLong())
        return SyncWindow(start.toString(), end.toString(), bounded)
    }

    fun normalizeReason(raw: String?): String {
        val value = raw?.trim()?.lowercase().orEmpty()
        return if (value in REASONS) value else "background"
    }

    /** Coalesce frequent surface/navigation triggers; explicit connect,
     * post-workout and manual triggers always run. */
    fun shouldSkip(reason: String, lastAttemptAtMs: Long, nowMs: Long): Boolean {
        val normalized = normalizeReason(reason)
        val interval = when (normalized) {
            "foreground", "cold-start", "surface", "online" -> FOREGROUND_MIN_INTERVAL_MS
            "periodic" -> PERIODIC_MIN_INTERVAL_MS
            "background" -> BACKGROUND_MIN_INTERVAL_MS
            else -> return false
        }
        if (lastAttemptAtMs <= 0L) return false
        val elapsed = nowMs - lastAttemptAtMs
        return elapsed in 0 until interval
    }

    fun retryableError(code: String?): Boolean = when (code) {
        "network-error", "timeout", "provider-unavailable", "rate-limited",
        "http-429", "sync-failed", "token-failed", "sync-error" -> true
        else -> false
    }

    fun stagedWithinLimit(bytes: Int): Boolean = bytes in 1..MAX_STAGED_BYTES
}
