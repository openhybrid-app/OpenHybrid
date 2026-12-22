package app.openhybrid.android

/**
 * Pure validation for the single native rest-alert snapshot.
 *
 * The web timer is authoritative. This object only accepts the bounded JSON
 * shape produced by `js/timers.js`, so a malformed or hostile bridge call can
 * never create an alarm or a notification. Kept free of Android imports so the
 * local JVM tests can exercise every boundary.
 */
object RestAlertPlan {
    const val MAX_AHEAD_MS = 10 * 60 * 1000L
    const val EARLY_TOLERANCE_MS = 1_500L
    const val LATE_TOLERANCE_MS = 2 * 60 * 1000L
    const val MAX_PAYLOAD_CHARS = 1_024

    data class Snapshot(
        val id: String,
        val endsAt: Long,
        val totalSec: Int,
        val remainingSec: Int,
        val paused: Boolean,
        val silent: Boolean,
    )

    enum class Delivery { EARLY, DUE, TOO_LATE, NONE }

    private val FIELD = Regex("\"([A-Za-z][A-Za-z0-9]*)\"\\s*:\\s*(\"[^\"]*\"|true|false|-?\\d+)")
    private val RESIDUAL = Regex("[\\s{},]")
    private val ID = Regex("^[A-Za-z0-9_-]{1,64}$")
    private val REQUIRED = setOf(
        "v", "id", "endsAt", "totalSec", "remainingSec", "paused", "silent",
    )

    /**
     * Parse one bridge payload. Requires exactly the seven expected keys, no
     * trailing content, a bounded length and strict scalar ranges.
     */
    fun parse(json: String?): Snapshot? {
        val text = json?.trim() ?: return null
        if (text.length !in 2..MAX_PAYLOAD_CHARS) return null
        if (!text.startsWith("{") || !text.endsWith("}")) return null

        val values = LinkedHashMap<String, String>()
        for (match in FIELD.findAll(text)) {
            val key = match.groupValues[1]
            if (values.put(key, match.groupValues[2]) != null) return null
        }
        if (values.keys != REQUIRED) return null
        if (FIELD.replace(text, "").replace(RESIDUAL, "").isNotEmpty()) return null

        if (values["v"]?.toIntOrNull() != 1) return null

        val idRaw = values["id"] ?: return null
        if (!idRaw.startsWith("\"") || !idRaw.endsWith("\"")) return null
        val id = idRaw.substring(1, idRaw.length - 1)
        if (!ID.matches(id)) return null

        val endsAt = values["endsAt"]?.toLongOrNull() ?: return null
        if (endsAt <= 0L) return null

        val totalSec = values["totalSec"]?.toIntOrNull() ?: return null
        if (totalSec !in 30..600) return null

        // Adjusting/resuming/restoring an existing rest may legitimately leave
        // fewer than 30 seconds. The total remains the 30..600 prescription.
        val remainingSec = values["remainingSec"]?.toIntOrNull() ?: return null
        if (remainingSec !in 0..600) return null

        val paused = values["paused"]?.toBooleanStrictOrNull() ?: return null
        val silent = values["silent"]?.toBooleanStrictOrNull() ?: return null

        return Snapshot(id, endsAt, totalSec, remainingSec, paused, silent)
    }

    /**
     * Decide what a receiver should do now. A rest more than two minutes late is
     * stale and must not interrupt the next set; an alarm more than 1.5 seconds
     * early is re-armed instead of notifying early.
     */
    fun delivery(nowMillis: Long, snapshot: Snapshot): Delivery {
        if (snapshot.paused || snapshot.remainingSec <= 0) return Delivery.NONE
        val delta = nowMillis - snapshot.endsAt
        return when {
            delta > LATE_TOLERANCE_MS -> Delivery.TOO_LATE
            delta < -EARLY_TOLERANCE_MS -> Delivery.EARLY
            else -> Delivery.DUE
        }
    }
}
