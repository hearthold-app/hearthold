package org.hearthold.app

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.view.ViewGroup
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import kotlin.concurrent.thread
import kotlin.math.min
import kotlin.math.sqrt

/** Pixels of a page: sharp when enlarged, without filling the memory with a very long one. */
internal fun pageSize(w: Int, h: Int): Pair<Int, Int> {
    val by = min(1600.0 / w, sqrt(6e6 / (w.toDouble() * h)))
    return (w * by).toInt().coerceAtLeast(1) to (h * by).toInt().coerceAtLeast(1)
}

/** The number in the address of a paper of the page, « paper-file?id=12 ». */
internal fun paperId(query: String?): String? = Regex("id=([1-9][0-9]{0,9})").matchEntire(query.orEmpty())?.groupValues?.get(1)

/** One paper, read here: the WebView shows no PDF, and the browser has no right on the box. No other application gets it. */
class PaperActivity : Activity() {
    private lateinit var frame: FrameLayout
    private var web: WebView? = null
    private var paper: Paper? = null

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
        frame.removeAllViews()
        frame.addView(column(text(getString(R.string.paper_opening)), button(R.string.cancel) { finish() }))
        thread {
            var failed = R.string.paper_failed
            val p = try { fetch(box, id) } catch (_: IOException) { failed = R.string.unreachable; null } catch (_: Exception) { null }
            runOnUiThread {
                if (isDestroyed) { thread { p?.close() }; return@runOnUiThread }
                if (p != null) { paper = p; show(p) }
                else { frame.removeAllViews(); frame.addView(messageView(failed, R.string.retry) { open(box, id) }) }
            }
        }
    }

    private fun fetch(box: Box, id: String): Paper {
        val con = box.tls.open("/home/paper-file?id=$id")
        val at = File.createTempFile("paper", null, cacheDir)
        try {
            con.setRequestProperty("Cookie", box.cookie())
            check(con.responseCode == 200)
            val type = con.contentType.orEmpty().substringBefore(';').trim()
            var size = 0L
            con.inputStream.use { from -> at.outputStream().use { to ->
                val part = ByteArray(64 shl 10)
                while (true) {
                    val n = from.read(part)
                    if (n < 0) break
                    size += n
                    check(size <= MAX)
                    to.write(part, 0, n)
                }
            } }
            if (type != "application/pdf") { check(type.startsWith("image/")); return Paper(null, at.readBytes(), type) }
            val fd = ParcelFileDescriptor.open(at, ParcelFileDescriptor.MODE_READ_ONLY)
            return Paper(try { PdfRenderer(fd) } catch (e: Exception) { fd.close(); throw IllegalStateException(e) }, null, type)   // damaged, or with a password
        } finally { at.delete(); con.disconnect() }   // still read through its descriptor, and gone with it
    }

    private fun show(p: Paper) {
        val view = WebView(this)
        view.settings.run {
            javaScriptEnabled = false
            allowFileAccess = false
            allowContentAccess = false
            builtInZoomControls = true
            displayZoomControls = false
            useWideViewPort = true
        }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, r: WebResourceRequest) = true
            override fun shouldInterceptRequest(view: WebView, r: WebResourceRequest): WebResourceResponse {
                val n = r.url.lastPathSegment?.toIntOrNull()
                val image = if (r.url.host == HOST && n != null) p.page(n) else null
                return if (image != null) WebResourceResponse(p.shown, null, ByteArrayInputStream(image))
                else WebResourceResponse("text/plain", "utf-8", 404, "Nothing", emptyMap(), ByteArrayInputStream(ByteArray(0)))
            }
        }
        web = view
        frame.removeAllViews()
        frame.addView(view, ViewGroup.LayoutParams(-1, -1))
        val pages = p.sizes.withIndex().joinToString("") { (i, s) -> "<img loading=lazy alt=\"${i + 1}\" src=\"$i\"${s?.let { " width=${it.first} height=${it.second}" }.orEmpty()}>" }
        view.loadDataWithBaseURL("https://$HOST/", "<!doctype html><meta name=viewport content=\"width=device-width,initial-scale=1,maximum-scale=6\">" +
            "<style>body{margin:0;background:#888}img{display:block;width:100%;height:auto;margin-bottom:6px;background:#fff}</style>$pages", "text/html", "utf-8", null)
    }

    override fun onDestroy() {
        web?.destroy()
        web = null
        paper?.let { thread { it.close() } }   // a page may be drawn at this moment
        super.onDestroy()
    }

    /** A PDF drawn page by page, or one image. PdfRenderer does one thing at a time. */
    private class Paper(private var pdf: PdfRenderer?, private val image: ByteArray?, type: String) {
        val shown = if (image != null) type else "image/jpeg"
        val sizes: List<Pair<Int, Int>?> = pdf?.let { r -> List(r.pageCount) { i -> r.openPage(i).use { pageSize(it.width, it.height) } } } ?: listOf(null)

        @Synchronized fun page(n: Int): ByteArray? {
            if (image != null) return image
            val r = pdf ?: return null
            if (n !in sizes.indices) return null
            val (w, h) = sizes[n] ?: return null
            val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            return try {
                b.eraseColor(Color.WHITE)
                r.openPage(n).use { it.render(b, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY) }
                ByteArrayOutputStream().also { b.compress(Bitmap.CompressFormat.JPEG, 88, it) }.toByteArray()
            } finally { b.recycle() }
        }

        @Synchronized fun close() { pdf?.close(); pdf = null }
    }

    companion object {
        private const val ID = "id"
        private const val HOST = "paper.invalid"
        private const val MAX = 100L shl 20
        fun of(c: Context, id: String) = Intent(c, PaperActivity::class.java).putExtra(ID, id)
    }
}
