package app.openhybrid.android

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.time.Instant

class RemoteBackupUploaderTest {
    private val tempDir: File = Files.createTempDirectory("openhybrid-uploader-test").toFile()
    private val pendingFile = File(tempDir, "pending.ohb").apply { writeBytes(ByteArray(64) { it.toByte() }) }
    private val meta = RemoteBackupSafe.PendingMeta(
        filename = "openhybrid-auto-2026-12-21T084200Z.ohb",
        kind = "auto",
        backupKind = "comprehensive",
        reason = "daily",
        fingerprint = "fingerprint-1",
        statsJson = "{\"workouts\":3,\"activities\":1,\"routes\":1,\"streams\":1,\"recordings\":1,\"sets\":20}",
        createdAt = "2026-12-21T08:42:00Z",
        appVersion = "0.26.0",
        routeCount = 1,
        streamCount = 1,
    )

    @After
    fun cleanup() {
        tempDir.deleteRecursively()
    }

    private fun config(retention: RemoteBackupSafe.RetentionSettings = RemoteBackupSafe.RetentionSettings(2, 2, 2)) =
        StoredRemoteConfig(
            url = "https://cloud.example.com/remote.php/dav/files/alice/",
            host = "cloud.example.com",
            username = "alice",
            password = "app-password",
            backupPassword = "backup password",
            folder = "openHybrid",
            folderParts = listOf("openHybrid"),
            schedule = "daily",
            wifiOnly = true,
            chargingOnly = false,
            retention = retention,
        )

    private class FakeStore(
        var meta: RemoteBackupSafe.PendingMeta?,
        val pending: File,
        var config: StoredRemoteConfig?,
        var interrupted: Boolean = false,
    ) : RemoteUploadStore {
        var attempts = 0
        var successes = 0
        var failures = 0
        var cleared = 0
        var lastFailureCode: String? = null
        var lastFailedMeta: RemoteBackupSafe.PendingMeta? = null
        override fun pendingMeta(): RemoteBackupSafe.PendingMeta? = meta
        override fun pendingFile(): File = pending
        override fun readConfig(): StoredRemoteConfig? = config
        override fun attemptInFlight(): Boolean = interrupted
        override fun recordAttempt(at: String) {
            attempts += 1
            interrupted = true
        }
        override fun recordSuccess(meta: RemoteBackupSafe.PendingMeta, uploadedName: String, at: String) {
            successes += 1
            lastFailedMeta = meta
            interrupted = false
        }
        override fun recordFailure(code: String?, message: String?, at: String) {
            failures += 1
            lastFailureCode = code
            interrupted = false
        }
        override fun clearPending() {
            cleared += 1
            meta = null
        }
    }

    private class FakeTransport(
        val files: MutableMap<String, ByteArray> = mutableMapOf(),
        var failPut: WebDavException? = null,
        var failMove: WebDavException? = null,
        var failList: WebDavException? = null,
        var failDeleteNames: Set<String> = emptySet(),
        var misreportFinalSize: Boolean = false,
    ) : WebDavTransport {
        var folderEnsured = false
        val deleted = mutableListOf<String>()
        override fun ensureFolder() { folderEnsured = true }
        override fun testConnection(): WebDavTestInfo = WebDavTestInfo(true, null, null)
        override fun listBackups(): List<WebDavEntry> {
            failList?.let { throw it }
            return files.keys.mapNotNull { name ->
                RemoteBackupSafe.parseRemoteName(name)?.let { WebDavEntry(it.name, false, files[name]?.size?.toLong(), null) }
            }
        }
        override fun put(name: String, file: File) {
            failPut?.let { throw it }
            if (name.endsWith(".part")) {
                // A stale temp is deleted before put; if not, overwrite here.
            }
            files[name] = file.readBytes()
        }
        override fun remoteSize(name: String): Long? {
            if (misreportFinalSize && !name.endsWith(".part") && files.containsKey(name)) {
                return (files[name]?.size?.toLong() ?: 0L) + 1L
            }
            return files[name]?.size?.toLong()
        }
        override fun move(from: String, to: String) {
            failMove?.let { throw it }
            val data = files[from] ?: throw WebDavException("not-found", "missing temp", 404, false)
            if (files.containsKey(to)) throw WebDavException("conflict", "exists", 412, false)
            files.remove(from)
            files[to] = data
        }
        override fun delete(name: String) {
            if (name in failDeleteNames) throw WebDavException("server-error", "delete failed", 500, true)
            if (!files.containsKey(name)) throw WebDavException("not-found", "missing", 404, false)
            files.remove(name)
            deleted.add(name)
        }
        override fun download(name: String, dest: File): Long {
            val data = files[name] ?: throw WebDavException("not-found", "missing", 404, false)
            dest.writeBytes(data)
            return data.size.toLong()
        }
    }

