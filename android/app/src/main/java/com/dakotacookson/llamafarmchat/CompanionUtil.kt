package com.dakotacookson.llamafarmchat

import android.net.http.SslCertificate
import java.net.URI
import java.security.MessageDigest
import java.security.cert.X509Certificate
import java.util.Locale

object CompanionUtil {
    private val schemeWithSlashes = Regex("^[a-z][a-z0-9+.-]*://", RegexOption.IGNORE_CASE)
    private val httpScheme = Regex("^https?://", RegexOption.IGNORE_CASE)
    private val dangerousScheme = Regex(
        "^(javascript|data|file|ftp|mailto|blob):", RegexOption.IGNORE_CASE)

    /** Normalize a user-entered farm URL; only http(s), no credentials. */
    fun normalizePin(pin: String): String =
        pin.lowercase(Locale.ROOT).replace("sha256/", "").replace(Regex("[^0-9a-f]"), "")

    fun sha256(der: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(der)
            .joinToString("") { "%02x".format(it) }

    fun certPin(cert: X509Certificate): String = sha256(cert.encoded)

    fun sslCertPin(cert: SslCertificate?): String {
        val c = cert ?: return ""
        return try {
            val state = SslCertificate.saveState(c)
            val der = state.getByteArray("x509-certificate") ?: return ""
            sha256(der)
        } catch (_: Throwable) { "" }
    }

    fun matchesPin(expected: String, actual: String): Boolean {
        val e = normalizePin(expected)
        return e.isNotEmpty() && e == normalizePin(actual)
    }

    fun normalizeUrl(raw: String): String {
        var s = raw.trim()
        if (s.isEmpty()) return ""
        if (schemeWithSlashes.containsMatchIn(s) && !httpScheme.containsMatchIn(s)) return ""
        if (dangerousScheme.containsMatchIn(s)) return ""
        if (!httpScheme.containsMatchIn(s)) s = "https://$s"
        return try {
            val u = URI(s)
            val scheme = u.scheme?.lowercase(Locale.ROOT)
            if (scheme != "http" && scheme != "https") return ""
            if (u.userInfo != null) return ""
            val host = u.host ?: return ""
            if (scheme == "http" && !isLoopbackHost(host)) return ""
            val port = if (u.port > 0) ":${u.port}" else ""
            val path = (u.path ?: "").trimEnd('/')
            "$scheme://$host$port$path"
        } catch (_: Exception) {
            ""
        }
    }

    /** Farm URL with the companion boot flag so it starts on the Harness. */
    fun companionUrl(serverUrl: String): String {
        val base = normalizeUrl(serverUrl).trimEnd('/')
        return if (base.isEmpty()) "" else "$base/?companion=1&sso=browser"
    }

    /** scheme://host[:port] of a normalized URL, or "" when invalid. */
    fun originOf(url: String): String {
        val n = normalizeUrl(url)
        if (n.isEmpty()) return ""
        return try {
            val u = URI(n)
            val port = if (u.port > 0) ":${u.port}" else ""
            "${u.scheme.lowercase(Locale.ROOT)}://${u.host.lowercase(Locale.ROOT)}$port"
        } catch (_: Exception) { "" }
    }

    /**
     * URL returned by the farm's pair/exchange endpoint. A pairing link is
     * untrusted, so the exchange may not move the app to a different origin
     * than the one the user confirmed; otherwise the confirmed URL is kept.
     */
    fun sameOriginUrl(confirmed: String, candidate: String): String {
        val c = normalizeUrl(candidate)
        return if (c.isNotEmpty() && originOf(c) == originOf(confirmed)) c else confirmed
    }

    private val ssoStart = Regex("^/api/auth/sso/[a-z0-9][a-z0-9-]{0,31}/start$")

    /**
     * Single sign-on cannot finish inside the WebView (providers refuse
     * embedded views; other sites open in the browser, so the sign-in cookie
     * lands there). A farm "Sign in with ..." link opens in the browser with
     * next=/companion/sso-done instead: after sign-in the farm hands the key
     * back through a one-time pairing link the app asks to confirm. Returns
     * that browser URL, or "" when [url] is not the farm's SSO start link.
     */
    fun ssoBrowserUrl(base: String, url: String): String {
        val origin = originOf(base)
        if (origin.isEmpty()) return ""
        return try {
            val u = URI(url).normalize()
            val scheme = u.scheme?.lowercase(Locale.ROOT) ?: return ""
            val host = u.host?.lowercase(Locale.ROOT) ?: return ""
            val port = if (u.port > 0) ":${u.port}" else ""
            if ("$scheme://$host$port" != origin) return ""
            val path = u.rawPath ?: return ""
            if (!ssoStart.matches(path)) return ""
            "$origin$path?next=%2Fcompanion%2Fsso-done"
        } catch (_: Exception) { "" }
    }

    fun isLoopbackHost(host: String): Boolean {
        val h = host.trim('[', ']').lowercase(Locale.ROOT)
        return h == "localhost" || h == "127.0.0.1" || h == "::1"
    }
}
