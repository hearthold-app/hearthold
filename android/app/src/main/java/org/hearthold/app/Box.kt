package org.hearthold.app

import android.annotation.SuppressLint
import android.content.Context
import android.util.Base64
import android.webkit.CookieManager
import org.json.JSONObject

class CodeRefused : Exception()

/** The box this phone is connected to. Its address and its authority change only by connecting again. */
class Box private constructor(val origin: String, rootDer: ByteArray?) {
    val local = rootDer != null
    val tls = BoxTls(origin, rootDer?.let { BoxTls.certificate(it) })
    val home = "$origin/home/"

    fun cookie(): String? = CookieManager.getInstance().getCookie(home)

    /** /home/[name] with the right of this phone: code, body. The cookie leaves only once the box is recognised. */
    fun post(name: String, what: JSONObject): Pair<Int, String> = tls.open("/home/$name").run {
        requestMethod = "POST"
        doOutput = true
        setRequestProperty("Content-Type", "application/json")
        setRequestProperty("Origin", origin)
        setRequestProperty("Cookie", cookie().orEmpty())
        try {
            outputStream.use { it.write(what.toString().toByteArray()) }
            val code = responseCode
            code to if (code == 200) inputStream.bufferedReader().readText() else ""
        } finally { disconnect() }
    }

    companion object {
        private fun store(c: Context) = c.getSharedPreferences("box", Context.MODE_PRIVATE)

        fun load(c: Context): Box? {
            val s = store(c)
            val origin = s.getString("origin", null) ?: return null
            return Box(origin, s.getString("root", null)?.let { Base64.decode(it, Base64.NO_WRAP) })
        }

        /** Not on the main thread. The code leaves the phone only once the box is recognised. [found]: something answers, and is to be checked. */
        @SuppressLint("ApplySharedPref")   // the next screen reads it
        fun pair(c: Context, link: Link, found: () -> Unit): Box {
            val root = link.fingerprint?.let { BoxTls.root("https://${link.host}/hearthold-box-root.crt", it).encoded }
            val box = Box(link.origin, root)
            if (root != null) found()
            box.tls.leaf()
            if (root == null) found()
            val con = box.tls.open("/home/pair").apply {
                requestMethod = "POST"
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Origin", box.origin)
                setRequestProperty("User-Agent", "Hearthold (Android)")
            }
            val cookies = try {
                con.outputStream.use { it.write(JSONObject().put("code", link.code).toString().toByteArray()) }
                if (con.responseCode != 200) throw CodeRefused()
                con.headerFields.flatMap { (name, values) -> if (name.equals("Set-Cookie", true)) values else emptyList() }
            } finally { con.disconnect() }
            if (cookies.isEmpty()) throw CodeRefused()
            CookieManager.getInstance().run {
                removeAllCookies(null)
                cookies.forEach { setCookie(box.home, it) }
                flush()
            }
            Notices.stop(c)   // another connection: to be asked for again
            store(c).edit().clear().putString("origin", box.origin).putString("root", root?.let { Base64.encodeToString(it, Base64.NO_WRAP) }).commit()
            return box
        }
    }
}
