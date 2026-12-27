package org.hearthold.app

import android.app.Activity
import android.app.Instrumentation
import android.content.Context
import android.os.Bundle
import android.util.Base64
import java.io.File
import java.security.KeyStore

/** The vault of Android exists on a phone only:  ./gradlew installDebug installDebugAndroidTest
 *  adb shell am instrument -w org.hearthold.app.test/org.hearthold.app.VaultTry
 *  With a screen lock, it replaces the key of the tunnel of this phone: a phone for trials. */
class VaultTry : Instrumentation() {
    override fun onCreate(arguments: Bundle?) { super.onCreate(arguments); start() }

    override fun onStart() {
        val said = StringBuilder()
        var bad = 0
        fun ok(what: String, yes: Boolean) { said.append(if (yes) "ok - " else "FAIL - ").append(what).append('\n'); if (!yes) bad++ }
        val c = targetContext
        val prefs = c.getSharedPreferences("tunnel", Context.MODE_PRIVATE)
        try {
            if (!hasScreenLock(c)) ok("no screen lock: no key", TunnelKey.make(c) == null && TunnelKey.load(c) == null)
            else {
                val key = TunnelKey.make(c)
                ok("a key is made, and read again", key != null && key.size == 32 && key.contentEquals(TunnelKey.load(c)))
                val disk = File(c.dataDir, "shared_prefs/tunnel.xml").readText()
                ok("not in clear on the disk", key != null && !disk.contains(Base64.encodeToString(key, Base64.NO_WRAP).trimEnd('=')))
                val vault = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
                ok("the vault does not give its key out", vault.getKey("tunnel", null)?.encoded == null)
                val sealed = prefs.getString("key", null).orEmpty()
                val bytes = Base64.decode(sealed, Base64.NO_WRAP).also { it[20] = (it[20].toInt() xor 1).toByte() }
                prefs.edit().putString("key", Base64.encodeToString(bytes, Base64.NO_WRAP)).commit()
                ok("changed on the disk: refused", TunnelKey.load(c) == null)
                prefs.edit().putString("key", "AAAA").commit()
                ok("cut short: refused", TunnelKey.load(c) == null)
                prefs.edit().putString("key", sealed).commit()
                ok("put back: read", key.contentEquals(TunnelKey.load(c)))
                vault.deleteEntry("tunnel")
                ok("the files alone, as on another phone: refused", TunnelKey.load(c) == null)
                ok("made again: another one", TunnelKey.make(c)?.contentEquals(key) == false)
                TunnelKey.forget(c)
                ok("forgotten: nothing left", TunnelKey.load(c) == null && !vault.containsAlias("tunnel"))
            }
        } catch (e: Exception) { ok(e.toString(), false) }
        said.append(if (bad == 0) "all good" else "$bad failed")
        finish(if (bad == 0) Activity.RESULT_OK else Activity.RESULT_CANCELED, Bundle().apply { putString("stream", "\n$said\n") })
    }
}
