package org.hearthold.app

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import java.io.IOException
import javax.net.ssl.SSLException
import kotlin.concurrent.thread

/** What went wrong, and what to do about it. */
enum class Problem(val title: Int, val what: Int, val action: Int) {
    UNREACHABLE(R.string.unreachable_title, R.string.unreachable_what, R.string.retry),
    NOT_THE_BOX(R.string.not_the_box_title, R.string.not_the_box_what, R.string.retry),
    CODE(R.string.code_title, R.string.code_what, R.string.scan_new),
    BAD_LINK(R.string.bad_link_title, R.string.bad_link_what, R.string.scan),
    NO_FINGERPRINT(R.string.no_fingerprint_title, R.string.no_fingerprint_what, R.string.scan),
    CAMERA(R.string.no_camera_title, R.string.no_camera_what, R.string.allow),
    CAMERA_BROKEN(R.string.no_camera_title, R.string.camera_broken_what, R.string.retry),
    HOME_NETWORK(R.string.home_network_title, R.string.home_network_refused, R.string.allow),
    INTERRUPTED(R.string.interrupted_title, R.string.interrupted_what, R.string.scan),
}

/** The connection under way. It belongs to no screen: one drawn again, or opened twice, always finds how it ended. Main thread only. */
internal object Pairing {
    enum class Step { NONE, ASK_NETWORK, SEARCH, CHECK, DONE, FAILED }

    var step = Step.NONE
        private set
    var problem = Problem.UNREACHABLE
        private set
    var link: Link? = null
        private set
    var changed: (() -> Unit)? = null
    private val main = Handler(Looper.getMainLooper())

    private var since = 0L

    private fun to(s: Step) { step = s; since = SystemClock.elapsedRealtime(); changed?.invoke() }

    /** This screen is opened to connect again: what ended before is not its business, unless it just failed unseen. */
    fun stale() { if (step == Step.DONE || (step == Step.FAILED && SystemClock.elapsedRealtime() - since > FRESH)) forget() }

    fun forget() { link = null; to(Step.NONE) }

    fun fail(p: Problem) { problem = p; to(Step.FAILED) }

    fun begin(c: Context, said: String) {
        val l = Link.parse(said)
        if (l == null) { fail(Problem.BAD_LINK); return }
        if (l.fingerprint == null && Link.isLocal(l.host)) { fail(Problem.NO_FINGERPRINT); return }
        link = l
        go(c)
    }

    /** Again, with the same code: it was not used. */
    fun go(c: Context) {
        val l = link ?: return forget()
        if (step == Step.SEARCH || step == Step.CHECK) return
        val app = c.applicationContext
        to(Step.SEARCH)
        thread {
            val end = try {
                if (HomeNetwork.closed(app, l.host)) Step.ASK_NETWORK
                else {
                    var since = SystemClock.elapsedRealtime()
                    fun seen() { Thread.sleep((READ - (SystemClock.elapsedRealtime() - since)).coerceAtLeast(0)); since = SystemClock.elapsedRealtime() }   // the time to read each step
                    Box.pair(app, l) { seen(); main.post { to(Step.CHECK) } }
                    seen()
                    Step.DONE
                }
            }
            catch (_: CodeRefused) { Problem.CODE }
            catch (_: NotTheBox) { Problem.NOT_THE_BOX }
            catch (_: SSLException) { Problem.NOT_THE_BOX }
            catch (_: IOException) { if (HomeNetwork.refused(app)) Step.ASK_NETWORK else Problem.UNREACHABLE }
            catch (_: Exception) { Problem.UNREACHABLE }
            main.post { if (end is Problem) fail(end) else to(end as Step) }
        }
    }

    private const val READ = 700L
    private const val FRESH = 5 * 60_000L   // as long as a code lives
}
