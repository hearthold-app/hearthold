package org.hearthold.app

import android.annotation.SuppressLint
import java.io.ByteArrayInputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyStore
import java.security.MessageDigest
import java.security.SecureRandom
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.Base64
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.TrustManager
import javax.net.ssl.TrustManagerFactory
import javax.net.ssl.X509TrustManager

/** What answers is not the box of the QR code. */
class NotTheBox(why: String) : Exception(why)

/** The connection to one box. [root]: its authority, the only one accepted; null: a public domain, the authorities of the phone. */
class BoxTls(val origin: String, root: X509Certificate?) {
    val host: String = URL(origin).host
    private val factory = root?.let { r ->
        val only = KeyStore.getInstance(KeyStore.getDefaultType()).apply { load(null); setCertificateEntry("box", r) }
        val trust = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()).apply { init(only) }
        SSLContext.getInstance("TLS").apply { init(null, trust.trustManagers, null) }.socketFactory
    }

    /** Chain, dates and name are checked by the platform; the name is the one of [origin], and no redirection leaves it. */
    fun open(path: String): HttpsURLConnection = (URL(origin + path).openConnection() as HttpsURLConnection).apply {
        factory?.let { sslSocketFactory = it }
        instanceFollowRedirects = false
        connectTimeout = 10_000
        readTimeout = 30_000
    }

    /** The certificate the box shows now, after a full check. Throws when it is not the box. */
    fun leaf(): ByteArray = open("/home/").run {
        requestMethod = "HEAD"
        useCaches = false
        try { connect(); serverCertificates[0].encoded } finally { disconnect() }
    }

    companion object {
        private const val MAX = 16 shl 10

        fun fingerprint(der: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(der))

        fun certificate(bytes: ByteArray) = CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(bytes)) as X509Certificate

        /** The authority of the box, downloaded from a server not known yet, hence kept only when it is the one of the QR code. */
        fun root(url: String, fingerprint: String): X509Certificate {
            val c = URL(url).openConnection() as HttpsURLConnection
            c.sslSocketFactory = SSLContext.getInstance("TLS").apply { init(null, arrayOf<TrustManager>(Anyone), SecureRandom()) }.socketFactory
            c.setHostnameVerifier { _, _ -> true }
            c.instanceFollowRedirects = false
            c.connectTimeout = 10_000
            c.readTimeout = 10_000
            val bytes = try {
                if (c.responseCode != HttpURLConnection.HTTP_OK) throw NotTheBox("no certificate there")
                c.inputStream.use { s ->
                    val b = ByteArray(MAX + 1)
                    var n = 0
                    while (n < b.size) { val r = s.read(b, n, b.size - n); if (r < 0) break; n += r }
                    b.copyOf(n)
                }
            } finally { c.disconnect() }
            if (bytes.size > MAX) throw NotTheBox("too large")
            return accept(bytes, fingerprint)
        }

        fun accept(bytes: ByteArray, fingerprint: String): X509Certificate {
            val cert = try { certificate(bytes) } catch (_: Exception) { throw NotTheBox("not a certificate") }
            if (fingerprint(cert.encoded) != fingerprint) throw NotTheBox("another certificate")
            if (cert.basicConstraints < 0) throw NotTheBox("not an authority")
            try { cert.checkValidity() } catch (_: Exception) { throw NotTheBox("out of date") }
            return cert
        }
    }

    /** For [root] only: a public file, whose fingerprint decides. Nothing is ever sent through it. */
    @SuppressLint("CustomX509TrustManager", "TrustAllX509TrustManager")
    private object Anyone : X509TrustManager {
        override fun checkClientTrusted(chain: Array<X509Certificate>, type: String) = throw UnsupportedOperationException()
        override fun checkServerTrusted(chain: Array<X509Certificate>, type: String) = Unit
        override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
    }
}
