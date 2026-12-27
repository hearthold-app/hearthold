package org.hearthold.app

import java.net.URI

/** What the QR code of « box devices add » holds: https://HOST:PORT/home/#CODE.FINGERPRINT
 *  FINGERPRINT: SHA-256 of the certificate of the authority of the box, base64url. None with a public domain. */
class Link private constructor(val origin: String, val host: String, val code: String, val fingerprint: String?) {
    companion object {
        private val AFTER = Regex("^([0-9A-Za-z]{5}-?[0-9A-Za-z]{5})(?:\\.([0-9A-Za-z_-]{43}))?$")

        fun parse(text: String): Link? {
            val u = try { URI(text.trim()) } catch (_: Exception) { return null }
            if (!u.scheme.equals("https", true) || u.host.isNullOrEmpty() || u.rawUserInfo != null || u.rawQuery != null || u.rawPath != "/home/") return null
            val m = AFTER.matchEntire(u.rawFragment ?: return null) ?: return null
            val host = u.host.lowercase()
            val port = if (u.port == -1 || u.port == 443) "" else ":${u.port}"
            return Link("https://$host$port", host, m.groupValues[1], m.groupValues[2].ifEmpty { null })
        }

        /** An address only the home network knows: no public authority can vouch for it. */
        fun isLocal(host: String) = host.endsWith(".local") || !host.contains('.') || host.startsWith("[") || host.matches(Regex("[0-9.]+"))
    }
}
