package org.hearthold.app

import org.junit.Assert.*
import org.junit.Test

class LinkTest {
    private val print = "A".repeat(42) + "_"

    @Test fun reads() {
        val l = Link.parse(" https://192.168.1.20:8444/home/#ABCDE-23456.$print\n")!!
        assertEquals("https://192.168.1.20:8444", l.origin)
        assertEquals("192.168.1.20", l.host)
        assertEquals("ABCDE-23456", l.code)
        assertEquals(print, l.fingerprint)
        val d = Link.parse("https://Hearthold.example.org/home/#ABCDE-23456")!!
        assertEquals("https://hearthold.example.org", d.origin)
        assertNull(d.fingerprint)
    }

    @Test fun refuses() {
        for (s in listOf("", "hello", "http://192.168.1.20:8444/home/#ABCDE-23456.$print", "https://192.168.1.20:8444/home/", "https://192.168.1.20:8444/#ABCDE-23456",
            "https://a@192.168.1.20/home/#ABCDE-23456", "https://192.168.1.20/home/?x=1#ABCDE-23456", "https://192.168.1.20/home/#ABCDE-23456.${print}A",
            "https://192.168.1.20/home/#ABCDE-23456.short", "javascript:alert(1)", "https:///home/#ABCDE-23456")) assertNull(s, Link.parse(s))
    }

    @Test fun localAddresses() {
        for (h in listOf("192.168.1.20", "10.0.0.2", "hearthold.local", "box", "[fd00::1]")) assertTrue(h, Link.isLocal(h))
        assertFalse(Link.isLocal("hearthold.example.org"))
    }
}
