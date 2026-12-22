package app.openhybrid.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.time.LocalDate
import java.util.Base64
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class GarminPersonalApiContractTest {

    @Test
    fun validatesApiKeyWithoutLoggingOrAlteringIt() {
        assertEquals("abc123", GarminPersonalApiContract.normalizeApiKey("  abc123 \n"))
        assertNull(GarminPersonalApiContract.normalizeApiKey(""))
        assertNull(GarminPersonalApiContract.normalizeApiKey("   "))
        assertNull(GarminPersonalApiContract.normalizeApiKey("has space"))
        assertNull(GarminPersonalApiContract.normalizeApiKey("bad\nnewline"))
        assertNull(GarminPersonalApiContract.normalizeApiKey("x".repeat(513)))
        assertNotNull(GarminPersonalApiContract.normalizeApiKey("x".repeat(512)))
    }

    @Test
    fun validatesActivityIdsStrictlyAsPositiveNumeric() {
        assertEquals("123456", GarminPersonalApiContract.validateActivityId("123456"))
        assertNull(GarminPersonalApiContract.validateActivityId("0"))
        assertNull(GarminPersonalApiContract.validateActivityId("-1"))
        assertNull(GarminPersonalApiContract.validateActivityId("../secret"))
        assertNull(GarminPersonalApiContract.validateActivityId("123abc"))
        assertNull(GarminPersonalApiContract.validateActivityId(""))
        assertNull(GarminPersonalApiContract.validateActivityId("9".repeat(25)))
    }

    @Test
    fun validatesDatesAndChunksAtNinetyDays() {
        assertTrue(GarminPersonalApiContract.isDate("2026-12-20"))
        assertFalse(GarminPersonalApiContract.isDate("2026-02-30"))
        assertFalse(GarminPersonalApiContract.isDate("20/12/2026"))
        val chunks = GarminPersonalApiContract.chunkRanges(
            LocalDate.parse("2026-01-01"), LocalDate.parse("2026-03-31"), 90,
        )
        assertEquals(listOf(
            LocalDate.parse("2026-01-01") to LocalDate.parse("2026-03-31"),
        ), chunks)
        val two = GarminPersonalApiContract.chunkRanges(
            LocalDate.parse("2026-01-01"), LocalDate.parse("2026-04-01"), 90,
        )
        assertEquals(2, two.size)
        assertEquals(LocalDate.parse("2026-04-01"), two[1].second)
        assertEquals(LocalDate.parse("2026-04-01"), two[1].first)
    }

    @Test
    fun buildsOnlyWhitelistedEndpointsForRequest() {
        val request = GarminSyncRequest(
            startDate = "2026-01-01", endDate = "2026-03-31",
            health = true, activities = true, activityStart = 20, activityLimit = 500, recentDays = 2,
        )
        val endpoints = GarminPersonalApiContract.buildSyncEndpoints(request)
        val keys = endpoints.map { it.key }.toSet()
        assertTrue(keys.containsAll(setOf(
            "dailySummaries", "steps", "stress", "sleepSummaries", "hrvSummaries",
            "bodyBattery", "vo2max", "weight", "activities", "dailyHeartRate", "spo2",
        )))
        assertEquals(8 + 4 + 1, endpoints.size)
        val activities = endpoints.single { it.key == "activities" }
        assertEquals("/activitylist-service/activities/search/activities", activities.path)
        assertEquals("100", activities.query["limit"]) // capped
        assertEquals("20", activities.query["start"])
        // No arbitrary path can enter through the request object.
        assertTrue(endpoints.all { it.path.startsWith("/") && !it.path.contains("..") })
        // Per-day endpoints are bounded to the requested recent window.
        assertEquals(2, endpoints.count { it.key == "dailyHeartRate" })
        assertEquals(2, endpoints.count { it.key == "spo2" })
    }

    @Test
    fun healthOnlyRequestOmitsActivitiesAndInvalidRangeReturnsEmpty() {
        val request = GarminSyncRequest("2026-12-20", "2026-12-20", true, false, 0, 50)
        val endpoints = GarminPersonalApiContract.buildSyncEndpoints(request)
        assertFalse(endpoints.any { it.key == "activities" })
        assertEquals(8, endpoints.size)
        val inverted = GarminPersonalApiContract.buildSyncEndpoints(
            GarminSyncRequest("2026-12-21", "2026-12-20", true, true, 0, 50),
        )
        assertTrue(inverted.isEmpty())
        val malformed = GarminPersonalApiContract.buildSyncEndpoints(
            GarminSyncRequest("not-a-date", "2026-12-20", true, true, 245, 50),
        )
        assertTrue(malformed.isEmpty())
    }

    @Test
    fun encodesQueryParametersAndBuildsUrls() {
        val url = GarminPersonalApiContract.buildGetUrl(
            "https://personal.connectapi.garmin.com/", "/sleep-service/sleep/dailySleep", mapOf("date" to "2026-08-24"),
        )
        assertEquals("https://personal.connectapi.garmin.com/sleep-service/sleep/dailySleep?date=2026-08-24", url)
        val encoded = GarminPersonalApiContract.buildGetUrl("https://example.test", "/x", mapOf("a" to "one two", "b" to "1&2"))
        assertEquals("https://example.test/x?a=one+two&b=1%262", encoded)
        assertEquals(
            "https://personal.connectapi.garmin.com/personalapitoken-service/personal-api/personal-api-key/token",
            GarminPersonalApiContract.tokenUrl(),
        )
        assertEquals("/download-service/files/activity/99", GarminPersonalApiContract.activityFilePath("99"))
    }

    @Test
    fun parsesJwtExpiryWithoutTrustingMalformedTokens() {
        val exp = (System.currentTimeMillis() / 1000L) + 3600L
        val payload = Base64.getUrlEncoder().withoutPadding()
            .encodeToString("{\"sub\":\"x\",\"exp\":$exp}".toByteArray())
        val token = "eyJhbGciOiJub25lIn0.$payload.signature"
        assertEquals(exp * 1000L, GarminPersonalApiContract.parseJwtExpiryMs(token))
        assertNull(GarminPersonalApiContract.parseJwtExpiryMs("not-a-jwt"))
        assertNull(GarminPersonalApiContract.parseJwtExpiryMs("a.!!!!.c"))
        val expiredPayload = Base64.getUrlEncoder().withoutPadding()
            .encodeToString("{\"exp\":${exp - 7200L - 3L * 86400L}}".toByteArray())
        assertNull(GarminPersonalApiContract.parseJwtExpiryMs("a.$expiredPayload.c"))
    }

    private fun zip(vararg entries: Pair<String, ByteArray>): ByteArray {
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { zip ->
            for ((name, bytes) in entries) {
                zip.putNextEntry(ZipEntry(name))
                zip.write(bytes)
                zip.closeEntry()
            }
        }
        return out.toByteArray()
    }

    @Test
    fun extractsFirstFitFromZipAndRejectsUnsafeOrOversizedArchives() {
        val fit = byteArrayOf(0x0E, 0x10, 0x00, 0x00, 0x2E, 0x46, 0x49, 0x54)
        val valid = zip("activity/123.FIT" to fit, "notes.txt" to "ignored".toByteArray())
        val extracted = GarminPersonalApiContract.extractFitFromZip(ByteArrayInputStream(valid))
        assertNotNull(extracted)
        assertEquals("123.FIT", extracted!!.first)
        assertTrue(fit.contentEquals(extracted.second))

        // No FIT entry → null, not a crash or raw archive.
        assertNull(GarminPersonalApiContract.extractFitFromZip(ByteArrayInputStream(zip("readme.txt" to byteArrayOf(1)))))
        // Oversized uncompressed FIT is refused.
        val large = ByteArray(4096) { 1 }
        assertNull(GarminPersonalApiContract.extractFitFromZip(ByteArrayInputStream(zip("a.fit" to large)), maxFitBytes = 1024))
        // Too many entries are refused before reading further.
        val many = zip(*Array(10) { (100 + it).toString() to "x".toByteArray() }, "late.fit" to fit)
        assertNull(GarminPersonalApiContract.extractFitFromZip(ByteArrayInputStream(many), maxEntries = 4))
        // Corrupt bytes return null instead of throwing.
        assertNull(GarminPersonalApiContract.extractFitFromZip(ByteArrayInputStream(byteArrayOf(1, 2, 3, 4))))
    }

    @Test
    fun mapsHttpErrorsToStableCodes() {
        assertEquals("key-rejected", GarminPersonalApiContract.errorCodeForStatus(401, true))
        assertEquals("auth-rejected", GarminPersonalApiContract.errorCodeForStatus(403, false))
        assertEquals("rate-limited", GarminPersonalApiContract.errorCodeForStatus(429, false))
        assertEquals("provider-unavailable", GarminPersonalApiContract.errorCodeForStatus(503, false))
        assertEquals("not-found", GarminPersonalApiContract.errorCodeForStatus(404, false))
        assertEquals("http-418", GarminPersonalApiContract.errorCodeForStatus(418, false))
    }
}
