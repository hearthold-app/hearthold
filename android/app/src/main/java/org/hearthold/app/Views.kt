package org.hearthold.app

import android.app.Activity
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Canvas
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.widget.Button
import android.widget.LinearLayout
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

fun Context.title(what: Int) = text(getString(what), 28f, 900).apply { isAccessibilityHeading = true }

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

fun Activity.messageView(what: Int, action: Int, tap: () -> Unit) = column(text(getString(what)), button(action, tap))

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
