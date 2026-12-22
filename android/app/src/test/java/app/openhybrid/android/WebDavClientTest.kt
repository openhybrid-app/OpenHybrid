package app.openhybrid.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class WebDavClientTest {
    @Test
    fun parsesNextcloudMultistatusWithSizeCollectionsEntitiesAndEncodedNames() {
        val xml = """
            <?xml version="1.0"?>
            <d:multistatus xmlns:d="DAV:">
              <d:response>
                <d:href>/remote.php/dav/files/alice/openHybrid/</d:href>
                <d:propstat><d:prop>
                  <d:resourcetype><d:collection/></d:resourcetype>
                  <d:getlastmodified>Sun, 21 Dec 2026 08:42:00 GMT</d:getlastmodified>
                </d:prop></d:propstat>
              </d:response>
              <d:response>
                <d:href>/remote.php/dav/files/alice/openHybrid/openhybrid-auto-2026-12-21T084200Z.ohb</d:href>
                <d:propstat><d:prop>
                  <d:resourcetype/>
                  <d:getcontentlength>2048</d:getcontentlength>
                  <d:getlastmodified>Sun, 21 Dec 2026 08:42:00 GMT</d:getlastmodified>
                </d:prop></d:propstat>
              </d:response>
              <d:response>
                <d:href>/remote.php/dav/files/alice/openHybrid/Note%20%26%20Plan.txt</d:href>
                <d:propstat><d:prop>
                  <d:getcontentlength>3</d:getcontentlength>
                </d:prop></d:propstat>
              </d:response>
            </d:multistatus>
        """.trimIndent()
        val entries = WebDavXml.parseMultiStatus(xml)
        assertEquals(3, entries.size)
        assertTrue(entries[0].isCollection)
        assertEquals("openHybrid", entries[0].name)
        assertFalse(entries[1].isCollection)
        assertEquals(2048L, entries[1].size)
        assertEquals("openhybrid-auto-2026-12-21T084200Z.ohb", entries[1].name)
        assertEquals("Note & Plan.txt", entries[2].name)
    }

    @Test
    fun rejectsOversizedAndExcessiveListings() {
        assertTrue(runCatching { WebDavXml.parseMultiStatus("<x>" + "a".repeat(100), maxBytes = 10) }.exceptionOrNull() is WebDavException)
        val entry = "<d:response><d:href>/a</d:href></d:response>"
        val error = runCatching { WebDavXml.parseMultiStatus("<d:multistatus>$entry$entry$entry</d:multistatus>", maxEntries = 2) }.exceptionOrNull()
        assertTrue(error is WebDavException)
        assertEquals("too-many-entries", (error as WebDavException).code)
    }

    @Test
    fun mapsWebDavStatusesToHonestRetryableErrorsAndEncodesSegments() {
        assertEquals("auth-failed", WebDavErrors.forStatus(401).code)
        assertFalse(WebDavErrors.forStatus(401).retryable)
        assertEquals("storage-full", WebDavErrors.forStatus(507).code)
        assertFalse(WebDavErrors.forStatus(507).retryable)
        assertEquals("rate-limited", WebDavErrors.forStatus(429).code)
        assertTrue(WebDavErrors.forStatus(429).retryable)
        assertEquals("server-error", WebDavErrors.forStatus(503).code)
        assertTrue(WebDavErrors.forStatus(503).retryable)
        val client = WebDavClient(
            WebDavConfig(
                "https://cloud.example.com/remote.php/dav/files/alice/",
                "cloud.example.com",
                "alice",
                "app-password",
                "openHybrid/Backups",
                listOf("openHybrid", "Backups"),
            ),
        )
        assertEquals("Name%20%26%20More", client.encodeSegment("Name & More"))
        assertEquals("caf%C3%A9", client.encodeSegment("café"))
    }
}
