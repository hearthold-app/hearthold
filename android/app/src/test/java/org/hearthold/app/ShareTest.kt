package org.hearthold.app

import org.junit.Assert.*
import org.junit.Test

class ShareTest {
    @Test fun ourOwnContentIsNeverShared() {
        val us = "org.hearthold.app"
        for (a in listOf(us, "$us.files", "0@$us", "0@$us.files", "10@0@$us.files", null, "", "0@")) assertTrue("$a", isOwn(a, us))
        for (a in listOf("media", "0@media", "com.android.providers.downloads.documents", "org.hearthold.application")) assertFalse(a, isOwn(a, us))
    }

    @Test fun aNameIsOneShortLine() {
        assertEquals("document", shortName(null)); assertEquals("document", shortName(" \n "))
        assertEquals("a b.pdf", shortName("a\nb.pdf")); assertEquals("fdp.exe", shortName("\u202Efdp.exe"))
        assertEquals(150, shortName("x".repeat(100_000)).length)
    }
}