    @Test
    fun uploadIsAtomicVerifiedAndRetainsOnlyManagedAutomaticBackups() {
        val transport = FakeTransport(files = mutableMapOf(
            "openhybrid-auto-2026-11-01T100000Z.ohb" to ByteArray(10),
            "openhybrid-auto-2026-12-01T100000Z.ohb" to ByteArray(10),
            "openhybrid-auto-2026-12-20T100000Z.ohb" to ByteArray(10),
            "openhybrid-manual-2026-10-01T100000Z.ohb" to ByteArray(10),
            "openhybrid-protected-2026-09-01T100000Z.ohb" to ByteArray(10),
            "notes.txt" to ByteArray(5),
        ))
        val store = FakeStore(meta, pendingFile, config())
        val outcome = RemoteBackupUploader(store, { transport }, { Instant.parse("2026-12-21T08:42:05Z") }).upload()
        assertEquals("success", outcome.status)
        assertEquals(meta.filename, outcome.uploadedName)
        assertTrue(transport.folderEnsured)
        assertTrue(transport.files.containsKey(meta.filename))
        assertFalse(transport.files.containsKey("${meta.filename}.part"))
        assertFalse(outcome.pruneWarning)
        assertEquals(1, store.successes)
        assertEquals(1, store.cleared)
        assertTrue("openhybrid-manual-2026-10-01T100000Z.ohb" in transport.files)
        assertTrue("openhybrid-protected-2026-09-01T100000Z.ohb" in transport.files)
        assertTrue("notes.txt" in transport.files)
        assertTrue(meta.filename in transport.files)
        assertFalse(transport.files.containsKey("openhybrid-auto-2026-12-01T100000Z.ohb"))
    }

    @Test
    fun storageFullFailureClassifiesHonestlyAndKeepsPendingForRetry() {
        val transport = FakeTransport(
            files = mutableMapOf("openhybrid-auto-2026-12-20T100000Z.ohb" to ByteArray(10)),
            failPut = WebDavException("storage-full", "server full", 507, false),
        )
        val store = FakeStore(meta, pendingFile, config())
        val outcome = RemoteBackupUploader(store, { transport }, { Instant.parse("2026-12-21T08:42:05Z") }).upload()
        assertEquals("failed", outcome.status)
        assertEquals("storage-full", outcome.code)
        assertFalse(outcome.retryable)
        assertEquals(0, store.cleared)
        assertEquals(1, store.failures)
        assertEquals("storage-full", store.lastFailureCode)
        assertTrue("openhybrid-auto-2026-12-20T100000Z.ohb" in transport.files)
        assertFalse(transport.files.containsKey("${meta.filename}.part"))
    }

    @Test
    fun failedMoveCleansTemporaryObjectAndDoesNotTouchKnownGood() {
        val transport = FakeTransport(
            files = mutableMapOf("openhybrid-auto-2026-12-20T100000Z.ohb" to ByteArray(10)),
            failMove = WebDavException("conflict", "destination present", 412, false),
        )
        val store = FakeStore(meta, pendingFile, config())
        val outcome = RemoteBackupUploader(store, { transport }, { Instant.parse("2026-12-21T08:42:05Z") }).upload()
        assertEquals("failed", outcome.status)
        assertEquals("conflict", outcome.code)
        assertFalse(transport.files.containsKey("${meta.filename}.part"))
        assertTrue("openhybrid-auto-2026-12-20T100000Z.ohb" in transport.files)
        assertTrue(meta.filename !in transport.files)
    }

    @Test
    fun finalSizeMismatchDeletesUnverifiedNewObjectAndRetriesLater() {
        val transport = FakeTransport(misreportFinalSize = true)
        val store = FakeStore(meta, pendingFile, config())
        val outcome = RemoteBackupUploader(store, { transport }, { Instant.parse("2026-12-20T08:42:05Z") }).upload()
        assertEquals("failed", outcome.status)
        assertEquals("verification-failed", outcome.code)
        assertTrue(outcome.retryable)
        assertFalse(transport.files.containsKey(meta.filename))
        assertFalse(transport.files.containsKey("${meta.filename}.part"))
        assertEquals(0, store.cleared)
    }

    @Test
    fun interruptedCommitIsRecognisedAfterProcessDeathButFreshNameCollisionIsRejected() {
        val finalData = pendingFile.readBytes()
        val existing = mutableMapOf(meta.filename to finalData)
        val interruptedStore = FakeStore(meta, pendingFile, config(), interrupted = true)
        val transport = FakeTransport(files = existing.toMutableMap())
        val outcome = RemoteBackupUploader(interruptedStore, { transport }, { Instant.parse("2026-12-21T08:42:05Z") }).upload()
        assertEquals("success", outcome.status)
        assertEquals(1, interruptedStore.successes)

        val freshStore = FakeStore(meta, pendingFile, config(), interrupted = false)
        val collisionTransport = FakeTransport(files = existing.toMutableMap())
        val collision = RemoteBackupUploader(freshStore, { collisionTransport }, { Instant.parse("2026-12-21T08:42:05Z") }).upload()
        assertEquals("failed", collision.status)
        assertEquals("conflict", collision.code)
        assertFalse(collision.retryable)
        assertEquals(0, freshStore.successes)
    }

    @Test
    fun stalePartialUploadIsRemovedBeforeRetryAndPruneFailureIsOnlyAWarning() {
        val oldDeletion = "openhybrid-auto-2026-11-01T100000Z.ohb"
        val transport = FakeTransport(
            files = mutableMapOf(
                "${meta.filename}.part" to ByteArray(3),
                oldDeletion to ByteArray(10),
            ),
            failDeleteNames = setOf(oldDeletion),
        )
        val store = FakeStore(meta, pendingFile, config(RemoteBackupSafe.RetentionSettings(1, 1, 1)))
        val outcome = RemoteBackupUploader(store, { transport }, { Instant.parse("2026-12-21T08:42:05Z") }).upload()
        assertEquals("success", outcome.status)
        assertTrue(outcome.pruneWarning)
        assertTrue(transport.files.containsKey(meta.filename))
        assertFalse(transport.files.containsKey("${meta.filename}.part"))
        assertTrue(transport.files.containsKey(oldDeletion))
    }
}
