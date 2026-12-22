package app.openhybrid.android

import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.InputStream
import java.net.ProtocolException
import java.net.SocketTimeoutException
import java.net.URI
import java.net.URL
import java.net.UnknownHostException
import java.util.Base64
import javax.net.ssl.HttpsURLConnection

class WebDavException(
    val code: String,
    message: String,
    val status: Int? = null,
    val retryable: Boolean = false,
) : Exception(message)

data class WebDavEntry(
    val name: String,
    val isCollection: Boolean,
    val size: Long?,
    val lastModified: String?,
)

data class WebDavTestInfo(
    val folderExists: Boolean,
    val quotaAvailableBytes: Long?,
    val quotaUsedBytes: Long?,
)

data class WebDavConfig(
    val url: String,
    val host: String,
    val username: String,
    val password: String,
    val folder: String,
    val folderParts: List<String>,
)

interface WebDavTransport {
    fun ensureFolder()
    fun testConnection(): WebDavTestInfo
    fun listBackups(): List<WebDavEntry>
    fun put(name: String, file: File)
    fun remoteSize(name: String): Long?
    fun move(from: String, to: String)
    fun delete(name: String)
    fun download(name: String, dest: File): Long
}

/** Pure XML multistatus parser and error copy helpers (JVM-testable). */
object WebDavXml {
    const val MAX_LISTING_BYTES = 2 * 1024 * 1024
    const val MAX_ENTRIES = 5000

    private val RESPONSE = Regex(
        "<(?:[A-Za-z0-9_-]+:)?response\\b[^>]*>([\\s\\S]*?)</(?:[A-Za-z0-9_-]+:)?response>",
        RegexOption.IGNORE_CASE,
    )
    private val COLLECTION_TAG = Regex("<(?:[A-Za-z0-9_-]+:)?collection\\b", RegexOption.IGNORE_CASE)
    private val ENTITY = Regex("&(#x[0-9a-fA-F]+|#\\d+|amp|lt|gt|quot|apos);")

    fun parseMultiStatus(xml: String, maxBytes: Int = MAX_LISTING_BYTES, maxEntries: Int = MAX_ENTRIES): List<WebDavEntry> {
        if (xml.length > maxBytes) throw WebDavException("response-too-large", "The WebDAV folder listing is too large to read safely.")
        val out = ArrayList<WebDavEntry>()
        for (match in RESPONSE.findAll(xml)) {
            if (out.size >= maxEntries) {
                throw WebDavException("too-many-entries", "The WebDAV folder contains more entries than openHybrid can list safely.")
            }
            val block = match.groupValues[1]
            val href = tagContent(block, "href") ?: continue
            val displayName = tagContent(block, "displayname").orEmpty()
            val name = displayName.ifBlank { hrefName(href) }
            val sizeText = tagContent(block, "getcontentlength").orEmpty()
            val size = if (Regex("^\\d+$").matches(sizeText)) sizeText.toLongOrNull() else null
            val lastModified = tagContent(block, "getlastmodified")?.takeIf { it.isNotBlank() }
            val resType = Regex(
                "<(?:[A-Za-z0-9_-]+:)?resourcetype\\b[^>]*>([\\s\\S]*?)</(?:[A-Za-z0-9_-]+:)?resourcetype>",
                RegexOption.IGNORE_CASE,
            ).find(block)?.groupValues?.get(1).orEmpty()
            val isCollection = COLLECTION_TAG.containsMatchIn(resType) ||
                Regex("<(?:[A-Za-z0-9_-]+:)?collection\\b[^>]*/>", RegexOption.IGNORE_CASE).containsMatchIn(resType)
            out.add(WebDavEntry(name, isCollection, size, lastModified))
        }
        return out
    }

    fun quotaFromXml(xml: String): Pair<Long?, Long?> {
        val available = tagContent(xml, "quota-available-bytes")?.toLongOrNull()
        val used = tagContent(xml, "quota-used-bytes")?.toLongOrNull()
        return available to used
    }

    private fun tagContent(block: String, tag: String): String? {
        val re = Regex(
            "<(?:[A-Za-z0-9_-]+:)?$tag\\b[^>]*>([\\s\\S]*?)</(?:[A-Za-z0-9_-]+:)?$tag>",
            RegexOption.IGNORE_CASE,
        )
        val match = re.find(block) ?: return null
        return decodeEntities(match.groupValues[1]).trim()
    }

