package app.openhybrid.android

/** Pure validation/escaping at the privileged text-export bridge boundary. */
object ExportSafe {
    const val MAX_CONTENT_BYTES = 100 * 1024 * 1024
    private val FILENAME = Regex("^[A-Za-z0-9][A-Za-z0-9._ -]{0,127}$")
    private val MIME_TYPES = setOf(
        "application/json", "text/csv", "text/plain", "application/zip",
        "application/vnd.openhybrid.backup",
    )
    const val MAX_CHUNK_BASE64_CHARS = 2 * 1024 * 1024

    const val MAX_PNG_BYTES = 10 * 1024 * 1024
    private val WORKOUT_PNG = Regex("^openhybrid-workout(?:-[1-9][0-9]{0,5})?\\.png$")
    private val PNG_SIGNATURE = byteArrayOf(137.toByte(), 80, 78, 71, 13, 10, 26, 10)

    fun isWorkoutPng(filename: String, bytes: ByteArray): Boolean =
        WORKOUT_PNG.matches(filename) && validPng(bytes) &&
            pngDimension(bytes, 16) == 1080 && pngDimension(bytes, 20) in setOf(1080, 1350, 1920)

    private fun pngDimension(bytes: ByteArray, offset: Int): Int =
        java.nio.ByteBuffer.wrap(bytes, offset, 4).int

    private fun validPng(bytes: ByteArray): Boolean =
        bytes.size in 33..MAX_PNG_BYTES &&
            PNG_SIGNATURE.indices.all { bytes[it] == PNG_SIGNATURE[it] } &&
            String(bytes, 12, 4, Charsets.US_ASCII) == "IHDR" &&
            pngDimension(bytes, 16) in 1..4096 && pngDimension(bytes, 20) in 1..4096

    data class Request(
        val filename: String,
        val content: String,
        val mime: String,
        val callbackId: String?,
        /** Non-null for a binary export (the photo archive); content is then "". */
        val bytes: ByteArray? = null,
        /** True when this starts a chunked streaming export (OHB archive). */
        val chunked: Boolean = false,
    )

    fun request(filename: String?, content: String?, mime: String?, callbackId: String?): Request? {
        val safeName = filename?.trim()?.takeIf { FILENAME.matches(it) } ?: return null
        val safeMime = mime?.trim()?.takeIf { it in MIME_TYPES } ?: return null
        val safeContent = content ?: return null
        if (safeContent.toByteArray(Charsets.UTF_8).size > MAX_CONTENT_BYTES) return null
        val safeCallback = callbackId?.let { BridgeSafe.callbackId(it) ?: return null }
        return Request(safeName, safeContent, safeMime, safeCallback)
    }

    /** Start a chunked streaming export (OHB backup archive). */
    fun chunkedRequest(filename: String?, mime: String?, callbackId: String?): Request? {
        val safeName = filename?.trim()?.takeIf { FILENAME.matches(it) } ?: return null
        val safeMime = mime?.trim()?.takeIf { it in MIME_TYPES && it == "application/vnd.openhybrid.backup" } ?: return null
        val safeCallback = callbackId?.let { BridgeSafe.callbackId(it) ?: return null }
        return Request(safeName, "", safeMime, safeCallback, null, chunked = true)
    }

    /** Strict base64 chunk check before it is decoded on the bridge thread. */
    fun validChunkBase64(value: String?): Boolean {
        if (value == null || value.isEmpty() || value.length > MAX_CHUNK_BASE64_CHARS) return false
        return value.all { ch ->
            ch in 'A'..'Z' || ch in 'a'..'z' || ch in '0'..'9' || ch == '+' || ch == '/' || ch == '='
        }
    }

    /**
     * Binary variant (photo archive). Same filename/mime validation; the payload
     * is size-checked as bytes rather than UTF-8 text.
     */
    fun requestBytes(filename: String?, bytes: ByteArray?, mime: String?, callbackId: String?): Request? {
        val safeName = filename?.trim()?.takeIf { FILENAME.matches(it) } ?: return null
        val safeMime = mime?.trim()?.takeIf { it in MIME_TYPES || it == "image/png" } ?: return null
        val safeBytes = bytes ?: return null
        if (safeBytes.isEmpty() || safeBytes.size > MAX_CONTENT_BYTES) return null
        if (safeMime == "image/png" && !validPng(safeBytes)) return null
        val safeCallback = callbackId?.let { BridgeSafe.callbackId(it) ?: return null }
        return Request(safeName, "", safeMime, safeCallback, safeBytes)
    }

    /** Delegates to the one shared escaping API (BridgeSafe) — no local escaping. */
    fun callbackScript(callbackId: String?, payload: String): String? =
        BridgeSafe.callbackScript("__fileExportCB", callbackId, payload)
}
