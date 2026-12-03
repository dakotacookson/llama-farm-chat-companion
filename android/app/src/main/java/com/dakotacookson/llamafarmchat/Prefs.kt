package com.dakotacookson.llamafarmchat

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey

/** Tiny persistent config; API key is stored encrypted when possible. */
object Prefs {
    private var sp: SharedPreferences? = null
    private const val NAME = "companion_secure"

    fun init(ctx: Context) {
        if (sp != null) return
        sp = try {
            val mk = MasterKey.Builder(ctx)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()
            EncryptedSharedPreferences.create(
                ctx, NAME, mk,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        } catch (_: Throwable) {
            ctx.getSharedPreferences("companion", Context.MODE_PRIVATE)
        }
    }

    private fun p(): SharedPreferences =
        sp ?: throw IllegalStateException("Prefs.init not called")

    var serverUrl: String
        get() = p().getString("server_url", "") ?: ""
        set(v) { p().edit().putString("server_url", v).apply() }

    var apiKey: String
        get() = p().getString("api_key", "") ?: ""
        set(v) { p().edit().putString("api_key", v).apply() }

    /** key | session | none */
    var authMode: String
        get() = p().getString("auth_mode", "none") ?: "none"
        set(v) { p().edit().putString("auth_mode", v).apply() }

    /** Optional SHA-256 fingerprint for a self-signed farm certificate. */
    var tlsPin: String
        get() = p().getString("tls_pin", "") ?: ""
        set(v) { p().edit().putString("tls_pin", v).apply() }

    fun clear() { p().edit().clear().apply() }
}
