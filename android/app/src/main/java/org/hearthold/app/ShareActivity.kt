package org.hearthold.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.View
import android.widget.FrameLayout
import android.widget.ScrollView
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.net.URLEncoder
import kotlin.concurrent.thread
import org.json.JSONObject

/** Is this content the one of our own application? Android reads « content://0@name » as « name », for the user 0. No name: refused too. */
internal fun isOwn(authority: String?, us: String): Boolean {
    val name = authority?.substringAfterLast('@').orEmpty()
    return name.isEmpty() || name == us || name.startsWith("$us.")
}

/** Only what another application lends: never a file of this one, which another application could name here. */
internal fun isLent(u: Uri, us: String) = u.scheme == "content" && !isOwn(u.authority, us)

/** The name another application gives: one short line. */
internal fun shortName(given: String?): String = given.orEmpty().replace(Regex("[\\p{Cntrl}\\p{Cf}\u2028\u2029]"), " ").trim().take(150).ifEmpty { "document" }

/** « Share » of Android → Paperless, with the right of this phone. Nothing is sent before a tap on « Send ». */
class ShareActivity : Activity() {
    private lateinit var frame: FrameLayout

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        frame = FrameLayout(this).apply { respectSystemBars() }
        setContentView(frame)
        val box = Box.load(this)
        if (box?.cookie() == null) { say(R.string.share_unpaired); return }
        val files = shared()
        if (files.isEmpty()) { finish(); return }
        if (files.size > MOST) { say(R.string.share_most); return }   // never a part of them without saying so
        fill(text(getString(R.string.share_ask), 22f), button(R.string.cancel) { finish() })
        thread {   // the other application may take its time to answer
            val names = files.map { name(it) }
            runOnUiThread {
                if (!isFinishing) fill(text(getString(R.string.share_ask), 22f), *names.map { text(it) }.toTypedArray(),
                    button(R.string.send) { send(box, files, names) }.apply { filterTouchesWhenObscured = true },   // not through a window laid over it
                    button(R.string.cancel) { finish() })
            }
        }
    }

    private fun shared(): List<Uri> {
        val given: List<Uri?> = if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
            if (Build.VERSION.SDK_INT >= 33) intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
            else @Suppress("DEPRECATION") intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
        } else listOf(
            if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            else @Suppress("DEPRECATION") intent.getParcelableExtra(Intent.EXTRA_STREAM))
        return given.filterNotNull().filter { isLent(it, packageName) }
    }

    private fun name(u: Uri): String = shortName(try {
        contentResolver.query(u, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    } catch (_: Exception) { null })

    private fun fill(vararg views: View) {
        frame.removeAllViews()
        frame.addView(ScrollView(this).apply { isFillViewport = true; addView(column(*views)) })
    }

    private fun say(what: Int) = fill(text(getString(what)), button(R.string.close) { finish() })

    private fun send(box: Box, files: List<Uri>, names: List<String>) {
        val lines = names.map { text("$it : ${getString(R.string.sending)}") }
        fill(*lines.toTypedArray(), button(R.string.close) { finish() })
        thread {
            when (try { mayDeposit(box) } catch (_: Exception) { null }) {
                null -> runOnUiThread { say(R.string.unreachable) }
                false -> runOnUiThread { say(R.string.share_denied) }
                true -> files.forEachIndexed { i, u ->
                    val state = try { upload(box, u, names[i]) } catch (_: Exception) { R.string.failed }
                    runOnUiThread { lines[i].text = "${names[i]} : ${getString(state)}" }
                }
            }
        }
    }

    private fun mayDeposit(box: Box): Boolean = box.tls.open("/home/data").run {
        setRequestProperty("Cookie", box.cookie())
        try {
            when (responseCode) {
                200 -> JSONObject(inputStream.bufferedReader().readText()).has("deposit")
                401 -> false
                else -> throw IOException()
            }
        } finally { disconnect() }
    }

    private fun upload(box: Box, u: Uri, name: String): Int {
        val out = ByteArrayOutputStream()
        (contentResolver.openInputStream(u) ?: return R.string.failed).use { s ->
            val part = ByteArray(64 shl 10)
            while (true) {
                val n = s.read(part)
                if (n < 0) break
                out.write(part, 0, n)
                if (out.size() > MAX) return R.string.too_big
            }
        }
        return box.tls.open("/home/deposit").run {
            requestMethod = "POST"
            doOutput = true
            readTimeout = 180_000
            setFixedLengthStreamingMode(out.size())
            setRequestProperty("Content-Type", "application/octet-stream")
            setRequestProperty("Origin", box.origin)
            setRequestProperty("Cookie", box.cookie())
            setRequestProperty("X-File-Name", URLEncoder.encode(name, "UTF-8").replace("+", "%20"))
            try {
                outputStream.use { out.writeTo(it) }
                when (responseCode) {
                    200 -> R.string.sent
                    413 -> R.string.too_big
                    415 -> R.string.type_refused
                    429 -> R.string.too_many
                    401, 403 -> R.string.share_denied
                    else -> R.string.failed
                }
            } finally { disconnect() }
        }
    }

    companion object { 
        private const val MAX = 30 shl 20   // the same limit as the server
        private const val MOST = 20
    }
}
