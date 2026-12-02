package com.dakotacookson.llamafarmchat

import java.net.URI
import java.util.Locale

object CompanionUtil {
    private val schemeWithSlashes = Regex("^[a-z][a-z0-9+.-]*://", RegexOption.IGNORE_CASE)
    private val httpScheme = Regex("^https?://", RegexOption.IGNORE_CASE)
    private val dangerousScheme = Regex(
        "^(javascript|data|file|ftp|mailto|blob):", RegexOption.IGNORE_CASE)

    /** Normalize a user-entered farm URL; only http(s), no credentials. */
    fun normalizeUrl(raw: String): String {
        var s = raw.trim()
        if (s.isEmpty()) return ""
        if (schemeWithSlashes.containsMatchIn(s) && !httpScheme.containsMatchIn(s)) return ""
        if (dangerousScheme.containsMatchIn(s)) return ""
        if (!httpScheme.containsMatchIn(s)) s = "http://$s"
        return try {
            val u = URI(s)
            val scheme = u.scheme?.lowercase(Locale.ROOT)
            if (scheme != "http" && scheme != "https") return ""
            if (u.userInfo != null) return ""
            val host = u.host ?: return ""
            val port = if (u.port > 0) ":${u.port}" else ""
            val path = (u.path ?: "").trimEnd('/')
            "$scheme://$host$port$path"
        } catch (_: Exception) {
            ""
        }
    }
}
