package org.hearthold.app

import org.junit.Assert.*
import org.junit.Test

class PaperTest {
    @Test fun onlyTheNumberOfAPaper() {
        assertEquals("12", paperId("id=12"))
        for (q in listOf(null, "", "id=", "id=0", "id=12&x=1", "id=../data", "id=12345678901", "x=1&id=2")) assertNull("$q", paperId(q))
    }

    @Test fun aLongStreamIsRefusedWhole() {
        assertEquals(10, ByteArray(10).inputStream().upTo(10)!!.size); assertNull(ByteArray(11).inputStream().upTo(10)); assertEquals(0, ByteArray(0).inputStream().upTo(10)!!.size)
    }

    @Test fun aPageNeverFillsTheMemory() {
        assertEquals(1600, pageSize(595, 842).first)
        for ((w, h) in listOf(595 to 842, 100 to 14_400, 14_400 to 100, 1 to 14_400, 14_400 to 14_400, 0 to 14_400, 0 to 0, -5 to 100, 1 to Int.MAX_VALUE, Int.MAX_VALUE to 1)) {
            val (a, b) = pageSize(w, h)
            assertTrue("$w x $h: $a x $b", a in 1..1600 && b in 1..16_384 && a.toLong() * b <= 6_000_000)
        }
    }
}
