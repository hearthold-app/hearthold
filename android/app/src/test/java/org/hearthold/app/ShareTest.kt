package org.hearthold.app

import org.junit.Assert.*
import org.junit.Test

class ShareTest {
    @Test fun ourOwnContentIsNeverShared() {
        val us = "org.hearthold.app"
        for (a in listOf(us, "$us.files", "0@$us", "0@$us.files", "10@0@$us.files", null, "", "0@")) assertTrue("$a", isOwn(a, us))
        for (a in listOf("media", "0@media", "com.android.providers.downloads.documents", "org.hearthold.application")) assertFalse(a, isOwn(a, us))
    }
}
