package app.openhybrid.android

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.URLEncoder
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Base64
import java.util.zip.ZipInputStream

/**
 * Pure contract for the official Garmin Connect Personal API
 * (https://developer.garmin.com/gc-developer-program/personal/personal-api/).
 *
 * Only whitelisted Personal API GET paths are reachable from this app. The
 * JVM-testable logic lives here so endpoint construction, date chunking, JWT
 * expiry parsing and ZIP/FIT extraction are covered without a device.
 */
data class GarminSyncRequest(
    val startDate: String,
    val endDate: String,
    val health: Boolean,
    val activities: Boolean,
    val activityStart: Int,
    val activityLimit: Int,
    val recentDays: Int = 0,
)

data class GarminEndpointRequest(
    val key: String,
    val path: String,
    val query: Map<String, String> = emptyMap(),
    val start: String? = null,
    val end: String? = null,
)

data class GarminEndpointResult(
    val endpoint: String,
    val start: String? = null,
    val end: String? = null,
    val status: Int,
    val body: String? = null,
)

data class GarminBearerToken(
    val accessToken: String,
    val expiresAtMs: Long,
)

object GarminPersonalApiContract {
    const val BASE_URL = "https://personal.connectapi.garmin.com"
    const val TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token"
    const val MAX_CHUNK_DAYS = 90
    const val MAX_FIT_BYTES = 20 * 1024 * 1024
    const val MAX_ZIP_ENTRIES = 24
    const val MAX_RESPONSE_BYTES = 12 * 1024 * 1024
    const val MAX_ACTIVITY_DOWNLOAD_BYTES = 40 * 1024 * 1024
    const val MAX_API_KEY_CHARS = 512
    const val ACTIVITY_PAGE_MAX = 100

    private val DATE_RE = Regex("^\\d{4}-\\d{2}-\\d{2}$")
    private val DATE_FORMAT: DateTimeFormatter = DateTimeFormatter.ISO_LOCAL_DATE

    /** Allow only a synced character set and a positive numeric activity id. */
    fun validateActivityId(raw: String?): String? {
        val value = raw?.trim().orEmpty()
        if (value.isEmpty() || value.length > 24 || !value.all { it.isDigit() }) return null
        if (value.toLongOrNull() == null || value.toLongOrNull()!! <= 0L) return null
        return value
    }

    /** Trim surrounding whitespace; reject blank, whitespace inside, control
     * characters or an absurdly long value. Garmin keys are opaque strings. */
    fun normalizeApiKey(raw: String?): String? {
        val value = raw?.trim().orEmpty()
        if (value.isEmpty() || value.length > MAX_API_KEY_CHARS) return null
        if (value.any { it.isWhitespace() || it.code < 0x20 || it.code == 0x7f }) return null
        return value
    }

    fun isDate(raw: String?): Boolean {
        val value = raw?.trim().orEmpty()
        if (!DATE_RE.matches(value)) return false
        return runCatching { LocalDate.parse(value, DATE_FORMAT) }.isSuccess
    }

    /** Build a URL with deterministic query order and proper form encoding. */
    fun buildGetUrl(baseUrl: String, path: String, query: Map<String, String> = emptyMap()): String {
        val base = baseUrl.trimEnd('/')
        if (!path.startsWith("/")) return base + "/" + path
        if (query.isEmpty()) return base + path
        val encoded = query.entries.sortedBy { it.key }.joinToString("&") { (key, value) ->
            URLEncoder.encode(key, "UTF-8") + "=" + URLEncoder.encode(value, "UTF-8")
        }
        return "$base$path?$encoded"
    }

    fun tokenUrl(baseUrl: String = BASE_URL): String = baseUrl.trimEnd('/') + TOKEN_PATH

    fun activityFilePath(activityId: String): String = "/download-service/files/activity/$activityId"

