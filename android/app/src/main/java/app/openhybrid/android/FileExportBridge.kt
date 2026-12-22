package app.openhybrid.android

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.webkit.JavascriptInterface
import android.webkit.WebView
import android.widget.Toast
import androidx.core.content.FileProvider
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.io.File
import java.io.OutputStream
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

/**
 * Android Storage Access Framework adapter for JSON/CSV exports.
 * JavaScript receives a result only after the selected Uri was written, or an
 * explicit cancellation/error. At most one picker can be active at a time.
 */
class FileExportBridge(
    private val context: Context,
    private val webView: WebView,
    private val launchCreateDocument: (filename: String, mime: String) -> Unit,
) {
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val sharePreparing = AtomicBoolean(false)
    private val pending = AtomicReference<ExportSafe.Request?>()
    private val chunkMutex = Mutex()
    private val activeChunked = ConcurrentHashMap<String, ChunkedExport>()

    private data class ChunkedExport(
        val filename: String,
        val uri: Uri,
        val stream: OutputStream,
    )

    @JavascriptInterface
    fun saveTextFile(filename: String, content: String, mime: String, callbackId: String) {
        val safeCallback = BridgeSafe.callbackId(callbackId) ?: return
        val request = ExportSafe.request(filename, content, mime, safeCallback)
        if (request == null) {
            resolve(safeCallback, "error", null, "Invalid export request.")
            return
        }
        enqueue(request)
    }

    /**
     * Binary export (the photo archive). The photo bytes are the ONLY dataset with
     * no other copy on Android, so this must write a real file or fail honestly.
     */
    @JavascriptInterface
    fun saveBinaryFile(filename: String, base64: String, mime: String, callbackId: String) {
        val safeCallback = BridgeSafe.callbackId(callbackId) ?: return
        val bytes = runCatching { android.util.Base64.decode(base64, android.util.Base64.DEFAULT) }.getOrNull()
        val request = ExportSafe.requestBytes(filename, bytes, mime, safeCallback)
        if (request == null) {
            resolve(safeCallback, "error", null, "Invalid export request.")
            return
        }
        enqueue(request)
    }

    /**
     * Chunked streaming export for the scalable OHB backup archive. JavaScript
     * opens the SAF document once, awaits each bounded base64 chunk write, then
     * closes the stream; no single giant string crosses the bridge.
     */
    @JavascriptInterface
    fun saveFileChunkedBegin(filename: String, mime: String, callbackId: String) {
        val safeCallback = BridgeSafe.callbackId(callbackId) ?: return
        val request = ExportSafe.chunkedRequest(filename, mime, safeCallback)
        if (request == null) {
            resolve(safeCallback, "error", null, "Invalid backup export request.")
            return
        }
        enqueue(request)
    }

    @JavascriptInterface
    fun writeFileChunk(transferId: String, base64: String, callbackId: String) {
        val safeCallback = BridgeSafe.callbackId(callbackId) ?: return
        if (!ExportSafe.validChunkBase64(base64)) {
            resolve(safeCallback, "error", null, "Invalid backup chunk.")
            return
        }
        val bytes = runCatching { android.util.Base64.decode(base64, android.util.Base64.DEFAULT) }.getOrNull()
        if (bytes == null || bytes.isEmpty()) {
            resolve(safeCallback, "error", null, "Invalid backup chunk.")
            return
        }
        scope.launch {
            chunkMutex.withLock {
                val active = activeChunked[transferId]
                if (active == null) {
                    resolve(safeCallback, "error", null, "Backup export is no longer open.")
                    return@withLock
                }
                val ok = runCatching {
                    active.stream.write(bytes)
                }.isSuccess
                if (ok) {
                    resolvePayload(safeCallback, JSONObject().put("status", "written"))
                } else {
                    activeChunked.remove(transferId)
                    runCatching { active.stream.close() }
                    resolve(safeCallback, "error", null, "Could not write the backup chunk.")
                }
            }
        }
    }

    @JavascriptInterface
    fun finishFileChunked(transferId: String, callbackId: String) {
        val safeCallback = BridgeSafe.callbackId(callbackId) ?: return
        scope.launch {
            chunkMutex.withLock {
                val active = activeChunked.remove(transferId)
                if (active == null) {
                    resolve(safeCallback, "error", null, "Backup export is no longer open.")
                    return@withLock
                }
                val finished = runCatching {
                    active.stream.flush()
                    active.stream.close()
                }.isSuccess
                if (finished) resolve(safeCallback, "saved", active.filename, null)
                else resolve(safeCallback, "error", active.filename, "Could not finish the backup file.")
            }
        }
    }

    @JavascriptInterface
    fun abortFileChunked(transferId: String, callbackId: String) {
        val safeCallback = BridgeSafe.callbackId(callbackId) ?: return
        scope.launch {
            chunkMutex.withLock {
                val active = activeChunked.remove(transferId)
                if (active != null) {
                    runCatching { active.stream.close() }
                    runCatching { context.contentResolver.delete(active.uri, null, null) }
                }
                resolvePayload(safeCallback, JSONObject().put("status", "aborted"))
            }
        }
    }

    /** Open the system Sharesheet with temporary read access to a workout PNG. */
    @JavascriptInterface
    fun shareWorkoutPng(filename: String, base64: String, title: String, caption: String, callbackId: String) {
        val safeCallback = BridgeSafe.callbackId(callbackId) ?: return
        if (base64.length > (ExportSafe.MAX_PNG_BYTES + 2) / 3 * 4 || title.length > 512 || caption.length > 2048) {
            resolve(safeCallback, "error", null, "Invalid workout image.")
            return
        }
        webView.post {
            if (!TrustedOrigin.isTrusted(webView.url) || !sharePreparing.compareAndSet(false, true)) {
                resolve(safeCallback, "error", null, "Could not open Android sharing.")
                return@post
            }
            scope.launch {
                val prepared = runCatching {
                    val bytes = android.util.Base64.decode(base64, android.util.Base64.NO_WRAP)
                    check(ExportSafe.isWorkoutPng(filename, bytes))
                    val root = File(context.cacheDir, "workout-shares").apply { mkdirs() }
                    val cutoff = System.currentTimeMillis() - TimeUnit.DAYS.toMillis(1)
                    root.listFiles()?.filter { it.lastModified() < cutoff }?.forEach { it.deleteRecursively() }
                    val folder = File(root, UUID.randomUUID().toString()).apply { check(mkdir()) }
                    val image = File(folder, filename).apply { writeBytes(bytes) }
                    FileProvider.getUriForFile(context, "${context.packageName}.workout-share", image)
                }
                webView.post {
                    sharePreparing.set(false)
                    val opened = prepared.mapCatching { uri ->
                        check(TrustedOrigin.isTrusted(webView.url))
                        val send = Intent(Intent.ACTION_SEND).apply {
                            type = "image/png"
                            putExtra(Intent.EXTRA_STREAM, uri)
                            putExtra(Intent.EXTRA_SUBJECT, title)
                            putExtra(Intent.EXTRA_TEXT, caption)
                            clipData = ClipData.newUri(context.contentResolver, filename, uri)
                            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        context.startActivity(Intent.createChooser(send, null))
                    }
                    if (opened.isSuccess) resolve(safeCallback, "started", filename, null)
                    else resolve(safeCallback, "error", null, "Could not open Android sharing.")
                }
            }
        }
    }

    /** Compatibility path for old data: download links handled by MainActivity. */
    fun saveFromDownload(filename: String, content: String, mime: String) {
        val request = ExportSafe.request(filename, content, mime, null)
        if (request == null) {
            Toast.makeText(context, "Export could not be opened", Toast.LENGTH_SHORT).show()
            return
        }
        enqueue(request)
    }

    private fun enqueue(request: ExportSafe.Request) {
        webView.post {
            if (!pending.compareAndSet(null, request)) {
                complete(request, "error", "Another export is already open.")
                return@post
            }
            runCatching { launchCreateDocument(request.filename, request.mime) }
                .onFailure {
                    pending.compareAndSet(request, null)
                    complete(request, "error", "Could not open the save dialog.")
                }
        }
    }

    /** Called by MainActivity when ACTION_CREATE_DOCUMENT returns. */
    fun onDocumentResult(uri: Uri?) {
        val request = pending.getAndSet(null) ?: return
        if (uri == null) {
            complete(request, "cancelled", null)
            return
        }
        if (request.chunked) {
            scope.launch {
                chunkMutex.withLock {
                    val opened = runCatching {
                        val stream = context.contentResolver.openOutputStream(uri, "wt")
                            ?: error("Output stream unavailable")
                        val transferId = "export_" + UUID.randomUUID().toString().replace("-", "")
                        activeChunked[transferId] = ChunkedExport(request.filename, uri, stream)
                        transferId
                    }
                    opened.onSuccess { transferId ->
                        if (request.callbackId != null) {
                            resolvePayload(request.callbackId, JSONObject().apply {
                                put("status", "ready")
                                put("transferId", transferId)
                                put("filename", request.filename)
                            })
                        }
                    }.onFailure {
                        complete(request, "error", "Could not open the selected file for writing.")
                    }
                }
            }
            return
        }
        scope.launch {
            val error = runCatching {
                val payload = request.bytes ?: request.content.toByteArray(Charsets.UTF_8)
                context.contentResolver.openOutputStream(uri, "wt")?.use {
                    it.write(payload)
                } ?: error("Output stream unavailable")
            }.exceptionOrNull()
            if (error == null) complete(request, "saved", null)
            else complete(request, "error", "Could not write the selected file.")
        }
    }

    private fun complete(request: ExportSafe.Request, status: String, message: String?) {
        if (request.callbackId == null) {
            webView.post {
                val text = when (status) {
                    "saved" -> "Export saved"
                    "cancelled" -> "Export cancelled"
                    else -> message ?: "Export failed"
                }
                Toast.makeText(context, text, Toast.LENGTH_SHORT).show()
            }
            return
        }
        resolve(request.callbackId, status, request.filename, message)
    }

    private fun resolvePayload(callbackId: String, payload: JSONObject) {
        val script = ExportSafe.callbackScript(callbackId, payload.toString()) ?: return
        webView.post { webView.evaluateJavascript(script, null) }
    }

    private fun resolve(callbackId: String, status: String, filename: String?, message: String?) {
        val payload = JSONObject().apply {
            put("status", status)
            if (filename != null) put("filename", filename)
            if (message != null) put("message", message)
        }.toString()
        val script = ExportSafe.callbackScript(callbackId, payload) ?: return
        webView.post { webView.evaluateJavascript(script, null) }
    }
}
