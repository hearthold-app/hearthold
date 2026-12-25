package org.hearthold.app

import android.app.Activity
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

private fun Activity.dp(n: Int) = (n * resources.displayMetrics.density).toInt()

fun Activity.column(vararg children: View) = LinearLayout(this).apply {
    orientation = LinearLayout.VERTICAL
    gravity = Gravity.CENTER
    setPadding(dp(24), dp(24), dp(24), dp(24))
    children.forEach { addView(it, LinearLayout.LayoutParams(-1, -2).apply { topMargin = dp(12) }) }
}

fun Activity.text(what: CharSequence, size: Float = 16f) = TextView(this).apply { text = what; textSize = size }

fun Activity.button(what: Int, tap: () -> Unit) = Button(this).apply { setText(what); setOnClickListener { tap() } }

fun Activity.messageView(what: Int, action: Int, tap: () -> Unit) = column(text(getString(what)), button(action, tap))
