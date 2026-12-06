package com.dakotacookson.llamafarmchat

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.webkit.CookieManager
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class SetupActivity : AppCompatActivity() {

    private lateinit var status: TextView
    private lateinit var urlField: EditText
    private lateinit var userField: EditText
    private lateinit var passField: EditText
    private lateinit var loginButton: Button
    private lateinit var noAuth: Button
    private var pendingPin: String = ""

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Prefs.init(this)
        pendingPin = Prefs.tlsPin
        setContentView(R.layout.activity_setup)
        urlField = findViewById(R.id.serverUrl)
        userField = findViewById(R.id.username)
        passField = findViewById(R.id.password)
        status = findViewById(R.id.status)
        loginButton = findViewById(R.id.loginButton)
        noAuth = findViewById(R.id.connectNoAuth)

        urlField.setText(Prefs.serverUrl)
        if (Prefs.serverUrl.isEmpty()) {
            status.text = "Tip: use your Tailscale IP (100.x.y.z) or LAN IP, port 8199."
        }

        loginButton.setOnClickListener { begin(login = true) }
        noAuth.setOnClickListener { begin(login = false) }
        handleDeepLink(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleDeepLink(intent)
    }

    // Any web page can open a llamafarm-companion:// link, so a link only
    // PROPOSES a farm: nothing is saved or contacted until the user confirms
    // the exact origin (otherwise a link could point the app at a look-alike
    // farm and collect the password typed into its login page).
    private fun handleDeepLink(intent: Intent?) {
        val data: Uri = intent?.data ?: return
        if (data.scheme != "llamafarm-companion" || data.host != "connect") return
        val base = CompanionUtil.normalizeUrl(data.getQueryParameter("url").orEmpty())
        if (base.isBlank()) {
            status.text = "Ignored a pairing link with an invalid farm address."
            return
        }
        val origin = CompanionUtil.originOf(base)
        val current = CompanionUtil.originOf(Prefs.serverUrl)
        val note = when {
            current.isEmpty() -> ""
            current == origin -> "\n\nThis is the farm you are already connected to."
            else -> "\n\nThis replaces your current farm: $current"
        }
        AlertDialog.Builder(this)
            .setTitle("Connect to this farm?")
            .setMessage("A link asked this app to connect to:\n\n$origin$note\n\n" +
                "Only continue if you started this pairing yourself, for example " +
                "by scanning the pairing code shown by your own farm.")
            .setNegativeButton("Cancel") { _, _ -> status.text = "Pairing link ignored." }
            .setPositiveButton("Connect") { _, _ -> applyDeepLink(data, base) }
            .setCancelable(true)
            .show()
    }

    private fun applyDeepLink(data: Uri, base: String) {
        val pin = data.getQueryParameter("pin").orEmpty()
        val pair = data.getQueryParameter("pair").orEmpty()
        val key = data.getQueryParameter("key").orEmpty()
        if (pin.isNotBlank()) pendingPin = pin
        else if (CompanionUtil.originOf(Prefs.serverUrl) != CompanionUtil.originOf(base)) pendingPin = ""
        urlField.setText(base)
        if (pair.isNotBlank()) {
            setBusy(true, "Pairing…")
            Thread {
                try {
                    val d = exchangePair(base, pair)
                    val gotUrl = CompanionUtil.sameOriginUrl(base, d.optString("url", base))
                    val gotKey = d.optString("key", key)
                    val gotPin = d.optString("pin", pin)
                    runOnUiThread {
                        if (gotPin.isNotBlank()) pendingPin = gotPin
                        Prefs.serverUrl = gotUrl
                        Prefs.apiKey = gotKey
                        Prefs.tlsPin = pendingPin
                        Prefs.authMode = if (gotKey.isNotEmpty()) "key" else "none"
                        startActivity(Intent(this, MainActivity::class.java))
                        finish()
                    }
                } catch (e: Exception) {
                    runOnUiThread { setBusy(false, e.message ?: "Pairing failed") }
                }
            }.start()
        } else if (key.isNotBlank()) {
            Prefs.serverUrl = base
            Prefs.apiKey = key
            Prefs.tlsPin = pendingPin
            Prefs.authMode = "key"
            startActivity(Intent(this, MainActivity::class.java))
            finish()
        }
    }

    private fun exchangePair(base: String, code: String): JSONObject {
        val body = JSONObject().put("code", code).toString()
        val r = http(base.trimEnd('/') + "/api/companion/pair/exchange",
            method = "POST", body = body)
        if (r.code !in 200..299) throw IllegalStateException("Pairing failed (HTTP ${r.code})")
        return JSONObject(r.body ?: "{}")
    }

    private fun normalize(raw: String): String {
        var s = raw.trim()
        if (s.isEmpty()) return ""
        if (!s.contains("://")) s = "https://$s"
        return s.trimEnd('/')
    }

    private fun setBusy(busy: Boolean, msg: String) {
        status.text = msg
        loginButton.isEnabled = !busy
        noAuth.isEnabled = !busy
    }

    private fun begin(login: Boolean) {
        val base = normalize(urlField.text.toString())
        if (base.isEmpty()) { status.text = "Enter a server URL"; return }
        setBusy(true, if (login) "Signing in…" else "Connecting…")
        Thread {
            try {
                val loginKey = if (login) {
                    login(base, userField.text.toString().trim(), passField.text.toString())
                } else {
                    keyConnect(base)
                    ""
                }
                Prefs.serverUrl = base
                Prefs.apiKey = if (login) loginKey else ""
                Prefs.tlsPin = pendingPin
                Prefs.authMode = when {
                    loginKey.isNotEmpty() -> "key"
                    login -> "session"
                    else -> "none"
                }
                runOnUiThread {
                    startActivity(Intent(this, MainActivity::class.java))
                    finish()
                }
            } catch (e: Exception) {
                runOnUiThread { setBusy(false, e.message ?: "Connection failed") }
            }
        }.start()
    }

    private fun keyConnect(base: String) {
        val version = http(base + "/api/version")
        if (version.code !in 200..399) {
            throw IllegalStateException("Server unreachable (HTTP ${version.code})")
        }
    }

    private fun login(base: String, user: String, pass: String): String {
        if (user.isEmpty() || pass.isEmpty()) {
            throw IllegalStateException("Enter username and password")
        }
        val body = JSONObject().put("username", user).put("password", pass).toString()
        val r = http(base + "/api/auth/login", method = "POST", body = body)
        if (r.code !in 200..299) {
            throw IllegalStateException("Login failed (HTTP ${r.code})")
        }
        val setCookie = r.setCookie ?: throw IllegalStateException(
            "Login succeeded but no session cookie was returned")
        val cookie = setCookie.substringBefore(";")
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setCookie(base, cookie)
        CookieManager.getInstance().flush()
        return fetchMyKey(base)
    }

    private fun fetchMyKey(base: String): String {
        return try {
            val r = http(base.trimEnd('/') + "/api/auth/my-key")
            if (r.code !in 200..299) return ""
            JSONObject(r.body ?: "{}").optString("key", "")
        } catch (_: Exception) { "" }
    }

    /** Blocks the calling (network) thread until the user answers. */
    private fun confirmFingerprint(host: String, pin: String): Boolean {
        val latch = java.util.concurrent.CountDownLatch(1)
        var ok = false
        val fp = pin.uppercase().chunked(2).joinToString(":")
        runOnUiThread {
            AlertDialog.Builder(this)
                .setTitle("Trust this farm's certificate?")
                .setMessage("First secure connection to $host.\n\nCheck that this " +
                    "fingerprint matches the one your farm shows before trusting it:" +
                    "\n\nSHA-256 $fp")
                .setNegativeButton("Cancel") { _, _ -> latch.countDown() }
                .setPositiveButton("Trust") { _, _ -> ok = true; latch.countDown() }
                .setOnCancelListener { latch.countDown() }
                .show()
        }
        latch.await(5, java.util.concurrent.TimeUnit.MINUTES)
        return ok
    }

    private data class Resp(val code: Int, val setCookie: String? = null,
                            val body: String? = null)

    private fun http(url: String, key: String = "", method: String = "GET",
                     body: String? = null): Resp {
        val conn = URL(url).openConnection() as HttpURLConnection
        if (conn is javax.net.ssl.HttpsURLConnection) {
            conn.hostnameVerifier = javax.net.ssl.HostnameVerifier { _, _ -> true }
            val ctx = javax.net.ssl.SSLContext.getInstance("TLS")
            ctx.init(null, arrayOf(object : javax.net.ssl.X509TrustManager {
                override fun getAcceptedIssuers(): Array<java.security.cert.X509Certificate> = emptyArray()
                override fun checkClientTrusted(certs: Array<java.security.cert.X509Certificate>?, authType: String?) {}
                override fun checkServerTrusted(certs: Array<java.security.cert.X509Certificate>?, authType: String?) {
                    val leaf = certs?.firstOrNull() ?: throw java.security.cert.CertificateException("no certificate")
                    val got = CompanionUtil.certPin(leaf)
                    if (pendingPin.isBlank()) {
                        // First use of a self-signed farm cert: the user must
                        // confirm the fingerprint (shown by the farm) before
                        // it is pinned; silently pinning trusted whoever
                        // answered the first connection.
                        if (!confirmFingerprint(URL(url).host, got)) {
                            throw java.security.cert.CertificateException("certificate not trusted")
                        }
                        pendingPin = got
                        Prefs.tlsPin = got
                    } else if (!CompanionUtil.matchesPin(CompanionUtil.normalizePin(pendingPin), got)) {
                        throw java.security.cert.CertificateException("TLS certificate fingerprint mismatch")
                    }
                }
            }), java.security.SecureRandom())
            conn.sslSocketFactory = ctx.socketFactory
        }
        conn.requestMethod = method
        conn.connectTimeout = 8000
        conn.readTimeout = 12000
        conn.instanceFollowRedirects = false
        if (key.isNotEmpty()) {
            conn.setRequestProperty("Authorization", "Bearer $key")
        }
        if (body != null) {
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json")
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
        }
        val code = conn.responseCode
        val text = try {
            conn.inputStream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }
        } catch (_: Throwable) { null }
        val cookie = conn.headerFields.entries
            .firstOrNull { it.key?.equals("Set-Cookie", ignoreCase = true) == true }
            ?.value?.firstOrNull { it.contains("farm_session=") }
        try { conn.inputStream?.close() } catch (_: Throwable) {}
        try { conn.errorStream?.close() } catch (_: Throwable) {}
        conn.disconnect()
        return Resp(code, cookie, text)
    }
}
