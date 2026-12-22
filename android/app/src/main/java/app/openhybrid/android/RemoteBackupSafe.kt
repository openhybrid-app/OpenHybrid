package app.openhybrid.android

import org.json.JSONObject
import java.net.URI
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.temporal.WeekFields
import java.util.Locale

/**
 * Pure validation, naming, retention and pending-metadata rules for optional
 * encrypted WebDAV (Nextcloud) backups. No Android framework types are used so
 * the JVM unit tests exercise the exact production decisions.
 */
object RemoteBackupSafe {
    const val MAX_URL_LENGTH = 2048
    const val MAX_FOLDER_LENGTH = 512
    const val MAX_NAME_LENGTH = 128
    const val MAX_META_BYTES = 64 * 1024
    const val MAX_PENDING_ARCHIVE_BYTES = 4L * 1024L * 1024L * 1024L + 128L * 1024L
    const val MIN_BACKUP_PASSWORD_CHARS = 8
    const val MAX_BACKUP_PASSWORD_BYTES = 512
    const val MAX_WEBDAV_PASSWORD_LENGTH = 4096
    const val MAX_VAULT_ENVELOPE_CHARS = 8192
    const val MAX_RETENTION = 365
    const val DEFAULT_DAILY = 7
    const val DEFAULT_WEEKLY = 4
    const val DEFAULT_MONTHLY = 12

    private val CONTROL = Regex("[\\u0000-\\u001f\\u007f]")
    private val REASON = Regex("^[a-z][a-z-]{0,31}$")
    private val FINGERPRINT = Regex("^[A-Za-z0-9_-]{1,120}$")
    private val REMOTE_NAME = Regex(
        "^openhybrid-(auto|manual|protected)-(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2})(\\d{2})(\\d{2})Z(?:-([1-9][0-9]{0,5}))?\\.ohb$"
    )
    private val UTC_NAME_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HHmmss'Z'").withZone(ZoneOffset.UTC)

    /**
     * Bounded shape check for an AndroidKeyStore secret envelope before any
     * Base64 decode or allocation. The vault stores only two device-bound
     * secrets, so a malformed or oversized value must fail closed.
     */
    fun vaultEnvelopeParts(encoded: String, maxChars: Int = MAX_VAULT_ENVELOPE_CHARS): Pair<String, String>? {
        if (encoded.isEmpty() || encoded.length > maxChars.coerceAtLeast(1)) return null
        val parts = encoded.split(':')
        if (parts.size != 2 || parts[0].isEmpty() || parts[1].isEmpty()) return null
        return parts[0] to parts[1]
    }

    data class RetentionSettings(
        val daily: Int = DEFAULT_DAILY,
        val weekly: Int = DEFAULT_WEEKLY,
        val monthly: Int = DEFAULT_MONTHLY,
    ) {
        fun toJson(): JSONObject = JSONObject()
            .put("daily", daily)
            .put("weekly", weekly)
            .put("monthly", monthly)

        companion object {
            fun fromJson(raw: JSONObject?): RetentionSettings = normalizeRetention(
                daily = raw?.optInt("daily", DEFAULT_DAILY) ?: DEFAULT_DAILY,
                weekly = raw?.optInt("weekly", DEFAULT_WEEKLY) ?: DEFAULT_WEEKLY,
                monthly = raw?.optInt("monthly", DEFAULT_MONTHLY) ?: DEFAULT_MONTHLY,
            )

            fun normalizeRetention(daily: Int, weekly: Int, monthly: Int): RetentionSettings = RetentionSettings(
                daily = clampRetention(daily, DEFAULT_DAILY),
                weekly = clampRetention(weekly, DEFAULT_WEEKLY),
                monthly = clampRetention(monthly, DEFAULT_MONTHLY),
            )

            private fun clampRetention(value: Int, fallback: Int): Int {
                val safe = if (value <= 0) fallback else value
                return safe.coerceIn(1, MAX_RETENTION)
            }
        }
    }

