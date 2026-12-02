package com.dakotacookson.llamafarmchat

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var progress: ProgressBar
    private lateinit var errorPanel: LinearLayout
    private lateinit var errorText: TextView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingPermission: PermissionRequest? = null
    private var keyInjected = false

    private val companionJs = """
(function(){
  try {
    if (document.getElementById('llama-companion-style')) {
      try { switchToTab('assistant'); } catch(e) {}
      return;
    }
    var st = document.createElement('style');
    st.id = 'llama-companion-style';
    st.textContent = '#sidebar,#sidebar-toggle{display:none!important}'
      + 'body{display:block!important;overflow:hidden!important;height:100vh!important}'
      + 'main{height:100vh!important;padding:0!important;margin:0!important;overflow:hidden!important}'
      + '#tab-assistant.active{display:flex!important;flex-direction:column!important;height:100vh!important;padding:0!important}'
      + '#tab-settings.active{height:100vh!important;overflow:auto!important;padding:18px 20px!important}'
      + '.asst-header{flex:0 0 auto!important;padding:10px 16px!important;margin:0!important;border-bottom:1px solid var(--border-soft)!important;background:color-mix(in srgb,var(--surface) 78%,transparent)!important;backdrop-filter:blur(8px)}'
      + '.asst-wrap{flex:1 1 auto!important;min-height:0!important;display:flex!important}'
      + '.asst-shell{flex:1 1 auto!important;height:100%!important;min-height:0!important;border:0!important;border-radius:0!important;box-shadow:none!important}'
      + '.asst-log{padding:16px 18px!important}'
      + '.asst-composer{padding:12px 16px 14px!important}';
    document.head.appendChild(st);
  } catch(e) {}
  try { switchToTab('assistant'); } catch(e) {}
})();
"""

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Prefs.init(this)
        if (Prefs.serverUrl.isEmpty()) {
            startActivity(Intent(this, SetupActivity::class.java))
            finish()
            return
        }
        setContentView(R.layout.activity_main)
        webView = findViewById(R.id.webview)
        progress = findViewById(R.id.progress)
        errorPanel = findViewById(R.id.errorPanel)
        errorText = findViewById(R.id.errorText)
        findViewById<Button>(R.id.retryButton).setOnClickListener {
            errorPanel.visibility = View.GONE
            webView.visibility = View.VISIBLE
            webView.reload()
        }
        findViewById<Button>(R.id.changeServer).setOnClickListener {
            startActivity(Intent(this, SetupActivity::class.java))
            finish()
        }
        findViewById<TextView>(R.id.menuBtn).setOnClickListener { showMenu() }
        findViewById<TextView>(R.id.tbChat).setOnClickListener {
            openFarmTab("assistant")
            setPillActive(false)
        }
        findViewById<TextView>(R.id.tbTheme).setOnClickListener {
            openFarmTab("settings")
            setPillActive(true)
        }

        WebView.setWebContentsDebuggingEnabled(false)
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, true)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            loadWithOverviewMode = true
            useWideViewPort = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = true
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            userAgentString = userAgentString + " LlamaFarmCompanion/1.0"
        }

        webView.webViewClient = object : WebViewClient() {
            override fun onPageStarted(view: WebView?, url: String?, favicon: android.graphics.Bitmap?) {
                progress.visibility = View.VISIBLE
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                progress.visibility = View.GONE
                if (Prefs.authMode == "key" && !keyInjected && Prefs.apiKey.isNotEmpty()) {
                    keyInjected = true
                    val js = "try{localStorage.setItem('farm-access-key', " +
                        JSONObject.quote(Prefs.apiKey) +
                        ");localStorage.removeItem('farm-session');}catch(e){}"
                    view?.evaluateJavascript(js) { view?.reload() }
                    return
                }
                view?.postDelayed({ view?.evaluateJavascript(companionJs, null) }, 250)
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?,
                                         error: WebResourceError?) {
                if (request?.isForMainFrame == true) {
                    errorText.text = "Could not reach the farm.\n${error?.description ?: ""}"
                    errorPanel.visibility = View.VISIBLE
                    webView.visibility = View.GONE
                    progress.visibility = View.GONE
                }
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val target = request?.url ?: return false
                if (target.scheme != "http" && target.scheme != "https") return true
                val baseHost = Uri.parse(Prefs.serverUrl).host
                if (baseHost != null && target.host != null && target.host != baseHost) {
                    startActivity(Intent(Intent.ACTION_VIEW, target))
                    return true
                }
                return false
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progress.progress = newProgress
                if (newProgress >= 100) progress.visibility = View.GONE
            }

            override fun onPermissionRequest(request: PermissionRequest?) {
                val req = request ?: return
                val perms = req.resources.mapNotNull { permFor(it) }
                val missing = perms.filter {
                    ContextCompat.checkSelfPermission(this@MainActivity, it) != PackageManager.PERMISSION_GRANTED
                }
                if (missing.isEmpty()) {
                    req.grant(req.resources)
                } else {
                    pendingPermission = req
                    ActivityCompat.requestPermissions(this@MainActivity, missing.toTypedArray(), REQ_PERMS)
                }
            }

            override fun onShowFileChooser(
                view: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                return try {
                    startActivityForResult(params?.createIntent() ?: Intent(Intent.ACTION_GET_CONTENT), REQ_FILE)
                    true
                } catch (_: Exception) {
                    filePathCallback = null
                    false
                }
            }
        }

        webView.setDownloadListener { url, _, _, _, _ ->
            try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (_: Exception) {}
        }

        webView.loadUrl(Prefs.serverUrl.trimEnd('/') + "/")
    }

    private fun permFor(resource: String): String? = when (resource) {
        PermissionRequest.RESOURCE_AUDIO_CAPTURE -> Manifest.permission.RECORD_AUDIO
        PermissionRequest.RESOURCE_VIDEO_CAPTURE -> Manifest.permission.CAMERA
        else -> null
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>,
                                            grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQ_PERMS) return
        val req = pendingPermission ?: return
        pendingPermission = null
        if (grantResults.isNotEmpty() && grantResults.all { it == PackageManager.PERMISSION_GRANTED }) {
            req.grant(req.resources)
        } else {
            req.deny()
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_FILE) {
            val cb = filePathCallback ?: return
            filePathCallback = null
            val result = if (resultCode == Activity.RESULT_OK)
                WebChromeClient.FileChooserParams.parseResult(resultCode, data) else null
            cb.onReceiveValue(result)
        }
    }

    private fun setPillActive(theme: Boolean) {
        val chat = findViewById<TextView>(R.id.tbChat)
        val themeBtn = findViewById<TextView>(R.id.tbTheme)
        chat.setBackgroundResource(
            if (theme) 0 else R.drawable.companion_pill_active)
        themeBtn.setBackgroundResource(
            if (theme) R.drawable.companion_pill_active else 0)
        chat.setTextColor(getColor(
            if (theme) R.color.companion_muted else R.color.companion_text))
        themeBtn.setTextColor(getColor(
            if (theme) R.color.companion_text else R.color.companion_muted))
    }

    private fun showMenu() {
        AlertDialog.Builder(this)
            .setItems(arrayOf("Connection settings", "Reload", "Log out")) { _, which ->
                when (which) {
                    0 -> {
                        startActivity(Intent(this, SetupActivity::class.java))
                        finish()
                    }
                    1 -> webView.reload()
                    2 -> logOut()
                }
            }
            .show()
    }

    private fun openFarmTab(tab: String) {
        val js = if (tab == "assistant") {
            "try{switchToTab('assistant');}catch(e){}"
        } else {
            "(function(){try{switchToTab('settings');}catch(e){}" +
                "setTimeout(function(){var el=document.getElementById('theme-grid');" +
                "if(el) el.scrollIntoView({block:'start'});},350);})();"
        }
        webView.evaluateJavascript(js, null)
    }

    private fun logOut() {
        webView.evaluateJavascript(
            "try{localStorage.clear();sessionStorage.clear();}catch(e){}", null)
        CookieManager.getInstance().removeAllCookies(null)
        CookieManager.getInstance().flush()
        webView.clearCache(true)
        webView.clearHistory()
        Prefs.clear()
        keyInjected = false
        startActivity(Intent(this, SetupActivity::class.java))
        finish()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        val theme = findViewById<TextView>(R.id.tbTheme)
        if (theme != null && theme.currentTextColor == getColor(R.color.companion_text)) {
            findViewById<TextView>(R.id.tbChat).performClick()
            return
        }
        if (this::webView.isInitialized && webView.canGoBack()) webView.goBack()
        else super.onBackPressed()
    }

    override fun onDestroy() {
        if (this::webView.isInitialized) {
            webView.stopLoading()
            webView.destroy()
        }
        super.onDestroy()
    }

    companion object {
        private const val REQ_FILE = 4101
        private const val REQ_PERMS = 4102
    }
}
