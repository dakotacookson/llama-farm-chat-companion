package com.dakotacookson.llamafarmchat

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.provider.MediaStore
import android.util.Base64
import android.view.View
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.net.http.SslError
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import android.widget.Toast
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.util.UUID

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var progress: ProgressBar
    private lateinit var errorPanel: LinearLayout
    private lateinit var errorText: TextView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var pendingPermission: PermissionRequest? = null
    private var keyInjected = false
    private var notificationId = 7000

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
      + 'main{display:flex!important;flex-direction:column!important;height:100vh!important;padding:0!important;margin:0!important;overflow:hidden!important}'
      + '#farm-status-strip{flex:0 0 auto!important}'
      + 'main>.tab.active{flex:1 1 auto!important;min-height:0!important;overflow:auto!important}'
      + '#tab-assistant.active{display:flex!important;flex-direction:column!important;flex:1 1 auto!important;height:auto!important;min-height:0!important;padding:0!important;overflow:hidden!important}'
      + '#tab-settings.active{flex:1 1 auto!important;height:auto!important;min-height:0!important;overflow:auto!important;padding:18px 20px!important}'
      + '.asst-header{flex:0 0 auto!important;padding:10px 16px!important;margin:0!important;border-bottom:1px solid var(--border-soft)!important;background:color-mix(in srgb,var(--surface) 78%,transparent)!important;backdrop-filter:blur(8px)}'
      + '.asst-wrap{flex:1 1 auto!important;min-height:0!important;display:flex!important}'
      + '.asst-shell{flex:1 1 auto!important;height:100%!important;min-height:0!important;border:0!important;border-radius:0!important;box-shadow:none!important}'
      + '.asst-log{padding:16px 18px!important}'
      + '.asst-composer{padding:12px 16px 14px!important}'
      + '@media (max-width:720px){#farm-status-strip{display:none!important}'
      + '#tab-assistant .asst-composer{padding-bottom:max(12px,env(safe-area-inset-bottom))!important}'
      + '#asst-input,.asst-composer textarea,.asst-composer input{font-size:16px!important}}';
    document.head.appendChild(st);
  } catch(e) {}
  try { switchToTab('assistant'); } catch(e) {}
})();
"""

    // Blob/anchor downloads do not reach WebView's DownloadListener. Fetch the
    // blob/page URL, stream it to the native bridge in base64 chunks, and save
    // it through MediaStore (Downloads) on Android 10+.
    private val downloadJs = """
