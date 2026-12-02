package com.dakotacookson.llamafarmchat

import android.content.Intent
import android.os.Bundle
import android.webkit.CookieManager
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

class SetupActivity : AppCompatActivity() {

    private lateinit var status: TextView
    private lateinit var urlField: EditText
    private lateinit var keyField: EditText
    private lateinit var userField: EditText
    private lateinit var passField: EditText
    private lateinit var connectKey: Button
    private lateinit var loginButton: Button
    private lateinit var noAuth: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Prefs.init(this)
        setContentView(R.layout.activity_setup)
        urlField = findViewById(R.id.serverUrl)
        keyField = findViewById(R.id.apiKey)
        userField = findViewById(R.id.username)
        passField = findViewById(R.id.password)
        status = findViewById(R.id.status)
        connectKey = findViewById(R.id.connectKey)
        loginButton = findViewById(R.id.loginButton)
        noAuth = findViewById(R.id.connectNoAuth)

        urlField.setText(Prefs.serverUrl)
        keyField.setText(Prefs.apiKey)
        if (Prefs.serverUrl.isEmpty()) {
            status.text = "Tip: use your Tailscale IP (100.x.y.z) or LAN IP, port 8199."
        }

        connectKey.setOnClickListener { begin(login = false, requireKey = true) }
        loginButton.setOnClickListener { begin(login = true, requireKey = false) }
        noAuth.setOnClickListener { begin(login = false, requireKey = false) }
    }

    private fun normalize(raw: String): String {
        var s = raw.trim()
        if (s.isEmpty()) return ""
        if (!s.contains("://")) s = "http://$s"
        return s.trimEnd('/')
    }

    private fun setBusy(busy: Boolean, msg: String) {
        status.text = msg
        connectKey.isEnabled = !busy
        loginButton.isEnabled = !busy
        noAuth.isEnabled = !busy
    }

    private fun begin(login: Boolean, requireKey: Boolean) {
        val base = normalize(urlField.text.toString())
        if (base.isEmpty()) { status.text = "Enter a server URL"; return }
        val key = keyField.text.toString().trim()
        if (requireKey && key.isEmpty()) {
            status.text = "Enter an API key, or use Log in / Connect without auth"
            return
        }
        setBusy(true, "Connecting…")
        Thread {
            try {
                if (login) {
                    login(base, userField.text.toString().trim(), passField.text.toString())
                } else {
                    keyConnect(base, key)
                }
                Prefs.serverUrl = base
                Prefs.apiKey = if (login) "" else key
                Prefs.authMode = when {
                    login -> "session"
                    key.isNotEmpty() -> "key"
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

    private fun keyConnect(base: String, key: String) {
        val version = http(base + "/api/version")
        if (version.code !in 200..399) {
            throw IllegalStateException("Server unreachable (HTTP ${version.code})")
        }
        if (key.isNotEmpty()) {
            val me = http(base + "/api/auth/me", key = key)
            if (me.code == 401 || me.code == 403) {
                throw IllegalStateException("API key rejected (HTTP ${me.code})")
            }
            if (me.code !in 200..299) {
                throw IllegalStateException("Auth check failed (HTTP ${me.code})")
            }
        }
    }

    private fun login(base: String, user: String, pass: String) {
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
        val pair = setCookie.substringBefore(";")
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setCookie(base, pair)
        CookieManager.getInstance().flush()
    }

    private data class Resp(val code: Int, val setCookie: String? = null)

    private fun http(url: String, key: String = "", method: String = "GET",
                     body: String? = null): Resp {
        val conn = URL(url).openConnection() as HttpURLConnection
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
        val cookie = conn.headerFields.entries
            .firstOrNull { it.key?.equals("Set-Cookie", ignoreCase = true) == true }
            ?.value?.firstOrNull { it.contains("farm_session=") }
        try { conn.inputStream?.close() } catch (_: Throwable) {}
        try { conn.errorStream?.close() } catch (_: Throwable) {}
        conn.disconnect()
        return Resp(code, cookie)
    }
}
