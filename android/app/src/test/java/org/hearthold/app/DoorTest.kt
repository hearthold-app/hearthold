package org.hearthold.app

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DoorTest {
    private var time = 5_000L
    private val door = Door { time }

    @Test fun `locked at first, even just after the phone started`() { door.enter(); assertFalse(door.open) }

    @Test fun `a short absence keeps it open, a long one locks`() {
        door.enter(); door.unlock(); door.leave()
        time += Door.AWAY; door.enter(); assertTrue(door.open)
        door.leave(); time += Door.AWAY + 1; door.enter(); assertFalse(door.open)
    }

    @Test fun `a paper read for an hour is not an absence`() {
        door.enter(); door.unlock()
        door.enter(); door.leave()          // the paper comes, the first screen goes
        time += 3_600_000
        door.enter(); door.leave()          // back
        assertTrue(door.open)
        door.leave(); time += Door.AWAY + 1; door.enter(); assertFalse(door.open)
    }

    @Test fun `coming back without being recognised does not open`() {
        door.enter(); door.leave(); door.enter(); assertFalse(door.open)
    }
}
