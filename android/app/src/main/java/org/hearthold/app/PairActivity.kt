package org.hearthold.app

import android.Manifest
import android.animation.ObjectAnimator
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.HapticFeedbackConstants
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.inputmethod.InputMethodManager
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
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

/** Connects this phone to a box: the QR code of « box devices add », or the address under it. */
class PairActivity : ComponentActivity() {
    private lateinit var frame: FrameLayout
    private lateinit var house: HouseView
    private lateinit var words: LinearLayout
    private val reader = Executors.newSingleThreadExecutor()
    private var provider: ProcessCameraProvider? = null
    private var scanning = false
    private var writing = false
    private var forGood = false   // refused for good: the button leads to the settings
    private var typed = ""
    private val camera = registerForActivityResult(RequestPermission()) {
        forGood = !it && !shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)
        if (it) scan() else Pairing.fail(Problem.CAMERA)
    }
    private val network = registerForActivityResult(RequestPermission()) {
        forGood = HomeNetwork.forGood(this)
        if (it) Pairing.go(this) else Pairing.fail(Problem.HOME_NETWORK)
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if (Build.VERSION.SDK_INT >= 30) window.setDecorFitsSystemWindows(false)   // the sky goes up to the top
        frame = FrameLayout(this).apply { setBackgroundColor(getColor(R.color.page)) }
        setContentView(frame)
        typed = state?.getString(TYPED).orEmpty()
        writing = state?.getBoolean(WRITING) == true
        forGood = state?.getBoolean(FOR_GOOD) == true
        if (state?.getBoolean(BUSY) == true && Pairing.step == Pairing.Step.NONE) Pairing.fail(Problem.INTERRUPTED)   // Android stopped the application meanwhile
        onBackPressedDispatcher.addCallback(this) {
            when {
                scanning -> draw()
                Pairing.step == Pairing.Step.FAILED || Pairing.step == Pairing.Step.ASK_NETWORK -> Pairing.forget()
                writing -> { writing = false; draw() }
                else -> finish()
            }
        }
    }

    override fun onStart() {
        super.onStart()
        Pairing.changed = ::draw
        // Back from the settings, where it was allowed.
        val failed = Pairing.problem.takeIf { Pairing.step == Pairing.Step.FAILED }
        if (failed == Problem.HOME_NETWORK && !HomeNetwork.refused(this)) Pairing.go(this)
        else if (failed == Problem.CAMERA && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) scan()
        else if (!scanning) draw()
    }

    override fun onStop() { if (Pairing.changed == ::draw) Pairing.changed = null; super.onStop() }

    override fun onSaveInstanceState(out: Bundle) {
        super.onSaveInstanceState(out)
        out.putString(TYPED, typed.substringBefore('#'))   // never the code
        out.putBoolean(WRITING, writing)
        out.putBoolean(FOR_GOOD, forGood)
        out.putBoolean(BUSY, Pairing.step == Pairing.Step.SEARCH || Pairing.step == Pairing.Step.CHECK)
    }

    /** What the screen shows is only ever drawn from [Pairing]. */
    private fun draw() {
        if (isFinishing || isDestroyed) return
        scene()
        when (Pairing.step) {
            Pairing.Step.NONE -> if (writing) write() else welcome()
            Pairing.Step.ASK_NETWORK -> say(title(R.string.home_network_ask), text(getString(R.string.home_network_what)),
                button(R.string.go_on) { network.launch(HomeNetwork.PERMISSION) }, quiet(R.string.cancel) { Pairing.forget() })
            Pairing.Step.SEARCH -> step(R.string.step_search, 0f)
            Pairing.Step.CHECK -> step(R.string.step_check, 1f)
            Pairing.Step.DONE -> {
                step(R.string.step_done, 2f)
                frame.postDelayed({ if (!isDestroyed && Pairing.step == Pairing.Step.DONE) enter() }, 1300)
            }
            Pairing.Step.FAILED -> failed(Pairing.problem)
        }
    }

    private fun enter() {
        Pairing.forget()
        startActivity(Intent(this, MainActivity::class.java).putExtra(MainActivity.PAIRED, true).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP))
        finish()
    }

    private fun welcome() = say(title(R.string.pair_title), text(getString(R.string.pair_how)), command(),
        button(R.string.scan) { camera.launch(Manifest.permission.CAMERA) }, quiet(R.string.by_hand) { writing = true; draw() })

    /** What is typed on the box, letter for letter. */
    private fun command() = text(COMMAND, 16f).apply {
        typeface = Typeface.MONOSPACE
        background = shape(R.color.wash, 12)
        setPadding(dp(14), dp(10), dp(14), dp(10))
        setTextIsSelectable(true)
    }

    private fun write() {
        val input = EditText(this).apply {
            setText(typed)
            contentDescription = getString(R.string.address)
            hint = "https://…/home/#…"
            textSize = 16f
            setTextColor(getColor(R.color.ink))
            setHintTextColor(getColor(R.color.soft))
            maxLines = 4
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS or InputType.TYPE_TEXT_FLAG_MULTI_LINE
            background = shape(R.color.card, 14).apply { setStroke(dp(2), getColor(R.color.line)) }
            setPadding(dp(14), dp(14), dp(14), dp(14))
            addTextChangedListener(object : android.text.TextWatcher {
                override fun beforeTextChanged(s: CharSequence, a: Int, b: Int, c: Int) = Unit
                override fun onTextChanged(s: CharSequence, a: Int, b: Int, c: Int) = Unit
                override fun afterTextChanged(s: android.text.Editable) { typed = s.toString() }
            })
        }
        say(title(R.string.write_title), text(getString(R.string.write_how)), input,
            button(R.string.connect) { Pairing.begin(this, typed) }, quiet(R.string.scan) { writing = false; camera.launch(Manifest.permission.CAMERA) })
        input.setSelection(input.length())
        input.post { if (input.requestFocus()) getSystemService(InputMethodManager::class.java).showSoftInput(input, 0) }
    }

    private fun step(what: Int, lights: Float) {
        val said = title(what).apply { accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        if (words.tag != STEPS) {
            say(said, ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
                isIndeterminate = true
                indeterminateTintList = ColorStateList.valueOf(getColor(R.color.brand))
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            })
            words.tag = STEPS
        } else (words.getChildAt(0) as android.widget.TextView).setText(what)
        if (lights == 2f) { words.removeViewAt(1); words.addView(text(getString(R.string.done_what)), LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(12) }) }
        ObjectAnimator.ofFloat(house, "lights", house.lights, lights).setDuration(450).start()   // at once when the phone wants no motion
    }

    private fun failed(p: Problem) {
        val panel = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = shape(R.color.ember_wash, 20)
            setPadding(dp(18), dp(16), dp(18), dp(18))
            addView(text(getString(p.title), 21f, 850, R.color.ember).apply { isAccessibilityHeading = true })
            addView(text(getString(if (p == Problem.HOME_NETWORK && forGood) R.string.home_network_settings else if (p == Problem.CAMERA && forGood) R.string.camera_settings else p.what)),
                LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) })
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_ASSERTIVE
        }
        val settings = forGood && (p == Problem.HOME_NETWORK || p == Problem.CAMERA)
        say(panel, button(if (settings) R.string.settings else p.action) {
            when {
                settings -> HomeNetwork.settings(this)
                p == Problem.HOME_NETWORK -> network.launch(HomeNetwork.PERMISSION)
                p == Problem.UNREACHABLE || p == Problem.NOT_THE_BOX -> Pairing.go(this)
                else -> camera.launch(Manifest.permission.CAMERA)
            }
        }, if (p == Problem.HOME_NETWORK) quiet(R.string.cancel) { Pairing.forget() } else quiet(R.string.by_hand) { writing = true; Pairing.forget() })
    }

    /** The house above, the words below; side by side on a screen that lies down. */
    private fun scene() {
        if (!scanning && this::words.isInitialized && words.isAttachedToWindow) return
        fill()
        val wide = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        house = HouseView(this)
        words = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = if (wide) Gravity.CENTER_VERTICAL else Gravity.TOP }
        if (!wide) words.minimumHeight = (resources.displayMetrics.heightPixels * 0.4f).toInt()   // the house stays in its place from one step to the next
        val all = LinearLayout(this).apply {
            orientation = if (wide) LinearLayout.HORIZONTAL else LinearLayout.VERTICAL
            if (!wide) { addView(house, LinearLayout.LayoutParams(-1, 0, 1f)); addView(words, LinearLayout.LayoutParams(-1, -2).apply { topMargin = -dp(30) }) }
        }
        val scroll = ScrollView(this).apply { isFillViewport = true }
        if (wide) {
            scroll.addView(words)
            all.addView(house, LinearLayout.LayoutParams(0, -1, 1f))
            all.addView(scroll, LinearLayout.LayoutParams(0, -1, 1.2f))
        } else { house.minimumHeight = dp(180); scroll.addView(all) }
        // The words lie on the picture like the page of the household does: a sheet with round corners.
        words.background = GradientDrawable().apply { setColor(getColor(R.color.page)); if (!wide) { val r = dp(32).toFloat(); cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f) } }
        val root = if (wide) all else scroll
        root.setOnApplyWindowInsetsListener { _, given ->
            val side = if (wide) 28 else 24
            if (Build.VERSION.SDK_INT >= 30) {
                val i = given.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                words.setPadding(dp(side) + if (wide) 0 else i.left, if (wide) i.top + dp(16) else dp(26), dp(side) + i.right, dp(16) + if (wide) i.bottom else 0)
                scroll.setPadding(0, 0, 0, if (wide) 0 else i.bottom)
                WindowInsets.CONSUMED
            } else { words.setPadding(dp(side), dp(if (wide) 16 else 26), dp(side), dp(16)); given }
        }
        frame.addView(root, FrameLayout.LayoutParams(-1, -1))
        root.requestApplyInsets()
        bars(light = resources.getBoolean(R.bool.light))
    }

    private fun say(vararg what: View) {
        words.tag = null
        words.removeAllViews()
        house.lights = 0f
        what.forEachIndexed { i, v -> words.addView(v, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(if (i == 0) 0 else 12) }) }
    }

    private fun fill() {
        scanning = false
        provider?.unbindAll()
        provider = null
        frame.removeAllViews()
    }

    private fun bars(light: Boolean) {
        if (Build.VERSION.SDK_INT < 30) return
        val both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        window.insetsController?.setSystemBarsAppearance(if (light) both else 0, both)
    }

    private fun scan() {
        Pairing.forget()
        fill()
        scanning = true
        bars(light = false)
        val view = PreviewView(this)
        frame.addView(view, FrameLayout.LayoutParams(-1, -1))
        val aim = Aim(this)
        frame.addView(aim, FrameLayout.LayoutParams(-1, -1))
        val hint = text(getString(R.string.aim), 21f, 800).apply { setTextColor(Color.WHITE); gravity = Gravity.CENTER; accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE }
        val leave = quiet(R.string.cancel) { draw() }.apply { setTextColor(Color.WHITE) }
        val over = FrameLayout(this).apply {
            respectSystemBars()
            addView(hint, FrameLayout.LayoutParams(-1, -2, Gravity.TOP).apply { setMargins(dp(24), dp(28), dp(24), 0) })
            addView(leave, FrameLayout.LayoutParams(-2, -2, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL).apply { bottomMargin = dp(20) })
        }
        frame.addView(over, FrameLayout.LayoutParams(-1, -1))
        over.requestApplyInsets()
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
                    if (said != null && once.compareAndSet(false, true)) runOnUiThread {
                        if (!isDestroyed && view.parent != null) {
                            view.performHapticFeedback(if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY)
                            Pairing.begin(this, said)
                        }
                    }
                }
                p.unbindAll()
                p.bindToLifecycle(this, CameraSelector.DEFAULT_BACK_CAMERA, preview, look)
                provider = p
            } catch (_: Exception) { Pairing.fail(Problem.CAMERA_BROKEN) }
        }, mainExecutor)
    }

    override fun onDestroy() { reader.shutdown(); super.onDestroy() }

    /** The frame to put the code in. The code is read anywhere in the picture: it only helps the hand. */
    private class Aim(c: ComponentActivity) : View(c) {
        private val dark = Paint().apply { color = Color.argb(150, 20, 10, 30) }
        private val corner = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = c.getColor(R.color.glow); style = Paint.Style.STROKE; strokeWidth = c.dp(5).toFloat(); strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
        private val round = c.dp(28).toFloat()
        private val arm = c.dp(26).toFloat()
        init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }

        override fun onDraw(canvas: Canvas) {
            val side = minOf(width, height) * 0.68f
            val x = (width - side) / 2
            val y = (height - side) / 2
            canvas.drawPath(Path().apply { fillType = Path.FillType.EVEN_ODD; addRect(0f, 0f, width.toFloat(), height.toFloat(), Path.Direction.CW); addRoundRect(x, y, x + side, y + side, round, round, Path.Direction.CW) }, dark)
            for (turn in 0..3) {
                canvas.save()
                canvas.rotate(90f * turn, width / 2f, height / 2f)
                canvas.drawPath(Path().apply { moveTo(x, y + round + arm); lineTo(x, y + round); arcTo(x, y, x + 2 * round, y + 2 * round, 180f, 90f, false); lineTo(x + round + arm, y) }, corner)
                canvas.restore()
            }
        }
    }

    private companion object {
        const val COMMAND = "sudo box devices add"
        const val TYPED = "typed"
        const val WRITING = "writing"
        const val FOR_GOOD = "for good"
        const val BUSY = "busy"
        const val STEPS = "steps"
    }
}
