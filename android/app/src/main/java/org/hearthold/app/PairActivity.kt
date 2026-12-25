package org.hearthold.app

import android.Manifest
import android.content.Intent
import android.os.Bundle
import android.text.InputType
import android.view.View
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ScrollView
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.SSLException
import kotlin.concurrent.thread

/** Connects this phone to a box: the QR code of « box devices add », or the address under it. */
class PairActivity : ComponentActivity() {
    private lateinit var frame: FrameLayout
    private val reader = Executors.newSingleThreadExecutor()
    private var provider: ProcessCameraProvider? = null
    private var scanning = false
    private var typed = ""
    private val allowed = registerForActivityResult(RequestPermission()) { if (it) scan() else form(R.string.no_camera) }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        frame = FrameLayout(this).apply { respectSystemBars() }
        setContentView(frame)
        form()
        onBackPressedDispatcher.addCallback(this) { if (scanning) form() else finish() }
    }

    private fun fill(v: View) {
        scanning = false
        provider?.unbindAll()
        provider = null
        frame.removeAllViews()
        frame.addView(v, FrameLayout.LayoutParams(-1, -1))
    }

    private fun form(problem: Int? = null) {
        val input = EditText(this).apply {
            setText(typed)
            hint = "https://…/home/#…"
            maxLines = 4
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS or InputType.TYPE_TEXT_FLAG_MULTI_LINE
        }
        val views = listOfNotNull(
            text(getString(R.string.pair_title), 26f),
            problem?.let { text(getString(it)).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE } },
            text(getString(R.string.pair_how)),
            button(R.string.scan) { allowed.launch(Manifest.permission.CAMERA) },
            text(getString(R.string.or_type)), input,
            button(R.string.connect) { typed = input.text.toString(); connect(typed) })
        fill(ScrollView(this).apply { isFillViewport = true; addView(column(*views.toTypedArray())) })
    }

    private fun scan() {
        val view = PreviewView(this)
        fill(view)
        scanning = true
        val coming = ProcessCameraProvider.getInstance(this)
        coming.addListener({
            if (isDestroyed || view.parent == null) return@addListener
            try {
                val p = coming.get()
                val once = AtomicBoolean()
                val preview = Preview.Builder().build().apply { surfaceProvider = view.surfaceProvider }
                val look = ImageAnalysis.Builder().build()
                look.setAnalyzer(reader) { image ->
                    val said = image.use { Qr.read(it) }
                    if (said != null && once.compareAndSet(false, true)) runOnUiThread { if (!isDestroyed && view.parent != null) connect(said) }
                }
                p.unbindAll()
                p.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, preview, look)
                provider = p
            } catch (_: Exception) { form(R.string.no_camera) }
        }, mainExecutor)
    }

    private fun connect(said: String) {
        val link = Link.parse(said)
        if (link == null) { form(R.string.bad_link); return }
        if (link.fingerprint == null && Link.isLocal(link.host)) { form(R.string.no_fingerprint); return }
        fill(column(text(getString(R.string.connecting))))
        val app = applicationContext
        thread {
            val problem = try { Box.pair(app, link); null }
            catch (_: CodeRefused) { R.string.code_refused }
            catch (_: NotTheBox) { R.string.not_the_box }
            catch (_: SSLException) { R.string.not_the_box }
            catch (_: Exception) { R.string.unreachable }
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                if (problem != null) form(problem)
                else {
                    startActivity(Intent(this, MainActivity::class.java).putExtra(MainActivity.PAIRED, true).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP))
                    finish()
                }
            }
        }
    }

    override fun onDestroy() { reader.shutdown(); super.onDestroy() }
}
