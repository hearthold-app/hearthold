package org.hearthold.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import java.io.ByteArrayInputStream
import java.util.concurrent.Executors

/** /home/ of the box, and nothing else: the screens are the ones of the server. No bar is added here. */
class MainActivity : Activity() {
    private var box: Box? = null
    private var web: WebView? = null
    private lateinit var frame: FrameLayout
    private val worker = Executors.newSingleThreadExecutor()
    private var verified: ByteArray? = null   // the certificate of the box, checked by BoxTls; main thread only
    private var files: ValueCallback<Array<Uri>>? = null
    private var camera: PermissionRequest? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if (state == null) PaperActivity.sweep(this)
        frame = FrameLayout(this).apply { respectSystemBars() }
        setContentView(frame)
    }

    /** The WebView writes its cookies late: closed before that, the phone would have lost its right on the box. */
    override fun onPause() { CookieManager.getInstance().flush(); super.onPause() }

    override fun onStart() {
        super.onStart()
        val now = Box.load(this)
        if (now == null) { startActivity(Intent(this, PairActivity::class.java)); finish(); return }
        Notices.again(this)
        if (web == null || intent.getBooleanExtra(PAIRED, false)) { intent.removeExtra(PAIRED); show(now) }
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent) }

    @SuppressLint("SetJavaScriptEnabled")   // the page is the one of the box, and only it
    private fun show(b: Box) {
        frame.removeAllViews()
        web?.destroy()
        box = b
        verified = null
        val view = WebView(this)
        view.settings.run {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            setGeolocationEnabled(false)
            setSupportMultipleWindows(false)
            userAgentString += " HeartholdApp/${packageManager.getPackageInfo(packageName, 0).versionName}"   // the page offers what only the application does
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, false)
        view.webViewClient = Client(b)
        view.webChromeClient = Chrome(b)
        web = view
        frame.addView(view, ViewGroup.LayoutParams(-1, -1))
        view.loadUrl(b.home)
    }

    /** Posted: a WebView is not destroyed from inside one of its own calls. */
    private fun message(view: WebView, text: Int) = frame.post {
        if (view !== web) return@post
        frame.removeAllViews()
        view.destroy()
        web = null
        frame.addView(messageView(text, R.string.retry) { box?.let(::show) })
    }

    /** After a tap in the page. The permission first, then the box. */
    private fun notices() {
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), NOTICES)
            return
        }
        if (!Notices.on(this)) { ask(R.string.notices_on, Notices::start); return }
        AlertDialog.Builder(this).setTitle(R.string.notices).setMessage(R.string.notices_on)
            .setPositiveButton(R.string.notices_keep) { _, _ -> ask(R.string.notices_on, Notices::start) }   // said again to the box, which may have forgotten
            .setNegativeButton(R.string.notices_stop) { _, _ -> ask(R.string.notices_off, Notices::end) }.show()
    }

    private fun ask(done: Int, what: (Context, Box) -> Boolean) {
        val b = box ?: return
        val app = applicationContext
        worker.execute {
            val ok = try { what(app, b) } catch (_: Exception) { false }
            runOnUiThread { if (b === box) { tell(if (ok) done else R.string.notices_failed); web?.reload() } }
        }
    }

    private fun tell(what: Int) = Toast.makeText(this, what, Toast.LENGTH_LONG).show()

    private fun same(b: Box, u: Uri) = "${u.scheme}://${u.encodedAuthority}" == b.origin

    private inner class Client(val b: Box) : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, r: WebResourceRequest): Boolean {
            if (same(b, r.url) && r.url.path == "/home/app/notifications") { if (r.hasGesture() && r.isForMainFrame) notices(); return true }
            if (same(b, r.url) && r.url.path == "/home/app/pair") { if (r.hasGesture() && r.isForMainFrame) startActivity(Intent(this@MainActivity, PairActivity::class.java)); return true }
            if (same(b, r.url) && r.url.path == "/home/paper-file") {
                val id = paperId(r.url.encodedQuery)
                if (id != null && r.hasGesture() && r.isForMainFrame) startActivity(PaperActivity.of(this@MainActivity, id))
                return true
            }
            if (same(b, r.url) && r.url.path.orEmpty().startsWith("/home/")) return false
            // Paperless and the others: in the browser, never here. Only after a tap: a page opens nothing by itself.
            if (r.hasGesture() && (r.url.scheme == "https" || r.url.scheme == "http")) {
                try { startActivity(Intent(Intent.ACTION_VIEW, r.url).addCategory(Intent.CATEGORY_BROWSABLE)) } catch (_: ActivityNotFoundException) { }
            }
            return true
        }

        override fun shouldInterceptRequest(view: WebView, r: WebResourceRequest): WebResourceResponse? =
            if (same(b, r.url) || r.url.scheme == "blob" || r.url.scheme == "data") null
            else WebResourceResponse("text/plain", "utf-8", 403, "Refused", emptyMap(), ByteArrayInputStream(ByteArray(0)))

        /** The WebView does not know the authority of the box, and gives the last certificate only. The whole chain is checked by a
         *  connection of ours, and the page goes on when it showed that very certificate. Anything else is refused, without a way round. */
        override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
            val seen = error.certificate.x509Certificate?.encoded
            if (!b.local || seen == null || error.primaryError != SslError.SSL_UNTRUSTED || !same(b, Uri.parse(error.url))) {
                handler.cancel()
                message(view, R.string.page_refused)
                return
            }
            if (seen.contentEquals(verified)) { handler.proceed(); return }
            worker.execute {
                var offline = false
                val ours = try { b.tls.leaf() } catch (_: javax.net.ssl.SSLException) { null } catch (_: Exception) { offline = true; null }
                runOnUiThread {
                    if (view !== web) { handler.cancel(); return@runOnUiThread }
                    verified = ours
                    if (seen.contentEquals(ours)) handler.proceed()
                    else { handler.cancel(); message(view, if (offline) R.string.unreachable else R.string.page_refused) }
                }
            }
        }

        /** What draws the page is gone, taken down by a paper perhaps: it is the same one for both screens. Back on this screen, the page is loaded again. */
        override fun onRenderProcessGone(view: WebView, d: RenderProcessGoneDetail): Boolean { message(view, R.string.page_stopped); return true }

        override fun onPageFinished(view: WebView, url: String) = CookieManager.getInstance().flush()

        override fun onReceivedError(view: WebView, r: WebResourceRequest, e: WebResourceError) {
            if (r.isForMainFrame && e.errorCode != ERROR_FAILED_SSL_HANDSHAKE) message(view, R.string.unreachable)
        }
    }

    private inner class Chrome(val b: Box) : WebChromeClient() {
        override fun onPermissionRequest(r: PermissionRequest) {
            val wanted = arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
            if ("${r.origin.scheme}://${r.origin.encodedAuthority}" != b.origin || !r.resources.contentEquals(wanted)) r.deny()
            else if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) r.grant(wanted)
            else { camera?.deny(); camera = r; requestPermissions(arrayOf(Manifest.permission.CAMERA), CAMERA) }
        }

        override fun onShowFileChooser(view: WebView, done: ValueCallback<Array<Uri>>, p: FileChooserParams): Boolean {
            files?.onReceiveValue(null)
            files = done
            val many = p.mode == FileChooserParams.MODE_OPEN_MULTIPLE
            return try {
                @Suppress("DEPRECATION") startActivityForResult(p.createIntent().putExtra(Intent.EXTRA_ALLOW_MULTIPLE, many), FILES)
                true
            } catch (_: ActivityNotFoundException) { files = null; false }
        }
    }

    override fun onRequestPermissionsResult(asked: Int, names: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(asked, names, results)
        if (asked == NOTICES && results.isNotEmpty()) { if (results[0] == PackageManager.PERMISSION_GRANTED) notices() else tell(R.string.notices_refused) }
        if (asked != CAMERA) return
        val r = camera ?: return
        camera = null
        if (results.firstOrNull() == PackageManager.PERMISSION_GRANTED) r.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else r.deny()
    }

    @Deprecated("The replacement needs another kind of activity")
    override fun onActivityResult(asked: Int, result: Int, data: Intent?) {
        @Suppress("DEPRECATION") super.onActivityResult(asked, result, data)
        if (asked != FILES) return
        val many = data?.clipData?.let { c -> Array(c.itemCount) { c.getItemAt(it).uri } }
        val given = if (result == RESULT_OK) many ?: WebChromeClient.FileChooserParams.parseResult(result, data) else null
        files?.onReceiveValue(given?.filter { isLent(it, packageName) }?.toTypedArray()?.ifEmpty { null })   // the chooser is another application
        files = null
    }

    override fun onDestroy() {
        worker.shutdownNow()
        web?.destroy()
        web = null
        super.onDestroy()
    }

    companion object {
        const val PAIRED = "paired"
        private const val FILES = 1
        private const val CAMERA = 2
        private const val NOTICES = 3
    }
}
