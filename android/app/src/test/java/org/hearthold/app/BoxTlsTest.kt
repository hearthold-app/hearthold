package org.hearthold.app

import java.io.File
import java.nio.file.Files
import java.security.KeyStore
import java.security.cert.Certificate
import java.security.cert.X509Certificate
import java.util.Base64
import javax.net.ssl.KeyManagerFactory
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLException
import javax.net.ssl.SSLServerSocket
import kotlin.concurrent.thread
import org.junit.AfterClass
import org.junit.Assert.*
import org.junit.BeforeClass
import org.junit.Test

/** Real connections to a small server on this machine: root → intermediate → leaf, the root left out, as Caddy does. */
class BoxTlsTest {
    companion object {
        private const val WORD = "changeit"   // of a store made for this test and deleted after it
        private val dir: File = Files.createTempDirectory("tls").toFile()
        private val file get() = File(dir, "all.p12")

        private fun make(alias: String, signer: String?, vararg more: String) {
            val command = mutableListOf(File(System.getProperty("java.home"), "bin/keytool").path, "-genkeypair", "-alias", alias, "-keyalg", "EC", "-groupname", "secp256r1",
                "-dname", "CN=$alias", "-storepass", WORD, "-keystore", file.path)
            if (signer != null) command += listOf("-signer", signer)
            val p = ProcessBuilder(command + more).redirectErrorStream(true).start()
            val said = p.inputStream.bufferedReader().readText()
            check(p.waitFor() == 0) { said }
        }

        @BeforeClass @JvmStatic fun certificates() {
            for (box in listOf("box", "other")) {
                make("$box-root", null, "-ext", "bc:c=ca:true")
                make("$box-mid", "$box-root", "-ext", "bc:c=ca:true")
            }
            make("good", "box-mid", "-ext", "san=ip:127.0.0.1")
            make("renewed", "box-mid", "-ext", "san=ip:127.0.0.1")
            make("name", "box-mid", "-ext", "san=ip:127.0.0.9,dns:elsewhere.local")
            make("expired", "box-mid", "-ext", "san=ip:127.0.0.1", "-startdate", "-10d", "-validity", "2")
            make("stranger", "other-mid", "-ext", "san=ip:127.0.0.1")
            make("old-root", null, "-ext", "bc:c=ca:true", "-startdate", "-10d", "-validity", "2")
        }

        @AfterClass @JvmStatic fun clean() { dir.deleteRecursively() }

        private val all: KeyStore by lazy { KeyStore.getInstance(file, WORD.toCharArray()) }
        private fun cert(alias: String) = all.getCertificate(alias) as X509Certificate
    }

    /** A server that shows one certificate and answers [body] to every request. */
    private fun serving(alias: String, body: ByteArray = ByteArray(0), status: String = "200 OK", run: (Int) -> Unit) {
        val chain = all.getCertificateChain(alias).filter { c: Certificate -> (c as X509Certificate).run { subjectX500Principal != issuerX500Principal } }
        val one = KeyStore.getInstance("PKCS12")
        one.load(null)
        one.setKeyEntry("k", all.getKey(alias, WORD.toCharArray()), WORD.toCharArray(), chain.toTypedArray())
        val keys = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()).apply { init(one, WORD.toCharArray()) }
        val server = SSLContext.getInstance("TLS").apply { init(keys.keyManagers, null, null) }.serverSocketFactory.createServerSocket(0) as SSLServerSocket
        thread(isDaemon = true) {
            while (!server.isClosed) try {
                server.accept().use { s ->
                    val r = s.getInputStream().bufferedReader()
                    while (!r.readLine().isNullOrEmpty()) Unit
                    s.getOutputStream().run {
                        write("HTTP/1.1 $status\r\nContent-Length: ${body.size}\r\nLocation: https://127.0.0.1/\r\nConnection: close\r\n\r\n".toByteArray())
                        write(body)
                        flush()
                    }
                }
            } catch (_: Exception) { }
        }
        try { run(server.localPort) } finally { server.close() }
    }

    private fun box(port: Int) = BoxTls("https://127.0.0.1:$port", cert("box-root"))

    @Test fun theBox_andItsNextCertificateToo() {
        for (a in listOf("good", "renewed")) serving(a) { assertArrayEquals(a, cert(a).encoded, box(it).leaf()) }
    }

    @Test fun anythingElseIsRefused() {
        for (a in listOf("stranger", "name", "expired")) serving(a) { p -> assertThrows(a, SSLException::class.java) { box(p).leaf() } }
    }

    @Test fun withoutRoot_theAuthoritiesOfThePhoneDecide() {
        serving("good") { p -> assertThrows(SSLException::class.java) { BoxTls("https://127.0.0.1:$p", null).leaf() } }
    }

    @Test fun theRootIsTheOneOfTheCode() {
        val root = cert("box-root")
        val print = BoxTls.fingerprint(root.encoded)
        assertEquals(43, print.length)
        val pem = "-----BEGIN CERTIFICATE-----\n${Base64.getMimeEncoder().encodeToString(root.encoded)}\n-----END CERTIFICATE-----\n".toByteArray()
        serving("stranger", root.encoded) { assertEquals(root, BoxTls.root("https://127.0.0.1:$it/r", print)) }   // anyone may hand it over
        serving("good", pem) { assertEquals(root, BoxTls.root("https://127.0.0.1:$it/r", print)) }
        serving("good", cert("other-root").encoded) { p -> assertThrows(NotTheBox::class.java) { BoxTls.root("https://127.0.0.1:$p/r", print) } }
        serving("good", ByteArray(20_000)) { p -> assertThrows(NotTheBox::class.java) { BoxTls.root("https://127.0.0.1:$p/r", print) } }
        serving("good", root.encoded, "302 Found") { p -> assertThrows(NotTheBox::class.java) { BoxTls.root("https://127.0.0.1:$p/r", print) } }
    }

    @Test fun notAnAuthority_orOutOfDate() {
        for (a in listOf("good", "old-root")) assertThrows(a, NotTheBox::class.java) { BoxTls.accept(cert(a).encoded, BoxTls.fingerprint(cert(a).encoded)) }
    }
}
