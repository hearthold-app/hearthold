package org.hearthold.app

import android.animation.ObjectAnimator
import android.app.Activity
import android.content.Context
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView

/** Nothing goes under a system bar, a notch or the keyboard. */
fun View.respectSystemBars() = setOnApplyWindowInsetsListener { v, all ->
    if (Build.VERSION.SDK_INT >= 30) {
        val i = all.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
        v.setPadding(i.left, i.top, i.right, i.bottom)
        WindowInsets.CONSUMED
    } else {
        @Suppress("DEPRECATION") v.setPadding(all.systemWindowInsetLeft, all.systemWindowInsetTop, all.systemWindowInsetRight, all.systemWindowInsetBottom)
        @Suppress("DEPRECATION") all.consumeSystemWindowInsets()
    }
}

// The colours, the letters and the shapes are the ones of the page: src/home/style.css.

internal fun Context.dp(n: Int) = (n * resources.displayMetrics.density).toInt()

internal fun Context.shape(color: Int, round: Int) = GradientDrawable().apply { setColor(getColor(color)); cornerRadius = dp(round).toFloat() }

/** Nunito, as in the page; [weight]: 200 to 1000. */
internal fun TextView.letters(weight: Int) {
    typeface = resources.getFont(R.font.nunito)
    fontVariationSettings = "'wght' $weight"
}

fun Activity.column(vararg children: View) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    gravity = Gravity.CENTER_VERTICAL
    setPadding(dp(24), dp(24), dp(24), dp(24))
    children.forEach { addView(it, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(12) }) }
}

fun Context.text(what: CharSequence, size: Float = 17f, weight: Int = 550, color: Int = R.color.ink) = TextView(this).apply {
    text = what
    textSize = size
    setTextColor(getColor(color))
    letters(weight)
}

fun Context.title(what: Int) = title(getString(what))

fun Context.title(what: CharSequence) = text(what, 28f, 900).apply { isAccessibilityHeading = true }

/** What the screen is for: one at most. */
fun Context.button(what: Int, tap: () -> Unit) = press(what, tap, R.color.on_brand, shape(R.color.brand, 18), 750)

/** The other ways. */
fun Context.quiet(what: Int, tap: () -> Unit) = press(what, tap, R.color.brand, null, 700)

private fun Context.press(what: Int, tap: () -> Unit, ink: Int, under: GradientDrawable?, weight: Int) = Button(this).apply {
    setText(what)
    textSize = 17f
    isAllCaps = false
    letterSpacing = 0f
    stateListAnimator = null
    letters(weight)
    setTextColor(getColor(ink))
    minHeight = dp(if (under == null) 48 else 56)
    setPadding(dp(16), dp(10), dp(16), dp(10))
    background = RippleDrawable(ColorStateList.valueOf(getColor(R.color.press)), under, shape(R.color.brand, 18))
    setOnClickListener { tap() }
}

/** One thing to say, and what to do about it. */
fun Activity.messageView(what: Int, action: Int, tap: () -> Unit) = houseWith(text(getString(what), 20f, 750), button(action, tap))

fun Activity.houseWith(vararg words: View) = HouseLayout(this, false).apply { say(*words) }

/** What takes a while, without a number. */
fun Context.waiting() = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
    isIndeterminate = true
    indeterminateTintList = ColorStateList.valueOf(getColor(R.color.brand))
    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
}

/** What went wrong, in a box one cannot miss. */
fun Context.trouble(title: CharSequence, what: CharSequence) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    background = shape(R.color.ember_wash, 20)
    setPadding(dp(18), dp(16), dp(18), dp(18))
    addView(text(title, 21f, 850, R.color.ember).apply { isAccessibilityHeading = true })
    addView(text(what), LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(6) })
    accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_ASSERTIVE
}

/** Keeps its screen out of the system bars, and gives the one of the hour the colour of what comes right under it: the sky goes up to the top. */
class Bars(private val screen: Activity) : FrameLayout(screen) {
    private val paint = Paint()
    var sky = 0
        set(v) {
            if (field == v) return
            field = v
            paint.color = v
            invalidate()
            if (Build.VERSION.SDK_INT < 35) @Suppress("DEPRECATION") { screen.window.statusBarColor = v }
            if (Build.VERSION.SDK_INT >= 30) {
                screen.window.decorView   // makes it: without it, Android fails on the next line
                val dark = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                screen.window.insetsController?.setSystemBarsAppearance(if (Color.luminance(v) > 0.3f) dark else 0, dark)
            }
        }

