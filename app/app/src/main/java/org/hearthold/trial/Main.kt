package org.hearthold.trial

import android.app.Activity
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.net.http.SslError
import android.os.Bundle
import android.os.SystemClock
import android.util.Base64
import android.util.Log
import android.webkit.HttpAuthHandler
import android.webkit.SslErrorHandler
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.ProxyConfig
import androidx.webkit.ProxyController
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Socket
import java.security.KeyStore
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocket
import javax.net.ssl.TrustManagerFactory
import kotlin.concurrent.thread
import org.hearthold.tunnel.Link
import org.hearthold.tunnel.Tunnel

fun say(s: String) { Log.i("TRIAL", s) }
val NAMES = listOf("own", "box", "endpoint", "address", "target", "cert")

/** What the QR code would give. */
class Given(c: Context) {
    private val p = c.getSharedPreferences("given", Context.MODE_PRIVATE)
    operator fun get(k: String): String = p.getString(k, "")!!
    val home get() = "https://${get("target")}/home/"
    val cert get() = CertificateFactory.getInstance("X.509").generateCertificate(Base64.decode(get("cert"), Base64.DEFAULT).inputStream()) as X509Certificate
    fun open(): Link = Tunnel.open(get("own"), get("box"), get("endpoint"), get("address"), get("target"))

    /** A request of the application itself, as for the notifications. */
    fun ask(t: Link): Int {
        val ks = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null); setCertificateEntry("box", cert) }
        val tm = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(ks) }
        // HttpsURLConnection keeps the password of the proxy for itself (« Failed to authenticate with proxy »): the way through is asked here, then TLS as usual.
        val (host, port) = get("target").split(":")
        return Socket().use { s ->
            s.soTimeout = 15000
            s.connect(InetSocketAddress("127.0.0.1", t.port().toInt()), 15000)
            val pass = Base64.encodeToString("app:${t.password()}".toByteArray(), Base64.NO_WRAP)
            s.getOutputStream().write("CONNECT $host:$port HTTP/1.1\r\nHost: $host:$port\r\nProxy-Authorization: Basic $pass\r\n\r\n".toByteArray())
            val way = StringBuilder()
            while (!way.endsWith("\r\n\r\n")) { val b = s.getInputStream().read(); if (b < 0 || way.length > 4096) throw IOException("no way through the tunnel"); way.append(b.toChar()) }
            if (way.split(" ").getOrNull(1) != "200") throw IOException("the tunnel refused: ${way.lines().first()}")
            val tls = SSLContext.getInstance("TLS").apply { init(null, tm.trustManagers, null) }.socketFactory.createSocket(s, host, port.toInt(), true) as SSLSocket
            tls.sslParameters = tls.sslParameters.apply { endpointIdentificationAlgorithm = "HTTPS" } // the name is checked too, not only the authority
            tls.outputStream.write("GET /home/ HTTP/1.1\r\nHost: $host:$port\r\nConnection: close\r\n\r\n".toByteArray())
            tls.inputStream.bufferedReader().readLine()?.split(" ")?.getOrNull(1)?.toIntOrNull() ?: throw IOException("no answer")
        }
    }
}

/**
 * One tunnel at a time for a key: WireGuard answers the last one that opened, and the other one goes silent. The page and the check in the
 * background live in the same process: they share it. Closed when nobody needs it any more.
 */
object Shared {
    private var link: Link? = null
    private var users = 0
    @Synchronized fun take(g: Given): Link { val l = link ?: g.open().also { link = it }; users++; return l }
    @Synchronized fun leave() { if (--users == 0) { link?.close(); link = null } }
}

class Main : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        intent.getStringExtra("own")?.let { getSharedPreferences("given", MODE_PRIVATE).edit().apply { NAMES.forEach { putString(it, intent.getStringExtra(it)) } }.commit() }
        getSystemService(JobScheduler::class.java).schedule(JobInfo.Builder(1, ComponentName(this, Background::class.java)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(12 * 3600_000L).build())
        say("webview ${WebViewCompat.getCurrentWebViewPackage(this)?.versionName} proxy ${WebViewFeature.isFeatureSupported(WebViewFeature.PROXY_OVERRIDE)}")
        val g = Given(this)
        thread {
            val at = SystemClock.elapsedRealtime()
            try {
                val t = Shared.take(g)
                say("tunnel open in ${SystemClock.elapsedRealtime() - at} ms")
                try { say("own request ${g.ask(t)} after ${SystemClock.elapsedRealtime() - at} ms") } catch (e: Exception) { say("own request failed: $e") }
                runOnUiThread { page(g, t) }
            } catch (e: Exception) { say("tunnel failed: $e") }
        }
    }

    private fun page(g: Given, t: Link) {
        val at = SystemClock.elapsedRealtime()
        val rules = ProxyConfig.Builder().addProxyRule("http://127.0.0.1:${t.port()}").removeImplicitRules().build()
        ProxyController.getInstance().setProxyOverride(rules, mainExecutor) {
            val w = WebView(this)
            w.settings.javaScriptEnabled = true
            w.webViewClient = object : WebViewClient() {
                override fun onReceivedHttpAuthRequest(v: WebView, h: HttpAuthHandler, host: String, realm: String) { say("password asked by $host realm $realm"); if (realm == "tunnel" && host.startsWith("127.0.0.1")) h.proceed("app", t.password()) else h.cancel() }
                override fun onReceivedSslError(v: WebView, h: SslErrorHandler, e: SslError) { if (e.certificate.x509Certificate?.encoded.contentEquals(g.cert.encoded)) h.proceed() else { say("certificate refused"); h.cancel() } }
                override fun onReceivedError(v: WebView, r: WebResourceRequest, e: WebResourceError) { say("page failed: ${e.errorCode} ${e.description}") }
            }
            w.webChromeClient = object : WebChromeClient() { override fun onReceivedTitle(v: WebView, title: String) { say("page title « $title » after ${SystemClock.elapsedRealtime() - at} ms") } }
            setContentView(w)
            w.loadUrl(g.home)
        }
    }
}

/** The message of the day: the tunnel is opened for one request, then closed. */
class Background : JobService() {
    override fun onStartJob(p: JobParameters): Boolean {
        thread {
            val at = SystemClock.elapsedRealtime()
            try { val g = Given(this); val t = Shared.take(g); try { say("background request ${g.ask(t)} after ${SystemClock.elapsedRealtime() - at} ms") } finally { Shared.leave() } } catch (e: Exception) { say("background failed: $e") }
            jobFinished(p, false)
        }
        return true
    }
    override fun onStopJob(p: JobParameters) = false
}
