package app.openhybrid.android

import android.content.Context
import android.webkit.JavascriptInterface
import android.webkit.WebView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/**
 * Android bridge for optional encrypted WebDAV (Nextcloud) backups.
 *
 * Secrets (the dedicated app password and the backup encryption password) are
 * sealed by Android Keystore in [SecretVault]; JavaScript only receives the
 * backup password briefly to encrypt a snapshot in-flight, never the WebDAV
 * password. Network traffic uses native HTTPS in [WebDavClient] / the
 * WorkManager uploader. Staged encrypted archives live in app-private storage
 * until verified upload and are cleaned up on disconnect/abort.
 */
class RemoteBackupBridge(
    private val context: Context,
    private val webView: WebView,
) {
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val store = RemoteBackupStore(context)
    private val configMutex = Mutex()
    private val transferLock = Any()
    private val stagingDir = File(context.cacheDir, "remote-backup-staging")
    private val activeTransfers = ConcurrentHashMap<String, StagingTransfer>()
    private val downloads = ConcurrentHashMap<String, DownloadedBackup>()

    private class StagingTransfer(
        val meta: RemoteBackupSafe.PendingMeta,
        val tempFile: File,
        val stream: FileOutputStream,
    ) {
        var bytesWritten: Long = 0L
    }

    private data class DownloadedBackup(val token: String, val name: String, val file: File, val size: Long)

    init {
        try { stagingDir.mkdirs(); stagingDir.listFiles()?.forEach { it.delete() } } catch (_: Throwable) { /* best-effort */ }
        try { store.downloadDir.mkdirs(); store.downloadDir.listFiles()?.forEach { it.delete() } } catch (_: Throwable) { /* best-effort */ }
    }

    private fun resolve(callbackId: String, payload: JSONObject) {
        val script = BridgeSafe.callbackScript(REGISTRY, callbackId, payload.toString()) ?: return
        webView.post { webView.evaluateJavascript(script, null) }
    }

    private fun errorPayload(code: String, message: String, retryable: Boolean = false): JSONObject =
        JSONObject()
            .put("status", "error")
            .put("ok", false)
            .put("code", code)
            .put("message", message)
            .put("retryable", retryable)

    private fun ConfigError(error: RemoteBackupSafe.ConfigException): JSONObject = errorPayload(error.code, error.message ?: "Invalid remote backup settings.")

    private fun WebDavError(error: WebDavException): JSONObject = errorPayload(error.code, error.message ?: "The WebDAV request failed.", error.retryable)

    private fun parseObject(raw: String?, maxBytes: Int): JSONObject? {
        if (raw == null || raw.toByteArray(Charsets.UTF_8).size > maxBytes) return null
        return try { JSONObject(raw) } catch (_: Throwable) { null }
    }

    @JavascriptInterface
    fun getStatus(callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        resolve(callback, store.statusJson())
    }

    @JavascriptInterface
    fun configure(payloadJson: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val payload = parseObject(payloadJson, MAX_CONFIG_BYTES)
        if (payload == null) {
            resolve(callback, errorPayload("invalid-config", "Invalid remote backup settings."))
            return
        }
        scope.launch {
            configMutex.withLock {
                try {
                    val status = synchronized(RemoteBackupWorker.UPLOAD_LOCK) { store.saveConfigure(payload) }
                    RemoteBackupScheduler.apply(context)
                    resolve(callback, status)
                } catch (error: RemoteBackupSafe.ConfigException) {
                    resolve(callback, ConfigError(error))
                } catch (_: Throwable) {
                    resolve(callback, errorPayload("error", "Remote backup settings could not be saved."))
                }
            }
        }
    }

    @JavascriptInterface
    fun updatePrefs(payloadJson: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val payload = parseObject(payloadJson, MAX_CONFIG_BYTES)
        if (payload == null) {
            resolve(callback, errorPayload("invalid-config", "Invalid remote backup preferences."))
            return
        }
        scope.launch {
            configMutex.withLock {
                try {
                    val status = store.updatePrefs(payload)
                    RemoteBackupScheduler.apply(context)
                    resolve(callback, status)
                } catch (error: RemoteBackupSafe.ConfigException) {
                    resolve(callback, ConfigError(error))
                } catch (_: Throwable) {
                    resolve(callback, errorPayload("error", "Remote backup preferences could not be saved."))
                }
            }
        }
    }

    @JavascriptInterface
    fun clearConfig(callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        scope.launch {
            configMutex.withLock {
                try { synchronized(RemoteBackupWorker.UPLOAD_LOCK) { store.clear() } } catch (_: Throwable) { /* best-effort */ }
                RemoteBackupScheduler.cancelAll(context)
                synchronized(transferLock) {
                    activeTransfers.values.forEach { transfer ->
                        runCatching { transfer.stream.close() }
                        runCatching { transfer.tempFile.delete() }
                    }
                    activeTransfers.clear()
                    downloads.values.forEach { entry ->
                        runCatching { entry.file.delete() }
                    }
                    downloads.clear()
                }
                resolve(callback, JSONObject().put("status", "disabled").put("available", true).put("configured", false))
            }
        }
    }

    @JavascriptInterface
    fun testConnection(configJson: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        scope.launch {
            try {
                val saved = store.readConfig()
                val connection = if (configJson.isBlank()) {
                    val active = saved ?: throw RemoteBackupSafe.ConfigException("not-configured", "Connect a backup server first.")
                    RemoteBackupSafe.ValidatedConnection(
                        active.url, active.host, active.username, active.password, active.folder, active.folderParts,
                    )
                } else {
                    val payload = parseObject(configJson, MAX_CONFIG_BYTES)
                        ?: throw RemoteBackupSafe.ConfigException("invalid-config", "Invalid connection details.")
                    val url = RemoteBackupSafe.validateUrl(payload.optString("url", ""))
                    val username = RemoteBackupSafe.validateUsername(payload.optString("username", ""))
                    val rawPassword = payload.optString("password", "")
                    val password = if (rawPassword.isNotEmpty()) rawPassword
                    else if (saved != null && saved.url == url && saved.username == username) saved.password
                    else throw RemoteBackupSafe.ConfigException("invalid-config", "Enter the dedicated Nextcloud app password.")
                    RemoteBackupSafe.validateConnection(url, username, password, payload.optString("folder", ""))
                }
                val config = WebDavConfig(
                    url = connection.url,
                    host = connection.host,
                    username = connection.username,
                    password = connection.password,
                    folder = connection.folder,
                    folderParts = connection.folderParts,
                )
                val info = WebDavClient(config).testConnection()
                resolve(callback, JSONObject()
                    .put("status", "ok")
                    .put("ok", true)
                    .put("folderExists", info.folderExists)
                    .put("folder", connection.folder)
                    .put("host", connection.host)
                    .put("url", connection.url)
                    .put("username", connection.username)
                    .put("quotaAvailableBytes", info.quotaAvailableBytes ?: JSONObject.NULL)
                    .put("quotaUsedBytes", info.quotaUsedBytes ?: JSONObject.NULL))
            } catch (error: RemoteBackupSafe.ConfigException) {
                resolve(callback, ConfigError(error))
            } catch (error: WebDavException) {
                resolve(callback, WebDavError(error))
            } catch (_: Throwable) {
                resolve(callback, errorPayload("error", "Could not connect to the WebDAV server."))
            }
        }
    }

    @JavascriptInterface
    fun listBackups(callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        scope.launch {
            try {
                val config = store.readConfig() ?: throw RemoteBackupSafe.ConfigException("not-configured", "Connect a backup server first.")
                val entries = WebDavClient(config.webDavConfig()).listBackups()
                val array = JSONArray()
                for (entry in entries) {
                    val parsed = RemoteBackupSafe.parseRemoteName(entry.name) ?: continue
                    array.put(JSONObject()
                        .put("name", parsed.name)
                        .put("kind", parsed.kind)
                        .put("managed", parsed.managed)
                        .put("protected", parsed.protected)
                        .put("size", entry.size ?: JSONObject.NULL)
                        .put("lastModified", entry.lastModified ?: JSONObject.NULL))
                }
                resolve(callback, JSONObject().put("status", "ok").put("ok", true).put("backups", array))
            } catch (error: RemoteBackupSafe.ConfigException) {
                resolve(callback, ConfigError(error))
            } catch (error: WebDavException) {
                store.recordFailure(error.code, error.message, Instant.now().toString())
                resolve(callback, WebDavError(error))
            } catch (_: Throwable) {
                resolve(callback, errorPayload("error", "Could not list remote backups."))
            }
        }
    }

    @JavascriptInterface
    fun deleteBackup(name: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val parsed = RemoteBackupSafe.parseRemoteName(name)
        if (parsed == null) {
            resolve(callback, errorPayload("invalid-name", "Only positively identified OpenHybrid backups can be deleted."))
            return
        }
        scope.launch {
            try {
                val config = store.readConfig() ?: throw RemoteBackupSafe.ConfigException("not-configured", "Connect a backup server first.")
                WebDavClient(config.webDavConfig()).delete(parsed.name)
                resolve(callback, JSONObject().put("status", "deleted").put("ok", true).put("name", parsed.name))
            } catch (error: RemoteBackupSafe.ConfigException) {
                resolve(callback, ConfigError(error))
            } catch (error: WebDavException) {
                resolve(callback, WebDavError(error))
            } catch (_: Throwable) {
                resolve(callback, errorPayload("error", "Could not delete that remote backup."))
            }
        }
    }

    @JavascriptInterface
    fun getBackupPassword(callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val config = store.readConfig()
        if (config == null) {
            resolve(callback, errorPayload("not-configured", "The remote backup password is unavailable. Reconnect the server to set it again."))
            return
        }
        resolve(callback, JSONObject().put("status", "ok").put("password", config.backupPassword))
    }

    @JavascriptInterface
    fun beginRemoteBackup(metaJson: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val meta = RemoteBackupSafe.parsePendingMeta(metaJson)
        if (meta == null) {
            resolve(callback, errorPayload("invalid-meta", "Invalid remote backup metadata."))
            return
        }
        if (!store.isConfigured()) {
            resolve(callback, errorPayload("not-configured", "Connect a backup server first."))
            return
        }
        synchronized(transferLock) {
            if (activeTransfers.isNotEmpty()) {
                resolve(callback, errorPayload("busy", "Another remote backup is already open."))
                return
            }
            try {
                stagingDir.mkdirs()
                val temp = File.createTempFile("openhybrid-remote-", ".ohb.tmp", stagingDir)
                val stream = FileOutputStream(temp)
                val transferId = "remote_" + UUID.randomUUID().toString().replace("-", "")
                activeTransfers[transferId] = StagingTransfer(meta, temp, stream)
                resolve(callback, JSONObject().put("status", "ready").put("transferId", transferId))
            } catch (_: Throwable) {
                resolve(callback, errorPayload("staging-failed", "Could not prepare the encrypted backup."))
            }
        }
    }

    @JavascriptInterface
    fun writeRemoteBackupChunk(transferId: String, base64: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        if (!ExportSafe.validChunkBase64(base64)) {
            resolve(callback, errorPayload("invalid-chunk", "Invalid encrypted backup chunk."))
            return
        }
        val bytes = runCatching { android.util.Base64.decode(base64, android.util.Base64.DEFAULT) }.getOrNull()
        if (bytes == null || bytes.isEmpty()) {
            resolve(callback, errorPayload("invalid-chunk", "Invalid encrypted backup chunk."))
            return
        }
        scope.launch {
            val transfer = activeTransfers[transferId]
            if (transfer == null) {
                resolve(callback, errorPayload("closed", "The encrypted backup transfer is no longer open."))
                return@launch
            }
            val ok = runCatching {
                synchronized(transferLock) {
                    if (transfer.bytesWritten + bytes.size > RemoteBackupSafe.MAX_PENDING_ARCHIVE_BYTES) {
                        throw IllegalStateException("too large")
                    }
                    transfer.stream.write(bytes)
                    transfer.bytesWritten += bytes.size
                }
            }.isSuccess
            if (ok) resolve(callback, JSONObject().put("status", "written"))
            else {
                activeTransfers.remove(transferId)
                runCatching { transfer.stream.close() }
                runCatching { transfer.tempFile.delete() }
                resolve(callback, errorPayload("write-failed", "Could not write the encrypted backup staging file."))
            }
        }
    }

    @JavascriptInterface
    fun finishRemoteBackup(transferId: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        scope.launch {
            val transfer = synchronized(transferLock) { activeTransfers.remove(transferId) }
            if (transfer == null) {
                resolve(callback, errorPayload("closed", "The encrypted backup transfer is no longer open."))
                return@launch
            }
            try {
                val closed = runCatching {
                    synchronized(transferLock) {
                        transfer.stream.flush()
                        transfer.stream.close()
                    }
                }.isSuccess
                if (!closed) throw IllegalStateException("close failed")
                if (transfer.tempFile.length() <= 0L) throw IllegalStateException("empty")
                if (transfer.tempFile.length() > RemoteBackupSafe.MAX_PENDING_ARCHIVE_BYTES) throw IllegalStateException("too large")
                val staged = synchronized(RemoteBackupWorker.UPLOAD_LOCK) {
                    store.stagePending(transfer.meta, transfer.tempFile)
                }
                if (!staged) throw IllegalStateException("stage failed")
                RemoteBackupScheduler.enqueueUpload(context)
                resolve(callback, JSONObject()
                    .put("status", "queued")
                    .put("ok", true)
                    .put("pending", true)
                    .put("pendingName", transfer.meta.filename)
                    .put("configured", true))
            } catch (_: Throwable) {
                runCatching { transfer.stream.close() }
                runCatching { transfer.tempFile.delete() }
                resolve(callback, errorPayload("queue-failed", "The encrypted backup could not be queued for upload."))
            }
        }
    }

    @JavascriptInterface
    fun abortRemoteBackup(transferId: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val transfer = synchronized(transferLock) { activeTransfers.remove(transferId) }
        if (transfer != null) {
            runCatching { synchronized(transferLock) { transfer.stream.close() } }
            runCatching { transfer.tempFile.delete() }
        }
        resolve(callback, JSONObject().put("status", "aborted"))
    }

    @JavascriptInterface
    fun uploadPending(callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        if (!store.isConfigured()) {
            resolve(callback, errorPayload("not-configured", "Connect a backup server first."))
            return
        }
        if (!store.hasPendingFile()) {
            resolve(callback, JSONObject().put("status", "no-pending").put("ok", true))
            return
        }
        val queued = RemoteBackupScheduler.enqueueUpload(context)
        resolve(callback, if (queued) {
            JSONObject()
                .put("status", "queued")
                .put("ok", true)
                .put("pending", true)
                .put("pendingName", store.readPendingMeta()?.filename ?: JSONObject.NULL)
        } else {
            errorPayload("queue-failed", "The pending upload could not be queued.")
        })
    }

    @JavascriptInterface
    fun downloadBackup(name: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val parsed = RemoteBackupSafe.parseRemoteName(name)
        if (parsed == null) {
            resolve(callback, errorPayload("invalid-name", "That remote file is not an OpenHybrid backup."))
            return
        }
        scope.launch {
            val token = UUID.randomUUID().toString().replace("-", "")
            val dest = File(store.downloadDir, "$token.ohb")
            try {
                val config = store.readConfig() ?: throw RemoteBackupSafe.ConfigException("not-configured", "Connect a backup server first.")
                val size = WebDavClient(config.webDavConfig()).download(parsed.name, dest)
                downloads[token] = DownloadedBackup(token, parsed.name, dest, size)
                resolve(callback, JSONObject()
                    .put("status", "ready")
                    .put("token", token)
                    .put("name", parsed.name)
                    .put("size", size)
                    .put("kind", parsed.kind))
            } catch (error: RemoteBackupSafe.ConfigException) {
                runCatching { dest.delete() }
                resolve(callback, ConfigError(error))
            } catch (error: WebDavException) {
                runCatching { dest.delete() }
                store.recordFailure(error.code, error.message, Instant.now().toString())
                resolve(callback, WebDavError(error))
            } catch (_: Throwable) {
                runCatching { dest.delete() }
                resolve(callback, errorPayload("error", "The remote backup could not be downloaded."))
            }
        }
    }

    @JavascriptInterface
    fun readDownloadedBackupChunk(token: String, offset: Long, length: Int, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val entry = downloads[token]
        if (entry == null) {
            resolve(callback, errorPayload("missing-download", "The downloaded backup is no longer available."))
            return
        }
        if (offset < 0L || length <= 0 || length > MAX_DOWNLOAD_CHUNK_BYTES || offset + length > entry.size) {
            resolve(callback, errorPayload("out-of-range", "The requested backup range is invalid."))
            return
        }
        scope.launch {
            try {
                RandomAccessFile(entry.file, "r").use { file ->
                    file.seek(offset)
                    val bytes = ByteArray(length)
                    val read = file.read(bytes)
                    if (read <= 0) throw IllegalStateException("empty read")
                    val out = if (read == length) bytes else bytes.copyOf(read)
                    resolve(callback, JSONObject()
                        .put("status", "ok")
                        .put("data", android.util.Base64.encodeToString(out, android.util.Base64.NO_WRAP)))
                }
            } catch (_: Throwable) {
                resolve(callback, errorPayload("unreadable-source", "The downloaded backup could not be read."))
            }
        }
    }

    @JavascriptInterface
    fun releaseDownloadedBackup(token: String, callbackId: String) {
        val callback = BridgeSafe.callbackId(callbackId) ?: return
        val entry = downloads.remove(token)
        if (entry != null) runCatching { entry.file.delete() }
        resolve(callback, JSONObject().put("status", "ok"))
    }

    private companion object {
        const val REGISTRY = "__remoteBackupCB"
        const val MAX_CONFIG_BYTES = 16 * 1024
        const val MAX_DOWNLOAD_CHUNK_BYTES = 512 * 1024
    }
}
