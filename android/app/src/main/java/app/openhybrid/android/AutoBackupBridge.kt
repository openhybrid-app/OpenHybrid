package app.openhybrid.android

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import android.webkit.JavascriptInterface
import android.webkit.WebView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicReference

/**
 * Android-only automatic JSON backup adapter.
 *
 * The athlete explicitly chooses a Storage Access Framework folder once. openHybrid
 * then writes portable exports into that shared folder without requesting a new
 * destination for every session. Files remain there if app/WebView data is
 * cleared, while the persisted folder permission can be safely re-established.
 */
class AutoBackupBridge(
    private val context: Context,
    private val webView: WebView,
    private val launchOpenTree: () -> Unit,
) {
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val backupMutex = Mutex()
    private val pendingFolderCallback = AtomicReference<String?>(null)
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val activeTransfers = ConcurrentHashMap<String, ArchiveTransfer>()
    private val transferLock = Any()

    private data class ArchiveTransfer(
        val dayKey: String,
        val weekKey: String,
        val reason: String,
        val tempFile: File,
        val stream: OutputStream,
    )

    @JavascriptInterface
    fun getStatus(callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        resolveStatus(callback)
    }

    @JavascriptInterface
    fun chooseFolder(callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        if (!pendingFolderCallback.compareAndSet(null, callback)) {
            resolve(callback, JSONObject().put("status", "error").put("message", "Folder selection is already open."))
            return
        }
        webView.post {
            runCatching { launchOpenTree() }.onFailure {
                pendingFolderCallback.compareAndSet(callback, null)
                resolve(callback, JSONObject().put("status", "error").put("message", "Could not open the folder picker."))
            }
        }
    }

    fun onFolderResult(uri: Uri?, flags: Int) {
        val callback = pendingFolderCallback.getAndSet(null) ?: return
        if (uri == null) {
            resolve(callback, JSONObject().put("status", "cancelled"))
            return
        }
        val permissionFlags = flags and
            (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        scope.launch {
            backupMutex.withLock {
                val previousUri = configuredUri()
                val error = runCatching {
                    context.contentResolver.takePersistableUriPermission(uri, permissionFlags)
                    if (!hasFolderPermission(uri)) error("Read/write permission was not retained")
                    prefs.edit()
                        .putString(KEY_FOLDER_URI, uri.toString())
                        .putString(KEY_FOLDER_NAME, displayName(uri) ?: "Selected folder")
                        .remove(KEY_LAST_ERROR)
                        .apply()
                    if (previousUri != null && previousUri != uri) releasePermission(previousUri)
                }.exceptionOrNull()
                if (error != null) {
                    resolve(callback, JSONObject().put("status", "error").put("message", "openHybrid could not retain access to that folder."))
                } else {
                    resolveStatus(callback, "configured")
                }
            }
        }
    }

    @JavascriptInterface
    fun writeAutomaticBackup(content: String, dayKey: String, weekKey: String, reason: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val request = AutoBackupSafe.request(content, dayKey, weekKey, reason, callback)
        if (request == null) {
            resolve(callback, JSONObject().put("status", "error").put("message", "Invalid automatic backup request."))
            return
        }
        scope.launch {
            backupMutex.withLock {
                val folder = configuredUri()
                if (folder == null) {
                    resolve(callback, JSONObject().put("status", "not-configured").put("configured", false))
                    return@withLock
                }
                val result = runCatching { writeBackup(folder, request) }
                result.onSuccess { details ->
                    val now = Instant.now().toString()
                    prefs.edit()
                        .putString(KEY_LAST_AT, now)
                        .putString(KEY_LAST_DAY, request.dayKey)
                        .remove(KEY_LAST_ERROR)
                        .apply()
                    resolve(callback, JSONObject().apply {
                        put("status", "saved")
                        put("configured", true)
                        put("filename", AutoBackupSafe.LATEST_NAME)
                        put("lastBackupAt", now)
                        put("lastBackupDay", request.dayKey)
                        put("dailyCount", details.dailyCount)
                        put("weeklyCount", details.weeklyCount)
                        if (details.pruneWarning) put("message", "Backup saved; some older files could not be removed.")
                    })
                }.onFailure {
                    prefs.edit().putString(KEY_LAST_ERROR, "The last automatic backup could not be written.").apply()
                    resolve(callback, JSONObject().put("status", "error").put("configured", true)
                        .put("message", "Could not write the automatic backup."))
                }
            }
        }
    }

    /**
     * Chunked streaming automatic backup (OHB archive): JavaScript opens a
     * bounded temp file transfer once, writes base64 chunks sequentially, then
     * finishes; only after the complete archive is staged is it copied to the
     * user-selected SAF folder and the previous generations rotated.
     */
    @JavascriptInterface
    fun beginAutomaticBackup(dayKey: String, weekKey: String, reason: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val request = AutoBackupSafe.request("{}", dayKey, weekKey, reason, callback)
        if (request == null) {
            resolve(callback, JSONObject().put("status", "error").put("message", "Invalid automatic backup request."))
            return
        }
        scope.launch {
            backupMutex.withLock {
                val folder = configuredUri()
                if (folder == null) {
                    resolve(callback, JSONObject().put("status", "not-configured").put("configured", false))
                    return@withLock
                }
                if (activeTransfers.isNotEmpty()) {
                    resolve(callback, JSONObject().put("status", "error").put("message", "Another automatic backup is already open."))
                    return@withLock
                }
                val started = runCatching {
                    val dir = File(context.cacheDir, "auto-backup-staging").apply { mkdirs() }
                    val temp = File.createTempFile("openhybrid-auto-", ".ohb.tmp", dir)
                    val stream = FileOutputStream(temp)
                    val transferId = "auto_" + UUID.randomUUID().toString().replace("-", "")
                    activeTransfers[transferId] = ArchiveTransfer(request.dayKey, request.weekKey, request.reason, temp, stream)
                    transferId
                }
                started.onSuccess { transferId ->
                    resolve(callback, JSONObject().apply {
                        put("status", "ready")
                        put("transferId", transferId)
                    })
                }.onFailure {
                    resolve(callback, JSONObject().put("status", "error").put("configured", true)
                        .put("message", "Could not prepare the automatic backup."))
                }
            }
        }
    }

    @JavascriptInterface
    fun writeAutomaticBackupChunk(transferId: String, base64: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        if (!ExportSafe.validChunkBase64(base64)) {
            resolve(callback, JSONObject().put("status", "error").put("message", "Invalid automatic backup chunk."))
            return
        }
        val bytes = runCatching { android.util.Base64.decode(base64, android.util.Base64.DEFAULT) }.getOrNull()
        if (bytes == null || bytes.isEmpty()) {
            resolve(callback, JSONObject().put("status", "error").put("message", "Invalid automatic backup chunk."))
            return
        }
        scope.launch {
            val transfer = activeTransfers[transferId]
            if (transfer == null) {
                resolve(callback, JSONObject().put("status", "error").put("message", "Automatic backup is no longer open."))
                return@launch
            }
            val ok = runCatching {
                synchronized(transferLock) { transfer.stream.write(bytes) }
            }.isSuccess
            if (ok) {
                resolve(callback, JSONObject().put("status", "written"))
            } else {
                activeTransfers.remove(transferId)
                runCatching { transfer.stream.close() }
                runCatching { transfer.tempFile.delete() }
                resolve(callback, JSONObject().put("status", "error").put("configured", true)
                    .put("message", "Could not write the automatic backup."))
            }
        }
    }

    @JavascriptInterface
    fun finishAutomaticBackup(transferId: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        scope.launch {
            backupMutex.withLock {
                val transfer = activeTransfers.remove(transferId)
                if (transfer == null) {
                    resolve(callback, JSONObject().put("status", "error").put("configured", true)
                        .put("message", "Automatic backup is no longer open."))
                    return@withLock
                }
                val closed = runCatching {
                    synchronized(transferLock) {
                        transfer.stream.flush()
                        transfer.stream.close()
                    }
                }.isSuccess
                try {
                    if (!closed) error("could not close staging file")
                    if (transfer.tempFile.length() <= 0L) error("empty automatic backup")
                    val folder = configuredUri() ?: error("folder unavailable")
                    val details = writeArchiveBackup(folder, transfer, transfer.tempFile)
                    val now = Instant.now().toString()
                    prefs.edit()
                        .putString(KEY_LAST_AT, now)
                        .putString(KEY_LAST_DAY, transfer.dayKey)
                        .remove(KEY_LAST_ERROR)
                        .apply()
                    resolve(callback, JSONObject().apply {
                        put("status", "saved")
                        put("configured", true)
                        put("filename", AutoBackupSafe.LATEST_ARCHIVE_NAME)
                        put("lastBackupAt", now)
                        put("lastBackupDay", transfer.dayKey)
                        put("dailyCount", details.dailyCount)
                        put("weeklyCount", details.weeklyCount)
                        if (details.pruneWarning) put("message", "Backup saved; some older files could not be removed.")
                    })
                } catch (_: Exception) {
                    prefs.edit().putString(KEY_LAST_ERROR, "The last automatic backup could not be written.").apply()
                    resolve(callback, JSONObject().put("status", "error").put("configured", true)
                        .put("message", "Could not write the automatic backup."))
                } finally {
                    runCatching { transfer.stream.close() }
                    runCatching { transfer.tempFile.delete() }
                }
            }
        }
    }

    @JavascriptInterface
    fun abortAutomaticBackup(transferId: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        scope.launch {
            val transfer = activeTransfers.remove(transferId)
            if (transfer != null) {
                runCatching { synchronized(transferLock) { transfer.stream.close() } }
                runCatching { transfer.tempFile.delete() }
            }
            resolve(callback, JSONObject().put("status", "aborted"))
        }
    }

    /**
     * Persist the last successfully written snapshot's statistics + fingerprint
     * so the JS data-loss guard can pause a later snapshot that looks like a
     * catastrophic local loss before it replaces automatic backup history.
     */
    @JavascriptInterface
    fun recordSnapshot(fingerprint: String, statsJson: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val safeFingerprint = fingerprint.takeIf { Regex("^[A-Za-z0-9_-]{1,120}$").matches(it) }
        val safeStats = runCatching {
            if (statsJson.toByteArray(Charsets.UTF_8).size > MAX_STATS_JSON_BYTES) null
            else JSONObject(statsJson).also { obj ->
                val allowed = setOf("workouts", "activities", "routes", "streams", "recordings", "sets")
                if (obj.keys().asSequence().none { it in allowed }) error("empty")
            }
        }.getOrNull()
        if (safeFingerprint == null || safeStats == null) {
            resolve(callback, JSONObject().put("status", "error").put("message", "Invalid backup snapshot metadata."))
            return
        }
        prefs.edit()
            .putString(KEY_LAST_FINGERPRINT, safeFingerprint)
            .putString(KEY_LAST_STATS, safeStats.toString())
            .apply()
        resolve(callback, JSONObject().put("status", "recorded"))
    }

    @JavascriptInterface
    fun disable(callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        scope.launch {
            backupMutex.withLock {
                configuredUri()?.let(::releasePermission)
                prefs.edit().clear().apply()
                resolve(callback, JSONObject().put("status", "disabled").put("configured", false))
            }
        }
    }

    private data class WriteDetails(val dailyCount: Int, val weeklyCount: Int, val pruneWarning: Boolean)
    private data class Child(val uri: Uri, val name: String)

    private fun writeBackup(folder: Uri, request: AutoBackupSafe.Request): WriteDetails {
        val names = AutoBackupSafe.names(request.dayKey, request.weekKey)
        val children = listChildren(folder).associateBy { it.name }.toMutableMap()
        val bytes = request.content.toByteArray(Charsets.UTF_8)
        // Keep the prior latest file intact until both rotating snapshots are
        // safely written. If Android kills the process mid-write, at least one
        // complete generation therefore remains recoverable.
        listOf(names.daily, names.weekly, names.latest).forEach { name ->
            writeNamed(folder, children, name, bytes)
        }

        var pruneWarning = false
        val toDelete = AutoBackupSafe.namesToDelete(children.keys)
        toDelete.forEach { name ->
            val child = children[name] ?: return@forEach
            val deleted = runCatching { DocumentsContract.deleteDocument(context.contentResolver, child.uri) }
                .getOrDefault(false)
            if (deleted) children.remove(name) else pruneWarning = true
        }
        val dailyCount = children.keys.count { Regex("^openhybrid-auto-\\d{4}-\\d{2}-\\d{2}\\.json$").matches(it) }
        val weeklyCount = children.keys.count { Regex("^openhybrid-auto-week-\\d{4}-\\d{2}-\\d{2}\\.json$").matches(it) }
        return WriteDetails(dailyCount, weeklyCount, pruneWarning)
    }

    private fun writeArchiveBackup(folder: Uri, request: ArchiveTransfer, tempFile: File): WriteDetails {
        val names = AutoBackupSafe.archiveNames(request.dayKey, request.weekKey)
        val children = listChildren(folder).associateBy { it.name }.toMutableMap()
        listOf(names.daily, names.weekly, names.latest).forEach { name ->
            writeNamedFromFile(folder, children, name, tempFile)
        }
        var pruneWarning = false
        val toDelete = AutoBackupSafe.archiveNamesToDelete(children.keys)
        toDelete.forEach { name ->
            val child = children[name] ?: return@forEach
            val deleted = runCatching { DocumentsContract.deleteDocument(context.contentResolver, child.uri) }
                .getOrDefault(false)
            if (deleted) children.remove(name) else pruneWarning = true
        }
        val dailyCount = children.keys.count { Regex("^openhybrid-auto-\\d{4}-\\d{2}-\\d{2}\\.ohb$").matches(it) }
        val weeklyCount = children.keys.count { Regex("^openhybrid-auto-week-\\d{4}-\\d{2}-\\d{2}\\.ohb$").matches(it) }
        return WriteDetails(dailyCount, weeklyCount, pruneWarning)
    }

    private fun writeNamedFromFile(folder: Uri, children: MutableMap<String, Child>, name: String, source: File) {
        val parentId = DocumentsContract.getTreeDocumentId(folder)
        val parent = DocumentsContract.buildDocumentUriUsingTree(folder, parentId)
        val uri = children[name]?.uri ?: DocumentsContract.createDocument(
            context.contentResolver,
            parent,
            "application/vnd.openhybrid.backup",
            name,
        )?.also { children[name] = Child(it, name) } ?: error("Document could not be created")
        context.contentResolver.openOutputStream(uri, "wt")?.use { out ->
            source.inputStream().use { input -> input.copyTo(out) }
            out.flush()
        } ?: error("Document output stream unavailable")
    }

    private fun writeNamed(folder: Uri, children: MutableMap<String, Child>, name: String, content: ByteArray) {
        val parentId = DocumentsContract.getTreeDocumentId(folder)
        val parent = DocumentsContract.buildDocumentUriUsingTree(folder, parentId)
        val uri = children[name]?.uri ?: DocumentsContract.createDocument(
            context.contentResolver,
            parent,
            "application/json",
            name,
        )?.also { children[name] = Child(it, name) } ?: error("Document could not be created")
        context.contentResolver.openOutputStream(uri, "wt")?.use { stream ->
            stream.write(content)
            stream.flush()
        } ?: error("Document output stream unavailable")
    }

    private fun listChildren(folder: Uri): List<Child> {
        val parentId = DocumentsContract.getTreeDocumentId(folder)
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(folder, parentId)
        val result = mutableListOf<Child>()
        context.contentResolver.query(
            childrenUri,
            arrayOf(DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME),
            null,
            null,
            null,
        )?.use { cursor ->
            val idColumn = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
            val nameColumn = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
            while (cursor.moveToNext()) {
                val id = cursor.getString(idColumn)
                val name = cursor.getString(nameColumn) ?: continue
                result += Child(DocumentsContract.buildDocumentUriUsingTree(folder, id), name)
            }
        }
        return result
    }

    private fun configuredUri(): Uri? {
        val text = prefs.getString(KEY_FOLDER_URI, null) ?: return null
        val uri = runCatching { Uri.parse(text) }.getOrNull() ?: return null
        if (hasFolderPermission(uri)) return uri
        prefs.edit().remove(KEY_FOLDER_URI).remove(KEY_FOLDER_NAME).apply()
        return null
    }

    private fun hasFolderPermission(uri: Uri): Boolean = context.contentResolver.persistedUriPermissions
        .any { it.uri == uri && it.isReadPermission && it.isWritePermission }

    private fun releasePermission(uri: Uri) {
        runCatching {
            context.contentResolver.releasePersistableUriPermission(
                uri,
                Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION,
            )
        }
    }

    private fun displayName(uri: Uri): String? = runCatching {
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
            if (cursor.moveToFirst()) cursor.getString(0) else null
        }
    }.getOrNull()

    private fun resolveStatus(callbackId: String, status: String = "ready") {
        val configured = configuredUri() != null
        resolve(callbackId, JSONObject().apply {
            put("status", status)
            put("available", true)
            put("configured", configured)
            if (configured) put("folderName", prefs.getString(KEY_FOLDER_NAME, "Selected folder"))
            prefs.getString(KEY_LAST_AT, null)?.let { put("lastBackupAt", it) }
            prefs.getString(KEY_LAST_DAY, null)?.let { put("lastBackupDay", it) }
            prefs.getString(KEY_LAST_ERROR, null)?.let { put("lastError", it) }
            prefs.getString(KEY_LAST_FINGERPRINT, null)?.let { put("lastFingerprint", it) }
            prefs.getString(KEY_LAST_STATS, null)?.let { raw ->
                runCatching { put("lastStats", JSONObject(raw)) }
            }
        })
    }

    private fun resolve(callbackId: String, payload: JSONObject) {
        val script = AutoBackupSafe.callbackScript(callbackId, payload.toString()) ?: return
        webView.post { webView.evaluateJavascript(script, null) }
    }

    private companion object {
        const val PREFS = "openhybrid_auto_backup"
        const val KEY_FOLDER_URI = "folder_uri"
        const val KEY_FOLDER_NAME = "folder_name"
        const val KEY_LAST_AT = "last_backup_at"
        const val KEY_LAST_DAY = "last_backup_day"
        const val KEY_LAST_ERROR = "last_error"
        const val KEY_LAST_FINGERPRINT = "last_fingerprint"
        const val KEY_LAST_STATS = "last_stats"
        const val MAX_STATS_JSON_BYTES = 4 * 1024
    }
}