    /** Expand a sync request into a bounded list of whitelisted requests.
     * Health ranges are chunked into <=90-day windows. No arbitrary path can be
     * supplied by JavaScript: only the four booleans/dates/activity paging
     * fields of GarminSyncRequest influence this list. */
    fun buildSyncEndpoints(request: GarminSyncRequest, baseUrl: String = BASE_URL): List<GarminEndpointRequest> {
        val out = mutableListOf<GarminEndpointRequest>()
        val start = request.startDate
        val end = request.endDate
        if (!isDate(start) || !isDate(end)) return emptyList()
        val startDate = LocalDate.parse(start, DATE_FORMAT)
        val endDate = LocalDate.parse(end, DATE_FORMAT)
        if (startDate.isAfter(endDate)) return emptyList()

        if (request.health) {
            val chunks = chunkRanges(startDate, endDate, MAX_CHUNK_DAYS)
            for ((cStart, cEnd) in chunks) {
                val s = cStart.format(DATE_FORMAT)
                val e = cEnd.format(DATE_FORMAT)
                out += GarminEndpointRequest("dailySummaries", "/usersummary-service/v2/dailysummaries",
                    mapOf("startDate" to s, "endDate" to e), s, e)
                out += GarminEndpointRequest("steps", "/usersummary-service/stats/steps/daily/$s/$e",
                    emptyMap(), s, e)
                out += GarminEndpointRequest("stress", "/usersummary-service/stats/stress/daily/$s/$e",
                    emptyMap(), s, e)
                out += GarminEndpointRequest("sleepSummaries", "/sleep-service/sleep/dailySleepSummariesByDate",
                    mapOf("startDate" to s, "endDate" to e), s, e)
                out += GarminEndpointRequest("hrvSummaries", "/hrv-service/hrv/daily/$s/$e",
                    emptyMap(), s, e)
                out += GarminEndpointRequest("bodyBattery", "/wellness-service/wellness/bodyBattery/reports/daily",
                    mapOf("startDate" to s, "endDate" to e), s, e)
                out += GarminEndpointRequest("vo2max", "/metrics-service/metrics/maxmet/daily/$s/$e",
                    emptyMap(), s, e)
                out += GarminEndpointRequest("weight", "/weight-service/weight/range/$s/$e",
                    mapOf("includeAll" to "true"), s, e)
            }
            // Per-day endpoints are expensive; restrict them to the most recent
            // small window the owner requested. Never fetch 365 daily requests.
            val recent = request.recentDays.coerceIn(0, 14)
            if (recent > 0) {
                val first = maxOf(startDate, endDate.minusDays((recent - 1).toLong()))
                var day = first
                while (!day.isAfter(endDate)) {
                    val d = day.format(DATE_FORMAT)
                    out += GarminEndpointRequest("dailyHeartRate", "/wellness-service/wellness/dailyHeartRate",
                        mapOf("date" to d), d, d)
                    out += GarminEndpointRequest("spo2", "/wellness-service/wellness/daily/spo2acclimation/$d",
                        emptyMap(), d, d)
                    day = day.plusDays(1)
                }
            }
        }

        if (request.activities) {
            val limit = request.activityLimit.coerceIn(1, ACTIVITY_PAGE_MAX)
            val offset = request.activityStart.coerceAtLeast(0)
            out += GarminEndpointRequest(
                "activities",
                "/activitylist-service/activities/search/activities",
                mapOf(
                    "start" to offset.toString(),
                    "limit" to limit.toString(),
                    "startDate" to start,
                    "endDate" to end,
                ),
                start,
                end,
            )
        }
        return out
    }

    fun chunkRanges(start: LocalDate, end: LocalDate, maxDays: Int): List<Pair<LocalDate, LocalDate>> {
        if (maxDays <= 0 || start.isAfter(end)) return emptyList()
        val out = mutableListOf<Pair<LocalDate, LocalDate>>()
        var cursor = start
        while (!cursor.isAfter(end)) {
            val candidate = cursor.plusDays((maxDays - 1).toLong())
            val chunkEnd = if (candidate.isAfter(end)) end else candidate
            out += cursor to chunkEnd
            cursor = chunkEnd.plusDays(1)
        }
        return out
    }

    /** Decode the JWT payload without verifying (same informational use as the
     * official client) to read the `exp` claim in epoch milliseconds. Returns
     * null for a non-JWT or malformed token. */
    fun parseJwtExpiryMs(token: String?): Long? {
        val parts = token?.trim()?.split('.') ?: return null
        if (parts.size < 2 || parts[0].isEmpty() || parts[1].isEmpty()) return null
        return runCatching {
            val payload = String(Base64.getUrlDecoder().decode(parts[1]), Charsets.UTF_8)
            val match = Regex("\"exp\"\\s*:\\s*([0-9]{1,12})").find(payload) ?: return null
            val seconds = match.groupValues[1].toLongOrNull() ?: return null
            val todaySeconds = System.currentTimeMillis() / 1000L
            // Reject obviously absurd expiries while allowing clock skew.
            if (seconds < todaySeconds - 86400L || seconds > todaySeconds + 60L * 60L * 24L * 400L) return null
            seconds * 1000L
        }.getOrNull()
    }

    /** Extract the first `.fit` entry from a Garmin ZIP activity download with
     * bounded entry count, path-free output and uncompressed size caps. Returns
     * the safe file name and bytes, or null when the archive is not a valid
     * Garmin activity ZIP containing a FIT file. */
    fun extractFitFromZip(
        input: InputStream,
        maxFitBytes: Int = MAX_FIT_BYTES,
        maxEntries: Int = MAX_ZIP_ENTRIES,
    ): Pair<String, ByteArray>? {
        var entries = 0
        try {
            ZipInputStream(input.buffered()).use { zip ->
                while (true) {
                    val entry = zip.nextEntry ?: break
                    entries += 1
                    if (entries > maxEntries) return null
                    if (entry.isDirectory) continue
                    val rawName = entry.name.orEmpty().replace('\\', '/')
                    // Ignore traversal/absolute names: only a basename is kept.
                    val safeName = rawName.substringAfterLast('/').takeIf { it.isNotBlank() } ?: continue
                    if (!safeName.lowercase().endsWith(".fit")) continue
                    val out = ByteArrayOutputStream()
                    val buffer = ByteArray(16 * 1024)
                    var total = 0
                    while (true) {
                        val read = zip.read(buffer)
                        if (read <= 0) break
                        total += read
                        if (total > maxFitBytes) return null
                        out.write(buffer, 0, read)
                    }
                    val bytes = out.toByteArray()
                    if (bytes.isEmpty()) return null
                    return safeName.take(160) to bytes
                }
            }
        } catch (_: Exception) {
            return null
        }
        return null
    }

    fun base64(bytes: ByteArray): String = Base64.getEncoder().encodeToString(bytes)

    /** Stable user-safe error code for HTTP/auth failures. */
    fun errorCodeForStatus(status: Int, isTokenRequest: Boolean): String = when {
        status == 401 || status == 403 -> if (isTokenRequest) "key-rejected" else "auth-rejected"
        status == 429 -> "rate-limited"
        status in 500..599 -> "provider-unavailable"
        status == 404 -> "not-found"
        else -> "http-$status"
    }
}
