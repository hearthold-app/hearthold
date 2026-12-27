package org.hearthold.app

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK
import android.hardware.biometrics.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import android.hardware.biometrics.BiometricPrompt
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeProvider
import android.webkit.WebView
import android.widget.FrameLayout

/** Open or locked, for all the screens together. Main thread only; [now] never goes back, whatever the clock of the phone says. */
internal class Door(private val now: () -> Long) {
    var open = false
        private set
    private var screens = 0
    private var left = 0L

    /** A screen comes. Another one still there: the application was never left. */
    fun enter() { if (screens++ == 0 && now() - left > AWAY) open = false }
    fun leave() { if (--screens == 0) left = now() }
    fun unlock() { open = true }

    companion object { const val AWAY = 60_000L }   // the time to choose a file, or to read a code elsewhere
}

/** Is there a code, a pattern or a fingerprint on this phone? Without one, there is nothing to ask for. */
internal fun hasScreenLock(c: Context) = c.getSystemService(KeyguardManager::class.java).isDeviceSecure

/** A screen that shows what belongs to the household: nothing of it before the phone recognised its owner. */
abstract class LockedActivity : Activity() {
    protected lateinit var frame: FrameLayout   // what the screen shows; put away as long as it is locked
    private lateinit var cover: FrameLayout
    private lateinit var bars: Bars
    /** The colour of the top of what is in [frame]. */
    protected var sky = 0
        set(v) { field = v; if (!closed()) bars.sky = v }
    private var asking: CancellationSignal? = null
    private var refused = false   // asked, and not recognised: from now on after a tap only

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        // The list of the last applications shows a picture of the screen.
        if (Build.VERSION.SDK_INT >= 33) setRecentsScreenshotEnabled(false)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)   // see draw()
        frame = object : FrameLayout(this) {
            /** What a page announces by itself: not under the cover. */
            override fun requestSendAccessibilityEvent(child: View, event: AccessibilityEvent) = !closed() && super.requestSendAccessibilityEvent(child, event)
        }
        cover = FrameLayout(this).apply { setBackgroundColor(getColor(R.color.page)); isClickable = true }   // opaque, and no touch goes through
        bars = Bars(this).apply { addView(frame); addView(cover) }
        setContentView(bars)
        sky = getColor(R.color.page)
    }

    override fun onStart() { super.onStart(); door.enter(); draw() }

    override fun onResume() { super.onResume(); if (closed() && !refused && !isFinishing) ask() }

    override fun onStop() {
        door.leave()
        if (asking == null) refused = false
        super.onStop()
    }

    override fun onDestroy() { asking?.cancel(); super.onDestroy() }

    /** The screen has just been covered: a window of its own above it is to be closed. */
    protected open fun locked() = Unit

    internal fun closed() = !door.open && hasScreenLock(this)

    private fun draw() {
        val closed = closed()
        // The page is drawn under the cover while the phone asks for the code: its first drawing is slow, and would freeze the screen once opened.
        // Nobody reaches it meanwhile: neither the eyes, nor a finger, nor a keyboard, nor what reads the screen aloud.
        frame.descendantFocusability = if (closed) ViewGroup.FOCUS_BLOCK_DESCENDANTS else ViewGroup.FOCUS_AFTER_DESCENDANTS
        frame.importantForAccessibility = if (closed) View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS else View.IMPORTANT_FOR_ACCESSIBILITY_AUTO
        // The assistant of Android is given the text of a page, even covered, and a shared screen its picture: this flag refuses both.
        // Before Android 13 it stays, for the list of the last applications.
        if (closed) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        else if (Build.VERSION.SDK_INT >= 33) window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
        if (closed) { frame.clearFocus(); locked() }
        cover.visibility = if (closed) View.VISIBLE else View.GONE
        cover.removeAllViews()
        bars.sky = if (closed) getColor(R.color.sky1) else sky
        if (closed) cover.addView(messageView(R.string.locked, R.string.unlock, ::ask))
    }

    private fun ask() {
        if (asking != null) return
        val signal = CancellationSignal()
        asking = signal
        val prompt = BiometricPrompt.Builder(this).setTitle(getString(R.string.locked)).setConfirmationRequired(false).apply {
            if (Build.VERSION.SDK_INT >= 30) setAllowedAuthenticators(BIOMETRIC_WEAK or DEVICE_CREDENTIAL)   // what already opens the phone
            else @Suppress("DEPRECATION") setDeviceCredentialAllowed(true)
        }.build()
        prompt.authenticate(signal, mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
            override fun onAuthenticationSucceeded(r: BiometricPrompt.AuthenticationResult) { asking = null; door.unlock(); draw() }
            override fun onAuthenticationError(code: Int, why: CharSequence) { asking = null; refused = true }
        })
    }

    private companion object { val door = Door(SystemClock::elapsedRealtime) }
}

/** A page of the household. Hidden from accessibility, a view still answers the services that ask for hidden views too: under the
 *  cover, this one has nothing to say to any of them. Or whoever holds the phone would have the page read aloud, without its code. */
class Page(on: LockedActivity) : WebView(on) {
    private val screen: LockedActivity? = on   // null as long as the WebView itself is being made: closed
    private fun closed() = screen?.closed() != false

    override fun getAccessibilityNodeProvider(): AccessibilityNodeProvider? = if (closed()) null else super.getAccessibilityNodeProvider()
    override fun performAccessibilityAction(action: Int, arguments: Bundle?) = !closed() && super.performAccessibilityAction(action, arguments)
}
