package app.openhybrid.android

import java.net.URI

/**
 * External-link policy for links tapped inside the privileged WebView.
 *
 * Only ordinary web pages (http/https) and email composition links (mailto)
 * may leave the app; custom apps, intent:, javascript:, file: and data: URLs
 * are dropped. The policy is pure JVM so it is unit-testable alongside the
 * trusted-origin boundary.
 */
object ExternalLinkPolicy {
    private val ALLOWED = setOf("http", "https", "mailto")
    private val EMAIL = Regex("^[a-z0-9._%+-]+@[a-z0-9.-]+\\.[a-z]{2,}$", RegexOption.IGNORE_CASE)

    /** Return a safe external scheme, or null when the link must be ignored. */
    fun allowedScheme(rawUrl: String?): String? {
        val scheme = TrustedOrigin.schemeOf(rawUrl) ?: return null
        return if (scheme in ALLOWED) scheme else null
    }

    /** Extract a plain email address from a mailto: URI; rejects query tricks and non-emails. */
    fun mailtoAddress(rawUrl: String?): String? {
        if (allowedScheme(rawUrl) != "mailto") return null
        val uri = runCatching { URI(rawUrl) }.getOrNull() ?: return null
        if (!uri.scheme.equals("mailto", ignoreCase = true)) return null
        val address = uri.schemeSpecificPart
            ?.substringBefore('?')
            ?.trim()
            ?.lowercase()
            ?: return null
        return address.takeIf { EMAIL.matches(it) }
    }
}
