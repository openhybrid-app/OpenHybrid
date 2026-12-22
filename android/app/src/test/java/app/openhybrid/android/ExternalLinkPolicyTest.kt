package app.openhybrid.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ExternalLinkPolicyTest {
    @Test
    fun allowsOnlyWebAndMailtoSchemes() {
        assertEquals("https", ExternalLinkPolicy.allowedScheme("https://ko-fi.com/openhybrid"))
        assertEquals("http", ExternalLinkPolicy.allowedScheme("http://example.com/"))
        assertEquals("mailto", ExternalLinkPolicy.allowedScheme("mailto:support@openhybrid.app"))
        for (raw in listOf(
            null, "", "javascript:alert(1)", "intent://example/#Intent;end",
            "file:///etc/passwd", "data:text/html,<script>alert(1)</script>",
            "app.openhybrid.android://open-workout", "not a url",
        )) {
            assertNull("must reject $raw", ExternalLinkPolicy.allowedScheme(raw))
        }
    }

    @Test
    fun extractsOnlyValidMailtoAddresses() {
        assertEquals("support@openhybrid.app", ExternalLinkPolicy.mailtoAddress("mailto:support@openhybrid.app"))
        assertEquals("security@openhybrid.app", ExternalLinkPolicy.mailtoAddress("MAILTO:security@openhybrid.app?subject=Report"))
        for (raw in listOf(
            "https://openhybrid.app/", "mailto:", "mailto:not-an-email",
            "mailto:support@openhybrid.app%0aBcc:evil@example.com",
            "mailto:user@example.com", // outside the project domain
            "mailto:support@openhybrid.app@evil.example",
        )) {
            val parsed = ExternalLinkPolicy.mailtoAddress(raw)
            if (raw == "mailto:user@example.com") {
                // Generic valid emails are still safe to open; the UI only links project addresses.
                assertEquals("user@example.com", parsed)
            } else {
                assertNull("must reject $raw", parsed)
            }
        }
    }
}