    private fun decodeEntities(value: String): String = ENTITY.replace(value) { match ->
        when (val entity = match.groupValues[1]) {
            "amp" -> "&"
            "lt" -> "<"
            "gt" -> ">"
            "quot" -> "\""
            "apos" -> "'"
            else -> {
                val code = when {
                    entity.startsWith("#x", ignoreCase = true) -> entity.substring(2).toIntOrNull(16)
                    entity.startsWith("#") -> entity.substring(1).toIntOrNull(10)
                    else -> null
                }
                if (code != null && code > 0 && code <= 0x10ffff) String(Character.toChars(code)) else match.value
            }
        }
    }

    private fun decodePercent(segment: String): String {
        val out = StringBuilder()
        var i = 0
        while (i < segment.length) {
            val c = segment[i]
            if (c == '%' && i + 2 < segment.length) {
                val hex = segment.substring(i + 1, i + 3)
                val code = hex.toIntOrNull(16)
                if (code != null) {
                    val bytes = mutableListOf<Byte>()
                    bytes.add(code.toByte())
                    var j = i + 3
                    while (j + 2 < segment.length && segment[j] == '%') {
                        val next = segment.substring(j + 1, j + 3).toIntOrNull(16) ?: break
                        bytes.add(next.toByte())
                        j += 3
                    }
                    out.append(String(bytes.toByteArray(), Charsets.UTF_8))
                    i = j
                    continue
                }
            }
            out.append(c)
            i += 1
        }
        return out.toString()
    }

    private fun hrefName(href: String): String {
        var path = href.trim()
        if (path.startsWith("http://", ignoreCase = true) || path.startsWith("https://", ignoreCase = true)) {
            path = try { URI(path).path.orEmpty() } catch (_: Exception) { path }
        }
        val trimmed = path.trimEnd('/')
        val segment = trimmed.substringAfterLast('/')
        return decodePercent(segment)
    }
}

object WebDavErrors {
    fun forStatus(status: Int, context: String = "request"): WebDavException = when (status) {
        401, 403 -> WebDavException(
            "auth-failed",
            "Nextcloud rejected the username or app password. Check the dedicated app password, or create a new one.",
            status, false,
        )
        404 -> WebDavException("not-found", "The WebDAV folder or backup was not found.", status, false)
        405 -> WebDavException("not-allowed", "The WebDAV server does not support this operation.", status, false)
        409 -> WebDavException("conflict", "A parent WebDAV folder does not exist.", status, false)
        412 -> WebDavException("conflict", "That WebDAV resource already exists or changed on the server.", status, false)
        423 -> WebDavException("locked", "The WebDAV resource is locked by another client.", status, true)
        429 -> WebDavException("rate-limited", "The WebDAV server asked clients to wait. openHybrid will retry later.", status, true)
        507 -> WebDavException("storage-full", "The Nextcloud server is out of storage space. Free space or choose another backup folder.", status, false)
        else -> if (status >= 500) {
            WebDavException("server-error", "The WebDAV server reported an error ($status). It will be retried later.", status, true)
        } else {
            WebDavException("request-failed", "The WebDAV $context failed ($status).", status, status >= 500)
        }
    }

    fun unreachable(): WebDavException = WebDavException(
        "unreachable",
        "The WebDAV server could not be reached. Check that your VPN or Tailscale connection is active, then try again.",
        null, true,
    )

    fun timeout(): WebDavException = WebDavException(
        "timeout",
        "The WebDAV server timed out. Check that your VPN or Tailscale connection is active and the server is reachable.",
        null, true,
    )

    fun network(error: Throwable): WebDavException = when (error) {
        is WebDavException -> error
        is SocketTimeoutException -> timeout()
        is UnknownHostException -> unreachable()
        else -> unreachable()
    }
}

/**
 * Native HTTPS WebDAV client (Nextcloud compatible). Credentials are added
 * only to requests to the configured origin; redirects are never followed and
 * TLS hostname/certificate validation uses the platform defaults unchanged.
 */