(function(){
  if (window.__llamaArtifactDownload) return;
  window.__llamaArtifactDownload = true;
  function sameOrigin(href){
    try { return new URL(href, location.href).origin === location.origin; }
    catch(e) { return false; }
  }
  document.addEventListener('click', function(ev){
    var a = ev.target && ev.target.closest ? ev.target.closest('a[download]') : null;
    if (!a || !window.LlamaDownload) return;
    var href = a.href || '';
    var blob = /^blob:/i.test(href);
    if (!blob && !sameOrigin(href)) return;
    ev.preventDefault(); ev.stopPropagation();
    var name = a.getAttribute('download') || 'download';
    fetch(href, {credentials:'include'}).then(function(r){
      if (!r.ok) throw new Error('HTTP ' + r.status);
      var type = r.headers.get('content-type') || 'application/octet-stream';
      return r.arrayBuffer().then(function(buf){ return {buf:buf, type:type}; });
    }).then(function(res){
      var bytes = new Uint8Array(res.buf);
      window.LlamaDownload.begin(name, res.type);
      var CH = 256 * 1024;
      for (var i = 0; i < bytes.length; i += CH) {
        var slice = bytes.subarray(i, Math.min(i + CH, bytes.length));
        var s = '';
        for (var j = 0; j < slice.length; j += 0x8000) {
          s += String.fromCharCode.apply(null,
            slice.subarray(j, Math.min(j + 0x8000, slice.length)));
        }
        window.LlamaDownload.append(btoa(s));
      }
      window.LlamaDownload.finish();
      try { toast('Saved to Downloads: ' + name, 'ok'); } catch(e) {}
    }).catch(function(e){
      try { window.LlamaDownload.abort(); } catch(_) {}
      try { toast('Download failed: ' + e.message, 'bad'); } catch(_) {}
    });
  }, true);
})();
"""

    inner class DownloadBridge {
        private var stream: FileOutputStream? = null
        private var tmp: File? = null
        private var name = "download"
        private var mime = "application/octet-stream"

        @JavascriptInterface
        @Synchronized
        fun begin(filename: String, type: String) {
            abort()
            name = safeName(filename)
            mime = type.ifBlank { "application/octet-stream" }
            tmp = File(cacheDir, "companion-dl-" + UUID.randomUUID().toString())
            stream = FileOutputStream(tmp!!)
        }

        @JavascriptInterface
        @Synchronized
        fun append(chunk: String) {
            stream?.write(Base64.decode(chunk, Base64.DEFAULT))
        }

        @JavascriptInterface
        @Synchronized
        fun finish() {
            val out = stream
            val file = tmp
            stream = null
            tmp = null
            try { out?.flush(); out?.close() } catch (_: Exception) {}
            if (file == null || !file.exists()) return
            try {
                publish(file, name, mime)
            } catch (e: Exception) {
                runOnUiThread {
                    Toast.makeText(this@MainActivity,
                        "Download failed: ${e.message}", Toast.LENGTH_LONG).show()
                }
            } finally {
                file.delete()
            }
        }

        @JavascriptInterface
        @Synchronized
        fun abort() {
            try { stream?.close() } catch (_: Exception) {}
            stream = null
            try { tmp?.delete() } catch (_: Exception) {}
            tmp = null
        }

        private fun safeName(raw: String): String {
            var n = raw.substringAfterLast('/').substringAfterLast('\\')
            n = n.replace(Regex("[\\r\\n\\u0000]"), "").trim()
            if (n.isEmpty()) n = "download"
            return n.take(120)
        }

        private fun publish(file: File, filename: String, type: String) {
            var savedUri: Uri? = null
            if (Build.VERSION.SDK_INT >= 29) {
                val values = ContentValues().apply {
                    put(MediaStore.MediaColumns.DISPLAY_NAME, filename)
                    put(MediaStore.MediaColumns.MIME_TYPE, type)
                    put(MediaStore.MediaColumns.RELATIVE_PATH,
                        Environment.DIRECTORY_DOWNLOADS)
                    put(MediaStore.MediaColumns.IS_PENDING, 1)
                }
                val uri = contentResolver.insert(
                    MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                    ?: throw IllegalStateException("Could not create Downloads entry")
                try {
                    contentResolver.openOutputStream(uri)?.use { out ->
                        file.inputStream().use { it.copyTo(out) }
                    }
                    values.clear()
                    values.put(MediaStore.MediaColumns.IS_PENDING, 0)
                    contentResolver.update(uri, values, null, null)
                    savedUri = uri
                } catch (e: Exception) {
                    contentResolver.delete(uri, null, null)
                    throw e
                }
            } else {
                val dir = Environment.getExternalStoragePublicDirectory(
                    Environment.DIRECTORY_DOWNLOADS)
                if (!dir.exists()) dir.mkdirs()
                val dest = File(dir, filename)
                file.copyTo(dest, overwrite = true)
                MediaScannerConnection.scanFile(
                    this@MainActivity, arrayOf(dest.absolutePath),
                    arrayOf(type), null)
            }
            runOnUiThread {
                Toast.makeText(this@MainActivity,
                    "Saved to Downloads: ${filename}", Toast.LENGTH_LONG).show()
                notifySaved(filename, type, savedUri)
            }
        }
    }

    private fun createDownloadChannel() {
        if (Build.VERSION.SDK_INT < 26) return
        val mgr = getSystemService(NotificationManager::class.java)
        val channel = NotificationChannel(
            DOWNLOAD_CHANNEL, "Companion downloads",
            NotificationManager.IMPORTANCE_DEFAULT)
        mgr.createNotificationChannel(channel)
    }

    private fun notifySaved(filename: String, type: String, uri: Uri?) {
        val open = Intent(android.app.DownloadManager.ACTION_VIEW_DOWNLOADS)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val openPending = PendingIntent.getActivity(
            this, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val builder = NotificationCompat.Builder(this, DOWNLOAD_CHANNEL)
            .setSmallIcon(android.R.drawable.stat_sys_download_done)
            .setContentTitle("Saved to Downloads")
            .setContentText(filename)
            .setAutoCancel(true)
            .setContentIntent(openPending)
        if (uri != null) {
            val share = Intent(Intent.ACTION_SEND).apply {
                this.type = type
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            val sharePending = PendingIntent.getActivity(
                this, 1, Intent.createChooser(share, "Share $filename"),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            builder.addAction(0, "Share", sharePending)
        }
        try {
            val mgr = getSystemService(NotificationManager::class.java)
            mgr.notify(notificationId++, builder.build())
        } catch (_: Exception) {}
    }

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
        createDownloadChannel()
        if (Build.VERSION.SDK_INT >= 33 &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
            != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(
                this, arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQ_NOTIFY)
        }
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
                view?.postDelayed({
                    view?.evaluateJavascript(downloadJs, null)
                    view?.evaluateJavascript(companionActionsJs, null)
                    view?.evaluateJavascript(companionJs, null)
                }, 250)
            }

            override fun onReceivedSslError(view: WebView?, handler: android.webkit.SslErrorHandler?, error: SslError?) {
                val actual = CompanionUtil.sslCertPin(error?.certificate)
                if (CompanionUtil.matchesPin(Prefs.tlsPin, actual)) {
                    handler?.proceed()
                } else {
                    handler?.cancel()
                    errorText.text = "TLS certificate does not match the saved fingerprint."
                    errorPanel.visibility = View.VISIBLE
                    webView.visibility = View.GONE
                    progress.visibility = View.GONE
                }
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
                val sso = CompanionUtil.ssoBrowserUrl(Prefs.serverUrl, target.toString())
                if (sso.isNotEmpty()) {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(sso)))
                    return true
                }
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

        webView.addJavascriptInterface(DownloadBridge(), "LlamaDownload")
        webView.addJavascriptInterface(CompanionBridge(), "LlamaCompanion")
        webView.setDownloadListener { url, _, _, _, _ ->
            try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (_: Exception) {}
        }

        val companionUrl = CompanionUtil.companionUrl(Prefs.serverUrl)
        if (companionUrl.isEmpty()) {
            // A saved URL from an older build may be plain HTTP; Android blocks
            // cleartext and the WebView would otherwise stay black. Send the
            // user back through setup to enter an HTTPS farm.
            android.widget.Toast.makeText(
                this, "Saved server URL is no longer valid; reconnect over HTTPS.",
                android.widget.Toast.LENGTH_LONG).show()
            startActivity(Intent(this, SetupActivity::class.java))
            finish()
            return
        }
        webView.loadUrl(companionUrl)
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

    // Secondary Android actions live in the Assistant drawer footer, not a
    // visible three-dot menu.
    private val companionActionsJs = """