    init { setWillNotDraw(false); respectSystemBars() }

    override fun onDraw(canvas: Canvas) = canvas.drawRect(0f, 0f, width.toFloat(), paddingTop.toFloat(), paint)
}

/** The house above, the words below; side by side on a screen that lies down. [edge]: under the system bars too, else inside [Bars]. */
class HouseLayout(private val c: Activity, edge: Boolean) : FrameLayout(c) {
    val house = HouseView(c)
    val words = LinearLayout(c).apply { orientation = LinearLayout.VERTICAL }

    init {
        val wide = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
        setBackgroundColor(c.getColor(R.color.page))
        // The words lie on the picture like the page of the household does: a sheet with round corners.
        val r = c.dp(32).toFloat()
        words.background = GradientDrawable().apply { setColor(c.getColor(R.color.page)); if (!wide) cornerRadii = floatArrayOf(r, r, r, r, 0f, 0f, 0f, 0f) }
        words.gravity = if (wide) Gravity.CENTER_VERTICAL else Gravity.TOP
        val scroll = ScrollView(c).apply { isFillViewport = true }
        if (wide) {
            scroll.addView(words)
            addView(LinearLayout(c).apply { addView(house, LinearLayout.LayoutParams(0, -1, 1f)); addView(scroll, LinearLayout.LayoutParams(0, -1, 1.2f)) }, LayoutParams(-1, -1))
        } else {
            house.minimumHeight = c.dp(180)
            words.minimumHeight = (resources.displayMetrics.heightPixels * 0.4f).toInt()   // the house stays in its place from one step to the next
            scroll.addView(LinearLayout(c).apply {
                orientation = LinearLayout.VERTICAL
                addView(house, LinearLayout.LayoutParams(-1, 0, 1f))
                addView(words, LinearLayout.LayoutParams(-1, -2).apply { topMargin = -c.dp(30) })
            })
            addView(scroll, LayoutParams(-1, -1))
        }
        val side = c.dp(if (wide) 28 else 24)
        fun room(left: Int, top: Int, right: Int, bottom: Int) {
            words.setPadding(side + if (wide) 0 else left, if (wide) top + c.dp(16) else c.dp(26), side + right, c.dp(16) + if (wide) bottom else 0)
            scroll.setPadding(0, 0, 0, if (wide) 0 else bottom)
        }
        room(0, 0, 0, 0)
        if (edge && Build.VERSION.SDK_INT >= 30) setOnApplyWindowInsetsListener { _, given ->
            val i = given.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
            room(i.left, i.top, i.right, i.bottom)
            WindowInsets.CONSUMED
        }
    }

    fun say(vararg what: View) {
        words.tag = null
        words.removeAllViews()
        house.lights = 0f
        what.forEachIndexed { i, v -> words.addView(v, LinearLayout.LayoutParams(-1, -2).apply { topMargin = c.dp(if (i == 0) 0 else 12) }) }
    }

    /** The windows are lit one after the other; at once when the phone wants no motion. */
    fun light(to: Float) = ObjectAnimator.ofFloat(house, "lights", house.lights, to).setDuration(450).start()
}

/** The house of the first screen of the page. Its windows are lit with [lights]: 0 none, 1 the one of the attic, 2 all of them. */
class HouseView(c: Context) : View(c) {
    private val parts = listOf(R.drawable.scene, R.drawable.attic, R.drawable.lit).map { c.getDrawable(it)!!.mutate() }
    var lights = 0f
        set(v) { field = v; invalidate() }

    init { importantForAccessibility = IMPORTANT_FOR_ACCESSIBILITY_NO }

    override fun onDraw(canvas: Canvas) {
        // Always the size of the width: the house does not move when the words change. The sky gives or takes the rest.
        canvas.drawColor(context.getColor(R.color.sky1))
        val h = (HIGH / WIDE * width).toInt()
        parts.forEachIndexed { i, d ->
            d.alpha = if (i == 0) 255 else ((lights - (i - 1)).coerceIn(0f, 1f) * 255).toInt()
            d.setBounds(0, height - h, width, height)
            d.draw(canvas)
        }
    }

    private companion object { const val WIDE = 390f; const val HIGH = 432f }
}