class WebDavClient(
    private val config: WebDavConfig,
    private val connectTimeoutMs: Int = 20_000,
    private val readTimeoutMs: Int = 120_000,
) : WebDavTransport {
    private val baseUri = URI(config.url)
    private val origin = "${baseUri.scheme.lowercase()}://${baseUri.rawAuthority}"
    private val basePath = baseUri.rawPath.let { if (it.endsWith("/")) it else "$it/" }
    private val auth = "Basic " + Base64.getEncoder().encodeToString("${config.username}:${config.password}".toByteArray(Charsets.UTF_8))

    fun encodeSegment(value: String): String {
        val bytes = value.toByteArray(Charsets.UTF_8)
        val out = StringBuilder()
        for (byte in bytes) {
            val valueInt = byte.toInt() and 0xff
            val ch = valueInt.toChar()
            if ((ch in 'A'..'Z') || (ch in 'a'..'z') || (ch in '0'..'9') || ch == '-' || ch == '.' || ch == '_' || ch == '~') {
                out.append(ch)
            } else {
                out.append('%').append(String.format("%02X", valueInt))
            }
        }
        return out.toString()
    }

    private fun safeItemName(name: String): String {
        if (name.isEmpty() || name.length > 200 || name.contains('/') || name.contains('\\') || name.contains("..") || Regex("[\\u0000-\\u001f\\u007f]").containsMatchIn(name)) {
            throw WebDavException("invalid-name", "That remote backup name is not valid.")
        }
        return name
    }

    private fun urlFor(name: String? = null, folderParts: List<String> = config.folderParts): URL {
        val sb = StringBuilder(origin)
        sb.append(basePath)
        for (part in folderParts) sb.append(encodeSegment(part)).append('/')
        if (name != null) sb.append(encodeSegment(safeItemName(name)))
        return URL(sb.toString())
    }

    private fun open(method: String, url: URL, headers: Map<String, String> = emptyMap(), timeoutMs: Int = readTimeoutMs): HttpsURLConnection {
        if (url.protocol != "https") throw WebDavException("insecure-url", "Use an HTTPS WebDAV address. Unencrypted HTTP is not allowed.")
        if (url.host != baseUri.host || url.port != baseUri.port) {
            throw WebDavException("unsafe-origin", "Refusing to send WebDAV credentials to a different server.")
        }
        val connection = try {
            url.openConnection() as HttpsURLConnection
        } catch (error: Throwable) {
            throw WebDavException("unreachable", "The WebDAV server could not be reached.")
        }
        connection.instanceFollowRedirects = false
        connection.useCaches = false
        connection.connectTimeout = connectTimeoutMs
        connection.readTimeout = timeoutMs
        connection.setRequestProperty("Authorization", auth)
        for ((key, value) in headers) connection.setRequestProperty(key, value)
        try {
            connection.requestMethod = method
        } catch (_: ProtocolException) {
            throw WebDavException("unsupported-method", "This Android networking stack does not support the WebDAV $method request.", null, false)
        }
        return connection
    }

    private fun readBounded(input: InputStream?, maxBytes: Int): String {
        if (input == null) return ""
        input.use { stream ->
            val out = ByteArrayOutputStream()
            val buffer = ByteArray(16 * 1024)
            var total = 0
            while (true) {
                val read = stream.read(buffer)
                if (read < 0) break
                total += read
                if (total > maxBytes) throw WebDavException("response-too-large", "The WebDAV server response was too large to read safely.")
                out.write(buffer, 0, read)
            }
            return out.toByteArray().toString(Charsets.UTF_8)
        }
    }

    private fun propfind(url: URL, depth: Int): Pair<List<WebDavEntry>, String> {
        val connection = open("PROPFIND", url, mapOf("Depth" to depth.toString()))
        try {
            val status = connection.responseCode
            if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                throw WebDavException(
                    "redirected",
                    "The WebDAV server redirected the request. Update the server address to its final HTTPS URL; redirects are not followed to protect your app password.",
                    status, false,
                )
            }
            if (status != 207 && status != 200) throw WebDavErrors.forStatus(status, "listing")
            val xml = readBounded(connection.inputStream, WebDavXml.MAX_LISTING_BYTES)
            return WebDavXml.parseMultiStatus(xml) to xml
        } catch (error: Throwable) {
            if (error is WebDavException) throw error
            throw WebDavErrors.network(error)
        } finally {
            connection.disconnect()
        }
    }

    override fun ensureFolder() {
        if (config.folderParts.isEmpty()) return
        val seen = ArrayList<String>()
        for (part in config.folderParts) {
            seen.add(part)
            val url = urlFor(folderParts = seen)
            val connection = open("MKCOL", url)
            try {
                val status = connection.responseCode
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    throw WebDavException("redirected", "The WebDAV server redirected the request. Update the server address to its final HTTPS URL.", status, false)
                }
                if (status == 201 || status == 405 || status == 200 || status == 204) continue
                throw WebDavErrors.forStatus(status, "folder creation")
            } catch (error: Throwable) {
                if (error is WebDavException) throw error
                throw WebDavErrors.network(error)
            } finally {
                connection.disconnect()
            }
        }
    }

    override fun testConnection(): WebDavTestInfo {
        val (baseEntries, baseXml) = propfind(URL(config.url), 0)
        @Suppress("UNUSED_VARIABLE") val ignored = baseEntries
        val quota = WebDavXml.quotaFromXml(baseXml)
        val folderUrl = urlFor()
        var folderExists = false
        val connection = open("PROPFIND", folderUrl, mapOf("Depth" to "0"))
        try {
            val status = connection.responseCode
            if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                throw WebDavException("redirected", "The WebDAV server redirected the request. Update the server address to its final HTTPS URL.", status, false)
            }
            if (status == 207 || status == 200) {
                folderExists = true
                readBounded(connection.inputStream, WebDavXml.MAX_LISTING_BYTES)
            } else if (status != 404) {
                throw WebDavErrors.forStatus(status, "folder check")
            }
        } catch (error: Throwable) {
            if (error is WebDavException) throw error
            throw WebDavErrors.network(error)
        } finally {
            connection.disconnect()
        }
        return WebDavTestInfo(folderExists, quota.first, quota.second)
    }

    override fun listBackups(): List<WebDavEntry> {
        val (entries, _) = try {
            propfind(urlFor(), 1)
        } catch (error: WebDavException) {
            if (error.code == "not-found") return emptyList()
            throw error
        }
        val seen = HashSet<String>()
        val result = ArrayList<WebDavEntry>()
        for (entry in entries) {
            if (entry.isCollection) continue
            val parsed = RemoteBackupSafe.parseRemoteName(entry.name) ?: continue
            if (!seen.add(parsed.name)) continue
            result.add(entry.copy(name = parsed.name))
        }
        return result
    }

    override fun put(name: String, file: File) {
        if (!file.exists() || !file.isFile || file.length() <= 0L) {
            throw WebDavException("invalid-upload", "There is no backup file to upload.")
        }
        if (file.length() > RemoteBackupSafe.MAX_PENDING_ARCHIVE_BYTES) {
            throw WebDavException("file-too-large", "That backup is larger than the supported WebDAV upload limit.")
        }
        val url = urlFor(name)
        val connection = open("PUT", url, mapOf("Content-Type" to "application/vnd.openhybrid.backup"), timeoutMs = 180_000)
        try {
            connection.doOutput = true
            connection.setFixedLengthStreamingMode(file.length())
            try {
                FileInputStream(file).use { input ->
                    connection.outputStream.use { output ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read < 0) break
                            output.write(buffer, 0, read)
                        }
                        output.flush()
                    }
                }
            } catch (error: Throwable) {
                throw WebDavErrors.network(error)
            }
            val status = connection.responseCode
            if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                throw WebDavException("redirected", "The WebDAV server redirected the upload. Update the server address to its final HTTPS URL.", status, false)
            }
            if (status != 200 && status != 201 && status != 204) throw WebDavErrors.forStatus(status, "upload")
        } catch (error: Throwable) {
            if (error is WebDavException) throw error
            throw WebDavErrors.network(error)
        } finally {
            connection.disconnect()
        }
    }

    override fun remoteSize(name: String): Long? {
        val url = urlFor(name)
        val connection = open("HEAD", url)
        try {
            val status = connection.responseCode
            if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                throw WebDavException("redirected", "The WebDAV server redirected the request. Update the server address to its final HTTPS URL.", status, false)
            }
            if (status == 404) return null
            if (status == 200 || status == 204) {
                val header = connection.getHeaderField("Content-Length")?.trim()?.toLongOrNull()
                if (header != null && header >= 0) return header
            } else if (status != 405 && status != 501) {
                throw WebDavErrors.forStatus(status, "upload verification")
            }
        } catch (error: Throwable) {
            if (error is WebDavException) throw error
            throw WebDavErrors.network(error)
        } finally {
            connection.disconnect()
        }
        // HEAD unavailable or omitted length: fall back to PROPFIND Depth 0.
        return try {
            val (entries, _) = propfind(url, 0)
            val size = entries.firstOrNull()?.size
            size ?: throw WebDavException("verification-unavailable", "The WebDAV server did not report the uploaded file size, so the backup could not be verified.")
        } catch (error: WebDavException) {
            if (error.code == "not-found") null else throw error
        }
    }

    override fun move(from: String, to: String) {
        val url = urlFor(from)
        val destination = urlFor(to).toString()
        val connection = open("MOVE", url, mapOf("Destination" to destination, "Overwrite" to "F"), timeoutMs = 180_000)
        try {
            val status = connection.responseCode
            if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                throw WebDavException("redirected", "The WebDAV server redirected the request. Update the server address to its final HTTPS URL.", status, false)
            }
            if (status != 200 && status != 201 && status != 204) throw WebDavErrors.forStatus(status, "upload commit")
        } catch (error: Throwable) {
            if (error is WebDavException) throw error
            throw WebDavErrors.network(error)
        } finally {
            connection.disconnect()
        }
    }

    override fun delete(name: String) {
        val url = urlFor(name)
        val connection = open("DELETE", url, timeoutMs = 30_000)
        try {
            val status = connection.responseCode
            if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                throw WebDavException("redirected", "The WebDAV server redirected the request. Update the server address to its final HTTPS URL.", status, false)
            }
            if (status == 404) throw WebDavException("not-found", "The WebDAV resource was not found.", status, false)
            if (status != 200 && status != 202 && status != 204) throw WebDavErrors.forStatus(status, "delete")
        } catch (error: Throwable) {
            if (error is WebDavException) throw error
            throw WebDavErrors.network(error)
        } finally {
            connection.disconnect()
        }
    }

    override fun download(name: String, dest: File): Long {
        val parsed = RemoteBackupSafe.parseRemoteName(name)
            ?: throw WebDavException("invalid-name", "That remote file is not an OpenHybrid backup.")
        val url = urlFor(parsed.name)
        val connection = open("GET", url, timeoutMs = 180_000)
        val temp = File(dest.parentFile, "${dest.name}.tmp")
        try {
            val status = connection.responseCode
            if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                throw WebDavException("redirected", "The WebDAV server redirected the download. Update the server address to its final HTTPS URL.", status, false)
            }
            if (status != 200) throw WebDavErrors.forStatus(status, "download")
            val expected = connection.getHeaderField("Content-Length")?.trim()?.toLongOrNull()
            if (expected != null && expected > RemoteBackupSafe.MAX_PENDING_ARCHIVE_BYTES) {
                throw WebDavException("file-too-large", "That remote backup is larger than the supported limit.")
            }
            dest.parentFile?.mkdirs()
            var total = 0L
            try {
                connection.inputStream.use { input ->
                    FileOutputStream(temp).use { output ->
                        val buffer = ByteArray(64 * 1024)
                        while (true) {
                            val read = input.read(buffer)
                            if (read < 0) break
                            total += read
                            if (total > RemoteBackupSafe.MAX_PENDING_ARCHIVE_BYTES) {
                                throw WebDavException("file-too-large", "That remote backup is larger than the supported limit.")
                            }
                            output.write(buffer, 0, read)
                        }
                        output.flush()
                    }
                }
            } catch (error: Throwable) {
                temp.delete()
                if (error is WebDavException) throw error
                throw WebDavErrors.network(error)
            }
            if (total <= 0L) throw WebDavException("truncated", "The remote backup download was empty.", null, true)
            if (expected != null && total != expected) {
                throw WebDavException("truncated", "The remote backup download was incomplete.", null, true)
            }
            if (dest.exists()) dest.delete()
            if (!temp.renameTo(dest)) {
                temp.delete()
                throw WebDavException("download-failed", "The downloaded backup could not be saved.", null, true)
            }
            return total
        } finally {
            if (temp.exists()) temp.delete()
            connection.disconnect()
        }
    }
}
