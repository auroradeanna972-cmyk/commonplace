package app.commonplace

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.view.WindowInsets
import android.window.OnBackInvokedDispatcher
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast
import androidx.core.content.FileProvider
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream

/**
 * Commonplace on the phone: the same pages as the website (copied in from the web build), served
 * from a private https address so notes live in the app's own storage. Works with no signal; only
 * look-ups and Sync use the internet, and links to other sites open in the browser.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private var fileChooser: ValueCallback<Array<Uri>>? = null
    private var chooserParams: WebChromeClient.FileChooserParams? = null
    private var cameraFile: File? = null
    private var cameraUri: Uri? = null
    private var pendingSave: String? = null
    private var pendingPermission: PermissionRequest? = null
    @Volatile private var shared: String = ""

    private val sharedDir by lazy { File(cacheDir, "shared").apply { mkdirs() } }

    private val assets by lazy {
        WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            // A photo shared from another app, held for a moment so the page can pick it up.
            .addPathHandler("/shared/") { path ->
                val file = File(sharedDir, path)
                if (file.parentFile != sharedDir || !file.isFile) null
                else WebResourceResponse(contentResolver.getType(Uri.fromFile(file)) ?: "image/jpeg", null, FileInputStream(file))
            }
            .build()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) WebView.setWebContentsDebuggingEnabled(true)
        val root = FrameLayout(this).apply { setBackgroundColor(PAPER) }
        web = WebView(this).apply {
            setBackgroundColor(PAPER)
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.mediaPlaybackRequiresUserGesture = true
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    assets.shouldInterceptRequest(request.url)

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (request.url.host == HOST) return false
                    // Anything outside Commonplace opens in the phone's browser.
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                    return true
                }
            }
            webChromeClient = Chrome()
            addJavascriptInterface(Bridge(), "CommonplaceAndroid")
        }
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        // Keep the page clear of the status bar, the camera cut-out, the gesture bar and the keyboard.
        root.setOnApplyWindowInsetsListener { v, insets ->
            val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
            v.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsets.CONSUMED
        }
        setContentView(root)
        // Back goes back a screen in Commonplace, and leaves from the first one.
        if (Build.VERSION.SDK_INT >= 33) {
            onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { back() }
        }
        takeShare(intent)
        if (savedInstanceState != null) web.restoreState(savedInstanceState) else web.loadUrl(START + routeOf(intent))
    }

    private fun back() {
        if (web.canGoBack()) web.goBack() else finish()
    }

    // Android 12 still uses the older back key hook.
    @Deprecated("Android 13 and later use the callback above.")
    override fun onBackPressed() = back()

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (takeShare(intent)) {
            web.evaluateJavascript("window.dispatchEvent(new Event('commonplace-shared'));", null)
            return
        }
        val route = routeOf(intent)
        if (route.isNotEmpty()) web.evaluateJavascript("location.hash = ${JSONObject.quote(route)};", null)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }


    /** Something shared to Commonplace: kept until the page asks for it. True if there was one. */
    private fun takeShare(intent: Intent?): Boolean {
        if (intent?.action != Intent.ACTION_SEND) return false
        val text = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
        val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT).orEmpty()
        val json = JSONObject().put("text", text).put("subject", subject)
        @Suppress("DEPRECATION") val stream = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
        if (stream != null && intent.type.orEmpty().startsWith("image/")) {
            // Only the latest shared photo is kept.
            sharedDir.listFiles()?.forEach { it.delete() }
            val name = "shared-${System.currentTimeMillis()}.${extensionOf(stream)}"
            val ok = runCatching {
                contentResolver.openInputStream(stream)?.use { input -> File(sharedDir, name).outputStream().use { input.copyTo(it) } } != null
            }.getOrDefault(false)
            if (!ok) {
                Toast.makeText(this, "That photo couldn't be opened", Toast.LENGTH_SHORT).show()
                return false
            }
            json.put("photo", "https://$HOST/shared/$name").put("name", name)
        } else if (text.isBlank() && subject.isBlank()) return false
        shared = json.toString()
        // Opened by a share: no going back into the other app's history.
        intent.action = Intent.ACTION_MAIN
        return true
    }

    private fun extensionOf(uri: Uri): String {
        val name = runCatching {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
        }.getOrNull().orEmpty()
        val ext = name.substringAfterLast('.', "").lowercase()
        return if (ext in setOf("jpg", "jpeg", "png", "webp", "heic", "gif")) ext else "jpg"
    }

    private fun hasCamera() = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    private inner class Chrome : WebChromeClient() {
        /** The barcode scanner asks for the camera: Android's own permission first, once. */
        override fun onPermissionRequest(request: PermissionRequest) = runOnUiThread {
            if (!request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) return@runOnUiThread request.deny()
            if (hasCamera()) request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
            else {
                pendingPermission?.deny()
                pendingPermission = request
                requestPermissions(arrayOf(Manifest.permission.CAMERA), ASK_CAMERA_FOR_SCAN)
            }
        }

        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            fileChooser?.onReceiveValue(null)
            fileChooser = callback
            chooserParams = params
            val images = params.acceptTypes.any { it.startsWith("image") }
            // Taking a photo needs the camera permission (the app has asked for it); ask first, then carry on.
            if (images && !hasCamera()) {
                requestPermissions(arrayOf(Manifest.permission.CAMERA), ASK_CAMERA_FOR_PHOTO)
                return true
            }
            return openChooser()
        }
    }

    /** Android's picker, and for photos the camera as well (or only, for "Take a photo"). */
    private fun openChooser(): Boolean {
        val params = chooserParams ?: return false
        val images = params.acceptTypes.any { it.startsWith("image") }
        val multiple = params.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE
        val accept = params.acceptTypes.filter { it.isNotBlank() }
        val pick = Intent(if (images) Intent.ACTION_GET_CONTENT else Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(if (images) "image/*" else if (accept.size == 1 && accept[0].contains('/')) accept[0] else "*/*")
            .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
        cameraFile = null
        val camera = if (images && hasCamera()) {
            val file = File(cacheDir, "camera").apply { mkdirs() }.let { File(it, "photo-${System.currentTimeMillis()}.jpg") }
            cameraFile = file
            val out = FileProvider.getUriForFile(this, "$packageName.files", file)
            cameraUri = out
            Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, out)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
        } else null
        val launch = when {
            camera != null && params.isCaptureEnabled -> camera
            camera != null -> Intent.createChooser(pick, "Add a photo").putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(camera))
            else -> pick
        }
        return runCatching { @Suppress("DEPRECATION") startActivityForResult(launch, PICK_FILE); true }.getOrElse {
            fileChooser?.onReceiveValue(null)
            fileChooser = null
            false
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, results)
        val granted = results.firstOrNull() == PackageManager.PERMISSION_GRANTED
        when (requestCode) {
            ASK_CAMERA_FOR_SCAN -> {
                val request = pendingPermission
                pendingPermission = null
                if (granted) request?.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) else request?.deny()
            }
            // Without the camera, the picker still offers your photos.
            ASK_CAMERA_FOR_PHOTO -> openChooser()
        }
    }

    @Deprecated("Uses the platform Activity result call, as this app has no AndroidX activity library.")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION") super.onActivityResult(requestCode, resultCode, data)
        when (requestCode) {
            PICK_FILE -> {
                val picked = mutableListOf<Uri>()
                if (resultCode == RESULT_OK) {
                    data?.clipData?.let { c -> for (i in 0 until c.itemCount) picked += c.getItemAt(i).uri }
                    if (picked.isEmpty()) data?.data?.let { picked += it }
                    val cam = cameraFile
                    if (picked.isEmpty() && cam != null && cam.length() > 0) cameraUri?.let { picked += it }
                }
                fileChooser?.onReceiveValue(if (picked.isEmpty()) null else picked.toTypedArray())
                fileChooser = null
                chooserParams = null
            }
            SAVE_FILE -> {
                val text = pendingSave
                pendingSave = null
                val uri = data?.data
                if (resultCode == RESULT_OK && uri != null && text != null) {
                    val ok = runCatching { contentResolver.openOutputStream(uri)?.use { it.write(text.toByteArray()) } }.isSuccess
                    Toast.makeText(this, if (ok) "Saved" else "That didn't save", Toast.LENGTH_SHORT).show()
                }
            }
        }
    }

    /** What Commonplace's pages can ask of the app. */
    inner class Bridge {
        @JavascriptInterface
        fun saveFile(name: String, mime: String, text: String) = runOnUiThread {
            pendingSave = text
            val save = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(mime.ifBlank { "application/octet-stream" }).putExtra(Intent.EXTRA_TITLE, name)
            @Suppress("DEPRECATION") startActivityForResult(save, SAVE_FILE)
        }

        /** What was shared to the app, once. */
        @JavascriptInterface
        fun takeShared(): String {
            val s = shared
            shared = ""
            return s
        }
    }

    companion object {
        private const val HOST = "appassets.androidplatform.net"
        private const val START = "https://$HOST/assets/www/index.html"
        private const val PICK_FILE = 41
        private const val SAVE_FILE = 42
        private const val ASK_CAMERA_FOR_SCAN = 43
        private const val ASK_CAMERA_FOR_PHOTO = 44
        private val PAPER = Color.parseColor("#F5F6F8")

        /** A shortcut's place in the app ("#/capture/note"), or today. */
        private fun routeOf(intent: Intent?): String {
            val route = intent?.getStringExtra("route").orEmpty()
            return if (route.startsWith("#/")) route else ""
        }
    }
}
