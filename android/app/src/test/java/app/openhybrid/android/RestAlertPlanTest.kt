package app.openhybrid.android

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

/**
 * Bounded bridge parsing and late/early delivery policy for G5. The native
 * scheduler must never accept an unbounded duration, an arbitrary id or a
 * stale alarm that would announce a rest long after it ended.
 */
class RestAlertPlanTest {
    private fun payload(
        id: String = "rest-abc_123",
        endsAt: Long = 2_000_000L,
        totalSec: Int = 90,
        remainingSec: Int = 15,
        paused: Boolean = false,
        silent: Boolean = false,
    ) = """{"v":1,"id":"$id","endsAt":$endsAt,"totalSec":$totalSec,"remainingSec":$remainingSec,"paused":$paused,"silent":$silent}"""

    @Test
    fun acceptsARestoredRemainingBelowThirtySeconds() {
        val parsed = RestAlertPlan.parse(payload(remainingSec = 15))
        assertNotNull(parsed)
        assertEquals(15, parsed?.remainingSec)
        assertEquals(90, parsed?.totalSec)
    }

    @Test
    fun rejectsOutOfRangeOrMalformedValues() {
        assertNull(RestAlertPlan.parse(null))
        assertNull(RestAlertPlan.parse(""))
        assertNull(RestAlertPlan.parse("not json"))
        assertNull(RestAlertPlan.parse(payload(totalSec = 29)))
        assertNull(RestAlertPlan.parse(payload(totalSec = 601)))
        assertNull(RestAlertPlan.parse(payload(remainingSec = 601)))
        assertNull(RestAlertPlan.parse(payload(endsAt = 0)))
        assertNull(RestAlertPlan.parse(payload(id = "bad id")))
        assertNull(RestAlertPlan.parse(payload(id = "x".repeat(65))))
    }

    @Test
    fun rejectsDuplicateExtraAndTrailingContent() {
        assertNull(RestAlertPlan.parse(payload().replace("\"silent\":false", "\"silent\":false,\"silent\":true")))
        assertNull(RestAlertPlan.parse(payload().replace("}", ",\"extra\":1}")))
        assertNull(RestAlertPlan.parse(payload() + " trailing"))
        assertNull(RestAlertPlan.parse(payload().replace("\"paused\":false", "\"paused\":0")))
    }

    @Test
    fun acceptsConsecutiveDistinctRestIdentities() {
        val first = RestAlertPlan.parse(payload(id = "rest-one", remainingSec = 30))
        val second = RestAlertPlan.parse(payload(id = "rest-two", remainingSec = 30))
        assertEquals("rest-one", first?.id)
        assertEquals("rest-two", second?.id)
    }

    @Test
    fun deliveryIsDueInsideTheBoundedWindow() {
        val snapshot = RestAlertPlan.parse(payload(endsAt = 1_000_000L, remainingSec = 15))!!
        assertEquals(RestAlertPlan.Delivery.DUE, RestAlertPlan.delivery(1_000_000L, snapshot))
        assertEquals(RestAlertPlan.Delivery.DUE, RestAlertPlan.delivery(1_000_000L + 119_000L, snapshot))
        assertEquals(RestAlertPlan.Delivery.TOO_LATE, RestAlertPlan.delivery(1_000_000L + 121_000L, snapshot))
        assertEquals(RestAlertPlan.Delivery.EARLY, RestAlertPlan.delivery(990_000L, snapshot))
        assertEquals(RestAlertPlan.Delivery.NONE, RestAlertPlan.delivery(1_000_000L, snapshot.copy(paused = true)))
        assertEquals(RestAlertPlan.Delivery.NONE, RestAlertPlan.delivery(1_000_000L, snapshot.copy(remainingSec = 0)))
    }
}