    data class ValidatedConnection(
        val url: String,
        val host: String,
        val username: String,
        val password: String,
        val folder: String,
        val folderParts: List<String>,
    )

    data class ParsedRemoteName(
        val name: String,
        val kind: String,
        val timestamp: Long,
        val dateKey: String,
        val weekKey: String,
        val monthKey: String,
        val suffix: Int,
    ) {
        val managed: Boolean get() = kind == "auto"
        val protected: Boolean get() = kind != "auto"
    }

    data class PendingMeta(
        val filename: String,
        val kind: String,
        val backupKind: String,
        val reason: String,
        val fingerprint: String,
        val statsJson: String,
        val createdAt: String,
        val appVersion: String,
        val routeCount: Int,
        val streamCount: Int,
    ) {
        fun toJson(): JSONObject = JSONObject()
            .put("filename", filename)
            .put("kind", kind)
            .put("backupKind", backupKind)
            .put("reason", reason)
            .put("fingerprint", fingerprint)
            .put("stats", JSONObject(statsJson))
            .put("createdAt", createdAt)
            .put("appVersion", appVersion)
            .put("routeCount", routeCount)
            .put("streamCount", streamCount)
    }

    class ConfigException(val code: String, message: String) : Exception(message)

    /** Validate and normalize an HTTPS WebDAV endpoint. */
    fun validateUrl(raw: String?): String {
        val text = raw?.trim().orEmpty()
        if (text.isEmpty()) throw ConfigException("invalid-config", "Enter the WebDAV server address.")
        if (text.length > MAX_URL_LENGTH || CONTROL.containsMatchIn(text) || Regex("\\s").containsMatchIn(text)) {
            throw ConfigException("invalid-config", "That WebDAV server address is not valid.")
        }
        if (text.contains("..")) throw ConfigException("invalid-config", "That WebDAV server address contains an invalid path.")
        val uri = try { URI(text) } catch (_: Exception) {
            throw ConfigException("invalid-config", "Enter a complete WebDAV URL, such as https://cloud.example.com/remote.php/dav/files/you/.")
        }
        if (!uri.scheme.equals("https", ignoreCase = true)) {
            throw ConfigException("insecure-url", "Use an HTTPS WebDAV address. Unencrypted HTTP is not allowed.")
        }
        if (!uri.userInfo.isNullOrEmpty()) {
            throw ConfigException("invalid-config", "Enter the username and app password in their own fields, not inside the server address.")
        }
        if (!uri.query.isNullOrEmpty() || !uri.fragment.isNullOrEmpty()) {
            throw ConfigException("invalid-config", "Remove any query string or fragment from the WebDAV server address.")
        }
        if (uri.host.isNullOrBlank()) throw ConfigException("invalid-config", "That WebDAV server address has no host name.")
        val rawPath = uri.rawPath.orEmpty()
        val path = if (rawPath.endsWith("/")) rawPath else "$rawPath/"
        val authority = uri.rawAuthority ?: throw ConfigException("invalid-config", "That WebDAV server address is not valid.")
        return "https://$authority$path"
    }

    fun hostOf(url: String): String = try {
        val uri = URI(url)
        if (uri.port > 0 && uri.port != 443) "${uri.host}:${uri.port}" else uri.host.orEmpty()
    } catch (_: Exception) { "" }

    fun normalizeFolder(raw: String?): Pair<String, List<String>> {
        val text = raw?.trim().orEmpty()
        if (text.length > MAX_FOLDER_LENGTH || CONTROL.containsMatchIn(text) || text.contains('\\')) {
            throw ConfigException("invalid-config", "That remote backup folder name is not valid.")
        }
        val parts = text.split('/').map { it.trim() }.filter { it.isNotEmpty() }
        if (parts.any { it == "." || it == ".." || it.length > 120 }) {
            throw ConfigException("invalid-config", "That remote backup folder name is not valid.")
        }
        return parts.joinToString("/") to parts
    }