(function(){
  if (window.__llamaCompanionActions) return;
  window.__llamaCompanionActions = true;
  function build(){
    var side = document.getElementById('asst-side-window');
    if (!side) { setTimeout(build, 300); return; }
    if (document.getElementById('companion-actions')) return;
    var st = document.createElement('style');
    st.textContent = '.companion-actions{display:flex;gap:6px;padding:8px 10px;'
      + 'border-top:1px solid var(--border-soft);flex:0 0 auto}'
      + '.companion-actions button{flex:1;background:var(--inset);border:1px solid var(--border-soft);'
      + 'border-radius:8px;color:var(--muted);padding:7px 4px;font:inherit;font-size:11px}'
      + '.companion-actions button.danger{color:var(--bad)}';
    document.head.appendChild(st);
    var bar = document.createElement('div');
    bar.id = 'companion-actions';
    bar.className = 'companion-actions';
    bar.innerHTML = '<button type="button" data-ca="setup">Connection</button>'
      + '<button type="button" data-ca="reload">Reload</button>'
      + '<button type="button" class="danger" data-ca="logout">Log out</button>';
    bar.addEventListener('click', function(e){
      var b = e.target.closest('[data-ca]');
      if (!b || !window.LlamaCompanion) return;
      var a = b.getAttribute('data-ca');
      try {
        if (a === 'setup') LlamaCompanion.openSetup();
        else if (a === 'reload') LlamaCompanion.reload();
        else if (a === 'logout') LlamaCompanion.logout();
      } catch (_) {}
    });
    side.appendChild(bar);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', build, { once: true });
  } else { build(); }
})();
"""

    inner class CompanionBridge {
        @JavascriptInterface
        fun openSetup() {
            runOnUiThread {
                startActivity(Intent(this@MainActivity, SetupActivity::class.java))
                finish()
            }
        }

        @JavascriptInterface
        fun reload() {
            runOnUiThread { webView.reload() }
        }

        @JavascriptInterface
        fun logout() {
            runOnUiThread { logOut() }
        }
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

    override fun onResume() {
        super.onResume()
        if (this::webView.isInitialized) {
            webView.evaluateJavascript(
                "window.farmCompanionResume && window.farmCompanionResume();", null)
        }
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
        private const val DOWNLOAD_CHANNEL = "companion-downloads"
        private const val REQ_NOTIFY = 44
    }
}
