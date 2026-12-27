package org.hearthold.app

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.View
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
    private lateinit var frame: Bars

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        frame = Bars(this).apply { sky = getColor(R.color.sky1) }
        setContentView(frame)
        val box = Box.load(this)
        if (box?.cookie() == null) { say(R.string.share_unpaired); return }
        val files = shared()
        if (files.isEmpty()) { finish(); return }
        if (files.size > MOST) { say(R.string.share_most); return }   // never a part of them without saying so
        val ask = resources.getQuantityString(R.plurals.share_ask, files.size, files.size)
        fill(title(ask), quiet(R.string.cancel) { finish() })
        thread {   // the other application may take its time to answer
            val names = files.map { name(it) }
            runOnUiThread {
                if (!isFinishing) fill(title(ask), *names.map { text(it, 17f, 700) }.toTypedArray(), text(getString(R.string.share_where), color = R.color.soft),
                    button(R.string.send) { send(box, files, names) }.apply { filterTouchesWhenObscured = true },   // not through a window laid over it
                    quiet(R.string.cancel) { finish() })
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

    private fun fill(vararg views: View): HouseLayout {
        frame.removeAllViews()
        return houseWith(*views).also { frame.addView(it) }
    }

    private fun say(what: Int) = fill(text(getString(what), 20f, 750), button(R.string.close) { finish() })

    private fun send(box: Box, files: List<Uri>, names: List<String>) {
        val page = fill(title(resources.getQuantityString(R.plurals.sending, files.size)).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE },
            waiting(), *names.map { text(it, color = R.color.soft) }.toTypedArray())
        page.light(1f)
        thread {
            when (try { mayDeposit(box) } catch (_: Exception) { null }) {
                null -> runOnUiThread {
                    if (!HomeNetwork.refused(this)) fill(text(getString(R.string.unreachable), 20f, 750), button(R.string.retry) { send(box, files, names) }, quiet(R.string.close) { finish() })
                    else { again = { send(box, files, names) }; blocked() }
                }
                false -> runOnUiThread { say(R.string.share_denied) }
                true -> {
                    val ends = files.mapIndexed { i, u -> try { upload(box, u, names[i]) } catch (_: Exception) { R.string.failed } }
                    runOnUiThread { if (!isDestroyed) ended(box, files, names, ends) }
                }
            }
        }
    }

    /** All of them put away, or which ones were not, why, and once more for those that may still go. */
    private fun ended(box: Box, files: List<Uri>, names: List<String>, ends: List<Int>) {
        val lost = names.zip(ends).filter { it.second != R.string.sent }
        val kept = ends.size - lost.size
        if (lost.isEmpty()) {
            val done = title(resources.getQuantityString(R.plurals.sent, kept, kept)).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
            fill(done, *names.map { text(it, 17f, 700) }.toTypedArray(), text(getString(R.string.sent_what), color = R.color.soft), button(R.string.close) { finish() })
                .run { house.lights = 1f; light(2f) }
            return
        }
        val again = ends.indices.filter { ends[it] == R.string.failed || ends[it] == R.string.too_many }
        val why = lost.joinToString("\n") { (name, end) -> "$name : ${getString(end)}" }
        fill(trouble(resources.getQuantityString(R.plurals.not_sent, lost.size, lost.size), why),
            *listOfNotNull(if (kept > 0) text(resources.getQuantityString(R.plurals.sent, kept, kept)) else null).toTypedArray(),
            *(if (again.isEmpty()) listOf(button(R.string.close) { finish() })
            else listOf(button(R.string.retry) { send(box, again.map(files::get), again.map(names::get)) }, quiet(R.string.close) { finish() })).toTypedArray())
    }

    private var again: (() -> Unit)? = null

    private fun blocked(forGood: Boolean = false) = fill(title(R.string.home_network_title), text(getString(if (forGood) R.string.home_network_settings else R.string.home_network_what)),
        button(if (forGood) R.string.settings else R.string.allow) { if (forGood) HomeNetwork.settings(this) else requestPermissions(arrayOf(HomeNetwork.PERMISSION), 1) },
        quiet(R.string.close) { finish() })

    override fun onRequestPermissionsResult(asked: Int, names: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(asked, names, results)
        if (results.isNotEmpty()) { if (HomeNetwork.refused(this)) blocked(HomeNetwork.forGood(this)) else again?.invoke() }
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
        try { (contentResolver.openInputStream(u) ?: return R.string.unreadable).use { s ->
            val part = ByteArray(64 shl 10)
            while (true) {
                val n = s.read(part)
                if (n < 0) break
                out.write(part, 0, n)
                if (out.size() > MAX) return R.string.too_big
            }
        } } catch (_: Exception) { return R.string.unreadable }   // the other application lends it no more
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