    fun validateUsername(raw: String?): String {
        val text = raw?.trim().orEmpty()
        if (text.isEmpty() || text.length > 256 || CONTROL.containsMatchIn(text) || text.contains(':')) {
            throw ConfigException("invalid-config", "Enter the WebDAV username (without a colon).")
        }
        return text
    }

    fun validateWebDavPassword(raw: String?): String {
        val text = raw ?: ""
        if (text.isEmpty() || text.length > MAX_WEBDAV_PASSWORD_LENGTH || text.any { it == '\u0000' || it == '\r' || it == '\n' || it == '\u007f' }) {
            throw ConfigException("invalid-config", "Enter the dedicated Nextcloud app password.")
        }
        return text
    }

    fun validateBackupPassword(raw: String?): String {
        val text = raw ?: ""
        val characters = text.codePointCount(0, text.length)
        if (characters < MIN_BACKUP_PASSWORD_CHARS || text.isBlank()) {
            throw ConfigException("weak-password", "Use at least $MIN_BACKUP_PASSWORD_CHARS characters for the backup password.")
        }
        if (text.toByteArray(Charsets.UTF_8).size > MAX_BACKUP_PASSWORD_BYTES) {
            throw ConfigException("weak-password", "That backup password is too long. Use 512 bytes or fewer.")
        }
        return text
    }

    fun validateConnection(url: String?, username: String?, password: String?, folder: String?): ValidatedConnection {
        val normalizedUrl = validateUrl(url)
        val normalizedFolder = normalizeFolder(folder)
        return ValidatedConnection(
            url = normalizedUrl,
            host = hostOf(normalizedUrl),
            username = validateUsername(username),
            password = validateWebDavPassword(password),
            folder = normalizedFolder.first,
            folderParts = normalizedFolder.second,
        )
    }

    fun normalizeSchedule(raw: String?): String =
        when (raw?.trim()?.lowercase(Locale.ROOT)) {
            "daily" -> "daily"
            "weekly" -> "weekly"
            else -> "off"
        }

    fun backupFilename(kind: String, now: Instant = Instant.now()): String {
        val safeKind = if (kind == "manual" || kind == "protected") kind else "auto"
        return "openhybrid-$safeKind-${UTC_NAME_FORMAT.format(now)}.ohb"
    }

    fun timestampToken(now: Instant): String = UTC_NAME_FORMAT.format(now)

    fun parseRemoteName(name: String?): ParsedRemoteName? {
        if (name == null || name.isEmpty() || name.length > MAX_NAME_LENGTH || name.contains('/') || name.contains('\\') || name.contains("..")) return null
        val match = REMOTE_NAME.matchEntire(name) ?: return null
        val groups = match.groupValues
        val kind = groups[1]
        val year = groups[2].toIntOrNull() ?: return null
        val month = groups[3].toIntOrNull() ?: return null
        val day = groups[4].toIntOrNull() ?: return null
        val hour = groups[5].toIntOrNull() ?: return null
        val minute = groups[6].toIntOrNull() ?: return null
        val second = groups[7].toIntOrNull() ?: return null
        val suffix = groups[8].toIntOrNull()?.coerceAtLeast(1) ?: 1
        if (year !in 2000..2200) return null
        val localDate = try { LocalDate.of(year, month, day) } catch (_: Exception) { return null }
        try { LocalDateTime.of(year, month, day, hour, minute, second) } catch (_: Exception) { return null }
        val timestamp = localDate.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli() +
            ((hour * 3600L + minute * 60L + second) * 1000L)
        val week = localDate.get(WeekFields.ISO.weekOfWeekBasedYear())
        val weekYear = localDate.get(WeekFields.ISO.weekBasedYear())
        return ParsedRemoteName(
            name = name,
            kind = kind,
            timestamp = timestamp,
            dateKey = String.format(Locale.US, "%04d-%02d-%02d", year, month, day),
            weekKey = String.format(Locale.US, "%04d-W%02d", weekYear, week),
            monthKey = String.format(Locale.US, "%04d-%02d", year, month),
            suffix = suffix,
        )
    }

