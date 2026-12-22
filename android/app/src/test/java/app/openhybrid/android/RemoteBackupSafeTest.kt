package app.openhybrid.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

class RemoteBackupSafeTest {
    @Test
    fun configValidationRequiresHttpsAndRejectsEmbeddedSecretsAndTraversal() {
        assertEquals(
            "https://cloud.example.com/remote.php/dav/files/alice/",
            RemoteBackupSafe.validateUrl("https://cloud.example.com/remote.php/dav/files/alice"),
        )
        for (bad in listOf(
            "http://cloud.example.com/remote.php/dav/files/alice/",
            "https://user:pass@cloud.example.com/dav/",
            "https://cloud.example.com/dav/?token=x",
            "https://cloud.example.com/dav/#x",
            "https://cloud.example.com/dav/../etc/",
            "",
        )) {
            val error = runCatching { RemoteBackupSafe.validateUrl(bad) }.exceptionOrNull()
            assertTrue("expected reject for $bad", error is RemoteBackupSafe.ConfigException)
        }
        val (folder, parts) = RemoteBackupSafe.normalizeFolder(" /openHybrid/ Backups / ")
        assertEquals("openHybrid/Backups", folder)
        assertEquals(listOf("openHybrid", "Backups"), parts)
        assertTrue(runCatching { RemoteBackupSafe.normalizeFolder("openHybrid/../escape") }.isFailure)
        assertTrue(runCatching { RemoteBackupSafe.validateUsername("bad:name") }.isFailure)
        assertTrue(runCatching { RemoteBackupSafe.validateWebDavPassword("line\nbreak") }.isFailure)
        assertTrue(runCatching { RemoteBackupSafe.validateBackupPassword("short") }.isFailure)
        assertEquals("a long backup password", RemoteBackupSafe.validateBackupPassword("a long backup password"))
        val connection = RemoteBackupSafe.validateConnection(
            "https://cloud.example.com/remote.php/dav/files/alice",
            "alice",
            "app-password",
            "openHybrid",
        )
        assertEquals("cloud.example.com", connection.host)
        assertEquals("openHybrid", connection.folder)
        assertEquals(listOf("openHybrid"), connection.folderParts)
    }

    @Test
    fun filenamesAndParsingAreStrictlyBounded() {
        val whenInstant = Instant.parse("2026-12-21T08:42:00Z")
        val auto = RemoteBackupSafe.backupFilename("auto", whenInstant)
        assertEquals("openhybrid-auto-2026-12-21T084200Z.ohb", auto)
        val parsed = RemoteBackupSafe.parseRemoteName(auto)
        assertNotNull(parsed)
        assertEquals("auto", parsed!!.kind)
        assertTrue(parsed.managed)
        assertFalse(parsed.protected)
        assertEquals("2026-12-21", parsed.dateKey)
        assertEquals("2026-W52", parsed.weekKey)
        assertEquals("2026-12", parsed.monthKey)
        assertFalse(RemoteBackupSafe.parseRemoteName("openhybrid-auto-2026-02-30T084200Z.ohb") != null)
        assertNull(RemoteBackupSafe.parseRemoteName("../openhybrid-auto-2026-12-21T084200Z.ohb"))
        assertNull(RemoteBackupSafe.parseRemoteName("holiday-photo.jpg"))
        assertTrue(RemoteBackupSafe.parseRemoteName("openhybrid-protected-2026-12-21T084200Z-2.ohb")!!.protected)
    }

    @Test
    fun retentionKeepsNewestAcrossDailyWeeklyAndMonthlyPeriodsAndNeverTouchesManualOrForeignFiles() {
        val names = mutableListOf(
            "openhybrid-auto-2026-11-01T100000Z.ohb",
            "openhybrid-auto-2026-12-01T100000Z.ohb",
            "openhybrid-auto-2026-12-18T100000Z.ohb",
            "openhybrid-auto-2026-12-19T100000Z.ohb",
            "openhybrid-auto-2026-12-20T100000Z.ohb",
            "openhybrid-auto-2026-12-21T084200Z.ohb",
            "openhybrid-manual-2026-10-01T100000Z.ohb",
            "openhybrid-protected-2026-09-01T100000Z.ohb",
            "notes.txt",
            "openhybrid-auto-2026-12-21T084200Z.ohb.part",
        )
        val toDelete = RemoteBackupSafe.retentionToDelete(names, RemoteBackupSafe.RetentionSettings(daily = 2, weekly = 2, monthly = 2))
        // Keeps newest 2 days (21, 20), newest of newest 2 weeks (21, 20),
        // newest of newest 2 months (Dec 21, Nov 1).
        assertTrue("openhybrid-auto-2026-12-21T084200Z.ohb" !in toDelete)
        assertTrue("openhybrid-auto-2026-12-20T100000Z.ohb" !in toDelete)
        assertTrue("openhybrid-auto-2026-11-01T100000Z.ohb" !in toDelete)
        assertTrue("openhybrid-auto-2026-12-01T100000Z.ohb" in toDelete)
        assertTrue("openhybrid-auto-2026-12-18T100000Z.ohb" in toDelete)
        assertTrue("openhybrid-auto-2026-12-19T100000Z.ohb" in toDelete)
        assertTrue("openhybrid-manual-2026-10-01T100000Z.ohb" !in toDelete)
        assertTrue("openhybrid-protected-2026-09-01T100000Z.ohb" !in toDelete)
        assertTrue("notes.txt" !in toDelete)
        assertTrue("openhybrid-auto-2026-12-21T084200Z.ohb.part" !in toDelete)
    }

    @Test
    fun vaultEnvelopeShapeIsBoundedBeforeDecoding() {
        val valid = RemoteBackupSafe.vaultEnvelopeParts("YWJj:ZGVm")
        assertNotNull(valid)
        assertEquals("YWJj", valid!!.first)
        assertEquals("ZGVm", valid.second)
        assertNull(RemoteBackupSafe.vaultEnvelopeParts(""))
        assertNull(RemoteBackupSafe.vaultEnvelopeParts("no-colon"))
        assertNull(RemoteBackupSafe.vaultEnvelopeParts("a:"))
        assertNull(RemoteBackupSafe.vaultEnvelopeParts(":b"))
        assertNull(RemoteBackupSafe.vaultEnvelopeParts("a:b:c"))
        assertNull(RemoteBackupSafe.vaultEnvelopeParts("a".repeat(8193)))
        assertEquals(
            "a:b",
            RemoteBackupSafe.vaultEnvelopeParts("a:b", 3)?.let { "${it.first}:${it.second}" },
        )
    }

    @Test
    fun scheduleAndRetentionDefaultsAreSafe() {
        assertEquals("off", RemoteBackupSafe.normalizeSchedule(null))
        assertEquals("daily", RemoteBackupSafe.normalizeSchedule("DAILY"))
        assertEquals("weekly", RemoteBackupSafe.normalizeSchedule("weekly"))
        assertEquals("off", RemoteBackupSafe.normalizeSchedule("hourly"))
        val defaults = RemoteBackupSafe.RetentionSettings.fromJson(null)
        assertEquals(7, defaults.daily)
        assertEquals(4, defaults.weekly)
        assertEquals(12, defaults.monthly)
        val clamped = RemoteBackupSafe.RetentionSettings.normalizeRetention(0, 999, -3)
        assertEquals(7, clamped.daily)
        assertEquals(365, clamped.weekly)
        assertEquals(12, clamped.monthly)
    }
}
