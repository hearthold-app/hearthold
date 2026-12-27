package org.hearthold.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.webkit.CookieManager
import java.io.IOException
import java.util.Locale
import kotlin.concurrent.thread
import org.json.JSONArray
import org.json.JSONObject

/** The daily message of the box, without Google nor any relay: this phone asks its box from time to time, at home or through the VPN. */
object Notices {
    private const val JOB = 1
    private const val NOTICE = 1
    private const val SILENCED = 2
    private const val CHANNEL = "deadlines"
    private const val EVERY = 60 * 60_000L

    private fun jobs(c: Context) = c.getSystemService(JobScheduler::class.java)
    private fun shade(c: Context) = c.getSystemService(NotificationManager::class.java)

    /** Not on the main thread. The box agrees first. */
    fun start(c: Context, box: Box): Boolean {
        val (code, _) = box.post("push", JSONObject().put("app", true).put("lang", if (Locale.getDefault().language == "fr") "fr" else "en"))
        if (code != 200) return false
        shade(c).createNotificationChannel(NotificationChannel(CHANNEL, c.getString(R.string.notices), NotificationManager.IMPORTANCE_DEFAULT))
        CookieManager.getInstance().flush()
        wanted(c).edit().putBoolean("on", true).commit()
        return schedule(c)
    }

    private fun schedule(c: Context) = jobs(c).schedule(JobInfo.Builder(JOB, ComponentName(c, NoticeJob::class.java)).setPeriodic(EVERY).setPersisted(true)
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build()) == JobScheduler.RESULT_SUCCESS

    private fun wanted(c: Context) = c.getSharedPreferences("notices", Context.MODE_PRIVATE)

    fun on(c: Context) = wanted(c).getBoolean("on", false)

    /** « Force stop » in the settings of the phone takes the job away: opening the application puts it back. */
    fun again(c: Context) { if (on(c) && jobs(c).getPendingJob(JOB) == null) schedule(c) }

    fun stop(c: Context) { wanted(c).edit().clear().apply(); jobs(c).cancel(JOB) }

    /** Not on the main thread. This phone asks no more, whatever the box answers. */
    fun end(c: Context, box: Box): Boolean { stop(c); return box.post("push", JSONObject().put("off", true)).first == 200 }

    /** Not on the main thread. */
    fun look(c: Context) {
        val box = Box.load(c)
        if (box?.cookie() == null) { stop(c); return }
        if (!shade(c).areNotificationsEnabled()) return   // refused in the settings of the phone: nothing is taken for seen
        val (code, body) = box.post("push", JSONObject().put("poll", true))
        if (code == 401) { stop(c); return }              // this phone was disconnected
        wanted(c).edit().remove("told").apply()
        if (code != 200) return
        val notice = JSONObject(body).optJSONObject("notice") ?: return
        show(c, NOTICE, notice.optString("title"), notice.optString("body"))
        box.post("push", JSONObject().put("seen", notice.optJSONArray("keys") ?: JSONArray()))
    }

    /** Not on the main thread. The right on the network of the home was taken back: the messages would stop without a word. Said once. */
    fun silenced(c: Context) {
        val box = Box.load(c) ?: return
        if (wanted(c).getBoolean("told", false) || !HomeNetwork.closed(c, box.tls.host)) return
        wanted(c).edit().putBoolean("told", true).apply()
        show(c, SILENCED, c.getString(R.string.home_network_title), c.getString(R.string.silenced))
    }

    private fun show(c: Context, number: Int, title: String, body: String) {
        val open = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        fun base() = Notification.Builder(c, CHANNEL).setSmallIcon(R.drawable.mark).setContentIntent(open).setAutoCancel(true)
        // On a locked screen that hides what is private: the name of the application only. The same number: announced again, it replaces.
        shade(c).notify(number, base().setContentTitle(title).setContentText(body).setStyle(Notification.BigTextStyle().bigText(body))
            .setVisibility(Notification.VISIBILITY_PRIVATE).setPublicVersion(base().setContentTitle(c.getString(R.string.app)).build()).build())
    }
}

class NoticeJob : JobService() {
    override fun onStartJob(p: JobParameters): Boolean {
        thread {
            try { Notices.look(applicationContext) } catch (_: IOException) { Notices.silenced(applicationContext) /* or away from home: next time */ } catch (_: org.json.JSONException) { }
            jobFinished(p, false)
        }
        return true
    }

    override fun onStopJob(p: JobParameters) = false
}