    /**
     * Positively identified automatic backups to delete outside the latest N
     * daily, weekly and monthly periods. Manual/protected and unrelated names
     * are never selected. The newest managed backup is always kept.
     */
    fun retentionToDelete(names: Collection<String>, settings: RetentionSettings = RetentionSettings()): List<String> {
        val identified = names.mapNotNull { parseRemoteName(it) }
            .filter { it.managed }
            .sortedWith(compareByDescending<ParsedRemoteName> { it.timestamp }
                .thenByDescending { it.suffix }
                .thenBy { it.name })
        if (identified.isEmpty()) return emptyList()
        val keep = mutableSetOf<String>()
        fun keepNewestFor(selector: (ParsedRemoteName) -> String, limit: Int) {
            val seen = mutableSetOf<String>()
            for (entry in identified) {
                if (seen.size >= limit.coerceAtLeast(1)) break
                val key = selector(entry)
                if (!seen.add(key)) continue
                keep.add(entry.name)
            }
        }
        keepNewestFor({ it.dateKey }, settings.daily)
        keepNewestFor({ it.weekKey }, settings.weekly)
        keepNewestFor({ it.monthKey }, settings.monthly)
        keep.add(identified.first().name)
        return identified.filter { it.name !in keep }.map { it.name }
    }

    fun parsePendingMeta(raw: String?): PendingMeta? {
        if (raw == null || raw.isEmpty() || raw.toByteArray(Charsets.UTF_8).size > MAX_META_BYTES) return null
        val json = try { JSONObject(raw) } catch (_: Exception) { return null }
        val filename = json.optString("filename", "")
        if (parseRemoteName(filename) == null) return null
        val kind = json.optString("kind", "auto").let { if (it == "manual" || it == "protected") it else "auto" }
        val backupKind = json.optString("backupKind", "comprehensive").let { if (it == "compact") "compact" else "comprehensive" }
        val reason = json.optString("reason", "manual").let { if (REASON.matches(it)) it else "manual" }
        val fingerprint = json.optString("fingerprint", "")
        if (!FINGERPRINT.matches(fingerprint)) return null
        val stats = json.optJSONObject("stats") ?: return null
        val statsJson = sanitizeStats(stats) ?: return null
        val createdAt = json.optString("createdAt", "")
        try { Instant.parse(createdAt) } catch (_: Exception) { return null }
        val appVersion = json.optString("appVersion", "").takeIf { it.length <= 80 && !CONTROL.containsMatchIn(it) } ?: ""
        val routeCount = json.optInt("routeCount", 0).coerceIn(0, 1_000_000_000)
        val streamCount = json.optInt("streamCount", 0).coerceIn(0, 1_000_000_000)
        return PendingMeta(filename, kind, backupKind, reason, fingerprint, statsJson, createdAt, appVersion, routeCount, streamCount)
    }

    private fun sanitizeStats(raw: JSONObject): String? {
        val keys = listOf("workouts", "activities", "routes", "streams", "recordings", "sets")
        val out = JSONObject()
        for (key in keys) {
            if (!raw.has(key)) continue
            val value = raw.optInt(key, -1)
            if (value < 0) return null
            out.put(key, value.coerceAtMost(1_000_000_000))
        }
        if (out.length() == 0) return null
        val range = raw.optJSONObject("dateRange")
        if (range != null) {
            val cleaned = JSONObject()
            val from = range.optString("from", "")
            val to = range.optString("to", "")
            if (Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(from)) cleaned.put("from", from)
            if (Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(to)) cleaned.put("to", to)
            if (cleaned.length() > 0) out.put("dateRange", cleaned)
        }
        return out.toString()
    }

    fun defaultRetention(): RetentionSettings = RetentionSettings()
}
