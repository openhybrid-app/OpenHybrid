package app.openhybrid.android

/**
 * Pure validation and deterministic math for the ongoing workout notification.
 *
 * The web timer stays authoritative. This object defines the bounded snapshot
 * the native layer is allowed to mirror, and the only state transition a
 * notification action may perform without the WebView (extend rest by 30 s).
 * No Android imports so local JVM tests can exercise every boundary.
 */
object WorkoutLivePlan {
    const val MAX_PAYLOAD_CHARS = 4096
    const val MAX_TITLE_CHARS = 120
    const val MAX_SESSION_KEY_CHARS = 200
    const val MAX_NEXT_TEXT_CHARS = 160
    const val MAX_LIFT_CHARS = 120
    const val MAX_REST_AHEAD_MS = 11 * 60 * 1000L
    const val MAX_ACTIVE_AHEAD_MS = 2 * 60 * 1000L
    const val MAX_DAY_MS = 24 * 60 * 60 * 1000L

    private val REST_ID = Regex("^[A-Za-z0-9_-]{1,64}$")
    val VISIBILITIES = setOf("public", "private", "secret")

    data class Rest(
        val id: String,
        val lift: String,
        val setNumber: Int,
        val setTotal: Int,
        val endsAt: Long,
        val totalSec: Int,
        val remainingSec: Int,
        val paused: Boolean,
        val silent: Boolean,
        val pausedByWorkout: Boolean = false,
    )

    data class Snapshot(
        val sessionKey: String,
        val title: String,
        val startedAt: Long,
        val setsDone: Int,
        val setsTotal: Int,
        val nextText: String,
        val sound: Boolean,
        val visibility: String,
        val rest: Rest?,
        val paused: Boolean = false,
        val pausedAt: Long = 0L,
        val pausedMs: Long = 0L,
        val activeMs: Long = 0L,
    )

    /** Strip control characters and cap display copy before it reaches a notification. */
    fun sanitizeText(raw: String?, maxChars: Int): String {
        if (raw == null) return ""
        val cleaned = StringBuilder(minOf(raw.length, maxChars))
        for (ch in raw) {
            if (cleaned.length >= maxChars) break
            when {
                ch == '\n' || ch == '\t' -> cleaned.append(' ')
                ch.code >= 0x20 && ch.code != 0x7f -> cleaned.append(ch)
            }
        }
        return cleaned.toString().trim()
    }

    /** A rest is live while it still has time and is either paused or not past its end. */
    fun isRestLive(rest: Rest?, now: Long): Boolean {
        if (rest == null) return false
        if (rest.paused) return rest.remainingSec > 0
        return rest.remainingSec > 0 && rest.endsAt > now
    }

    fun isRestExpired(rest: Rest?, now: Long): Boolean {
        if (rest == null || rest.paused) return false
        return rest.remainingSec <= 0 || rest.endsAt <= now
    }

    /** Notification-only +30 seconds extension; clamped to the 10-minute rest ceiling. */
    fun extendRest(rest: Rest): Rest = rest.copy(
        remainingSec = (rest.remainingSec + 30).coerceIn(0, 600),
        totalSec = (rest.totalSec + 30).coerceIn(30, 600),
        endsAt = if (rest.endsAt > 0L) rest.endsAt + 30_000L else 0L,
    )

    fun setLabel(rest: Rest): String = when {
        rest.setTotal > 0 && rest.setNumber in 1..rest.setTotal -> "Set ${rest.setNumber} of ${rest.setTotal}"
        rest.setNumber > 0 -> "Set ${rest.setNumber}"
        else -> ""
    }

    fun restLine(rest: Rest): String {
        val parts = ArrayList<String>(2)
        if (rest.lift.isNotBlank()) parts.add(rest.lift)
        val label = setLabel(rest)
        if (label.isNotBlank()) parts.add(label)
        return parts.joinToString(" · ")
    }

    fun activeLine(snapshot: Snapshot): String {
        val sets = if (snapshot.setsTotal > 0) {
            "${snapshot.setsDone.coerceIn(0, snapshot.setsTotal)}/${snapshot.setsTotal} sets"
        } else ""
        return listOf(sets, snapshot.nextText.takeIf { it.isNotBlank() }?.let { "Next: $it" } ?: "")
            .filter { it.isNotBlank() }
            .joinToString(" · ")
    }

    fun isValidRestId(id: String?): Boolean = id != null && REST_ID.matches(id)

    /** Live paused duration including the current paused interval. */
    fun pausedElapsedMs(snapshot: Snapshot, now: Long): Long {
        if (!snapshot.paused || snapshot.pausedAt <= 0L) return 0L
        return maxOf(0L, now - snapshot.pausedAt)
    }

    fun totalPausedMs(snapshot: Snapshot, now: Long): Long =
        maxOf(0L, snapshot.pausedMs) + pausedElapsedMs(snapshot, now)

    /** Active workout time: frozen while paused, chronometer-driven while running. */
    fun activeElapsedMs(snapshot: Snapshot, now: Long): Long = when {
        snapshot.paused -> maxOf(0L, snapshot.activeMs)
        snapshot.startedAt > 0L -> maxOf(0L, now - snapshot.startedAt)
        else -> maxOf(0L, snapshot.activeMs)
    }

    /** Freeze the running workout (and any running rest) at [now]. */
    fun pauseSnapshot(snapshot: Snapshot, now: Long): Snapshot {
        if (snapshot.paused) return snapshot
        val active = activeElapsedMs(snapshot, now)
        val frozenRest = snapshot.rest?.let { r ->
            if (r.paused) r else {
                val remaining = if (r.endsAt > now) ((r.endsAt - now + 999L) / 1000L).toInt().coerceIn(0, 600) else r.remainingSec
                r.copy(paused = true, remainingSec = remaining, endsAt = now + remaining * 1000L, pausedByWorkout = true)
            }
        }
        return snapshot.copy(
            paused = true,
            pausedAt = now,
            activeMs = active,
            startedAt = 0L,
            rest = frozenRest,
            pausedMs = totalPausedMs(snapshot, now),
        )
    }

    /** Resume from a pause; only a rest frozen by the workout resumes automatically. */
    fun resumeSnapshot(snapshot: Snapshot, now: Long): Snapshot {
        if (!snapshot.paused) return snapshot
        val accumulated = totalPausedMs(snapshot, now)
        val resumedRest = snapshot.rest?.let { r ->
            if (r.paused && r.pausedByWorkout) {
                r.copy(paused = false, endsAt = now + maxOf(0, r.remainingSec) * 1000L, pausedByWorkout = false)
            } else r
        }
        return snapshot.copy(
            paused = false,
            pausedAt = 0L,
            pausedMs = accumulated,
            startedAt = maxOf(0L, now - maxOf(0L, snapshot.activeMs)),
            rest = resumedRest,
        )
    }

}
