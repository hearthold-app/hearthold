package org.hearthold.app

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Bundle
import android.os.IBinder
import android.os.Parcel
import android.os.ParcelFileDescriptor
import android.text.Html
import android.view.Gravity
import android.view.ViewGroup
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.InterruptedIOException
import java.util.UUID
import java.util.concurrent.Executors

/** The number in the address of a paper of the page, « paper-file?id=12 ». */
internal fun paperId(query: String?): String? = Regex("id=([1-9][0-9]{0,9})").matchEntire(query.orEmpty())?.groupValues?.get(1)

/** All of it, or null when it is longer than [most]. */
internal fun InputStream.upTo(most: Int): ByteArray? {
    val all = ByteArrayOutputStream()
    val part = ByteArray(64 shl 10)
    while (true) {
        val n = read(part)
        if (n < 0) return all.toByteArray()
        if (Thread.interrupted()) throw InterruptedIOException()   // the screen was closed
        if (all.size() + n > most) return null
        all.write(part, 0, n)
    }
}

/** One paper, read here: the WebView shows no PDF, and the browser has no right on the box. No other application gets it. */
class PaperActivity : Activity() {
    private lateinit var frame: FrameLayout
    private val worker = Executors.newSingleThreadExecutor()
    private var web: WebView? = null
    private var reader: Reader? = null   // main thread only

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        frame = FrameLayout(this).apply { respectSystemBars() }
        setContentView(frame)
        val id = intent.getStringExtra(ID)
        val box = Box.load(this)
        if (id == null || box?.cookie() == null) { finish(); return }
        open(box, id)
    }

    private fun open(box: Box, id: String) {
        stop()
        frame.addView(column(text(getString(R.string.paper_opening)), button(R.string.cancel) { finish() }))
        val failed = { why: Int -> runOnUiThread { if (!isDestroyed) { stop(); frame.addView(messageView(why, R.string.retry) { open(box, id) }) } } }
        worker.execute {
            try {
                when (val got = fetch(box, id)) {
                    is Image -> runOnUiThread { show(1, listOf(null), got.type, { open(box, id) }) { got.bytes } }
                    is Pdf -> runOnUiThread {
                        if (isDestroyed) got.fd.close()
                        else {
                            val r = Reader(got.fd, { r -> runOnUiThread { if (r === reader) lost { open(box, id) } } }) { r, count, sizes ->
                                runOnUiThread { if (r === reader) show(count, sizes, "image/jpeg", { open(box, id) }, r::page) }
                            }
                            reader = r
                            if (!r.bound) failed(R.string.paper_failed)
                        }
                    }
                }
            } catch (_: IOException) { failed(R.string.unreachable) } catch (_: Exception) { failed(R.string.paper_failed) }
        }
    }

    /** The process that reads is gone: before the first page, nothing to show; after it, the pages already there stay. */
    private fun lost(again: () -> Unit) {
        if (isDestroyed) return
        if (web == null) { stop(); frame.addView(messageView(R.string.paper_failed, R.string.retry, again)); return }
        reader?.close()
        reader = null
        frame.addView(column(text(getString(R.string.paper_cut)), button(R.string.retry, again)).apply { setBackgroundColor(getColor(android.R.color.background_light)) },
            FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM))
    }

    private sealed interface Got
    private class Image(val bytes: ByteArray, val type: String) : Got
    private class Pdf(val fd: ParcelFileDescriptor) : Got

    private fun fetch(box: Box, id: String): Got {
        val con = box.tls.open("/home/paper-file?id=$id")
        try {
            con.setRequestProperty("Cookie", box.cookie())
            check(con.responseCode == 200)
            val type = con.contentType.orEmpty().substringBefore(';').trim()
            if (type != "application/pdf") { check(type.startsWith("image/")); return Image(checkNotNull(con.inputStream.use { it.upTo(IMAGE) }), type) }
            val at = File.createTempFile(TEMP, null, cacheDir)
            try {
                val fd = ParcelFileDescriptor.open(at, ParcelFileDescriptor.MODE_READ_ONLY)
                try {
                    at.outputStream().use { to ->
                        at.delete()   // before anything is in it: it lives as long as its descriptors
                        con.inputStream.use { from ->
                            val part = ByteArray(64 shl 10)
                            var size = 0L
                            while (true) {
                                val n = from.read(part)
                                if (n < 0) break
                                if (Thread.interrupted()) throw InterruptedIOException()   // the screen was closed
                                size += n
                                check(size <= PDF)
                                to.write(part, 0, n)
                            }
                        }
                    }
                    return Pdf(fd)
                } catch (e: Exception) { fd.close(); throw e }
            } finally { at.delete() }
        } finally { con.disconnect() }
    }

    /** The isolated process that reads one PDF. It ends with [close], even in the middle of a page. What it says is not trusted. */
    private inner class Reader(private val fd: ParcelFileDescriptor, private val failed: (Reader) -> Unit, private val ready: (Reader, Int, List<Pair<Int, Int>>) -> Unit) : ServiceConnection {
        @Volatile private var door: IBinder? = null
        private val calls = Executors.newSingleThreadExecutor()
        private var closed = false   // main thread only

        val bound = bindIsolatedService(Intent(this@PaperActivity, PdfService::class.java), Context.BIND_AUTO_CREATE, "p" + UUID.randomUUID().toString().replace("-", ""), calls, this)

        override fun onServiceConnected(name: ComponentName, binder: IBinder) {
            if (door != null) return failed(this)   // it stopped and came back, without the paper
            door = binder
            val data = Parcel.obtain()
            val reply = Parcel.obtain()
            try {
                data.writeFileDescriptor(fd.fileDescriptor)
                binder.transact(PdfService.OPEN, data, reply, 0)
                val count = reply.readInt()
                val s = reply.createIntArray() ?: IntArray(0)
                val sizes = s.toList().chunked(2).filter { it.size == 2 }.take(PdfService.MOST).map { it[0] to it[1] }
                if (sizes.isEmpty()) failed(this) else ready(this, count, sizes)
            } catch (_: Exception) { failed(this) } finally { data.recycle(); reply.recycle(); fd.close() }
        }

        override fun onServiceDisconnected(name: ComponentName) = failed(this)

        /** Called by the WebView, on threads of its own: nothing may be thrown there. */
        fun page(n: Int): ByteArray? = try {
            val (from, to) = ParcelFileDescriptor.createPipe()
            ParcelFileDescriptor.AutoCloseInputStream(from).use { image ->
                val data = Parcel.obtain()
                try {
                    data.writeInt(n)
                    data.writeFileDescriptor(to.fileDescriptor)
                    door?.transact(PdfService.PAGE, data, null, IBinder.FLAG_ONEWAY)
                } finally { data.recycle(); to.close() }
                image.upTo(IMAGE)?.takeIf { it.isNotEmpty() }
            }
        } catch (_: Exception) { null }

        fun close() {
            if (closed) return
            closed = true
            unbindService(this)
            calls.shutdown()
            fd.close()
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun show(count: Int, sizes: List<Pair<Int, Int>?>, type: String, again: () -> Unit, page: (Int) -> ByteArray?) {
        if (isDestroyed) return
        val view = WebView(this)
        view.settings.run {
            javaScriptEnabled = true   // no script here, and none may run: without this, the pages are all drawn at once
            allowFileAccess = false
            allowContentAccess = false
            builtInZoomControls = true
            displayZoomControls = false
            useWideViewPort = true
        }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, r: WebResourceRequest) = true
            /** An image too large, or made to break what draws it. Without this, Android closes the whole application. */
            override fun onRenderProcessGone(view: WebView, d: RenderProcessGoneDetail): Boolean {
                frame.post { if (view === web && !isDestroyed) { stop(); frame.addView(messageView(R.string.paper_failed, R.string.retry, again)) } }
                return true
            }
            override fun shouldInterceptRequest(view: WebView, r: WebResourceRequest): WebResourceResponse? {
                if (r.isForMainFrame && r.url.scheme == "data") return null   // the page made below: it is asked here too
                val n = r.url.lastPathSegment?.toIntOrNull()
                val image = if (r.url.host == HOST && n != null && n in sizes.indices) page(n) else null
                return if (image != null) WebResourceResponse(type, null, ByteArrayInputStream(image))
                else WebResourceResponse("text/plain", "utf-8", 404, "Nothing", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
        }
        web = view
        frame.removeAllViews()
        frame.addView(view, ViewGroup.LayoutParams(-1, -1))
        val unseen = Html.escapeHtml(getString(R.string.paper_failed)).replace("\"", "&quot;")   // an image the WebView refuses, too large for instance: said in its place
        val pages = sizes.withIndex().joinToString("") { (i, s) -> "<img loading=lazy alt=\"${if (s == null) unseen else i + 1}\" src=\"$i\"${s?.let { " width=${it.first} height=${it.second}" }.orEmpty()}>" }
        val more = if (count > sizes.size) "<p>${getString(R.string.paper_long, sizes.size, count)}</p>" else ""
        view.loadDataWithBaseURL("https://$HOST/", "<!doctype html><meta http-equiv=Content-Security-Policy content=\"default-src 'none'; img-src https://$HOST; style-src 'unsafe-inline'\">" +
            "<meta name=viewport content=\"width=device-width,initial-scale=1,maximum-scale=6\">" +
            "<style>body{margin:0;background:#888}img{display:block;width:100%;height:auto;margin-bottom:6px;background:#fff}p{margin:0;padding:1rem;background:#fff;font:1rem sans-serif}</style>$pages$more", "text/html", "utf-8", null)
    }

    private fun stop() {
        frame.removeAllViews()
        web?.destroy()
        web = null
        reader?.close()
        reader = null
    }

    override fun onDestroy() {
        stop()
        worker.shutdownNow()
        super.onDestroy()
    }

    companion object {
        private const val ID = "id"
        private const val HOST = "paper.invalid"
        private const val TEMP = "paper"
        private const val PDF = 100L shl 20
        private const val IMAGE = 30 shl 20
        fun of(c: Context, id: String) = Intent(c, PaperActivity::class.java).putExtra(ID, id)

        /** When the application starts: left by one that was killed at the wrong moment, and empty. */
        fun sweep(c: Context) { c.cacheDir.listFiles { f -> f.name.startsWith(TEMP) && f.name.endsWith(".tmp") }?.forEach { it.delete() } }
    }
}
