package org.hearthold.app

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.provider.Settings
import java.net.InetAddress
import java.net.UnknownHostException

/** From Android 17, an application reaches the devices of the home only once its owner agreed. Without it nothing says no:
 *  the box simply does not answer. The page is concerned as well. */
internal object HomeNetwork {
    const val PERMISSION = "android.permission.ACCESS_LOCAL_NETWORK"

    fun refused(c: Context) = Build.VERSION.SDK_INT >= 37 && c.checkSelfPermission(PERMISSION) != PackageManager.PERMISSION_GRANTED

    /** Is the box out of reach for that reason, as far as its address says it? */
    fun blocked(c: Context, host: String) = refused(c) && Link.isLocal(host) && !vpn(c)

    /** The same, a public name being looked up too. Not on the main thread. */
    fun closed(c: Context, host: String) = refused(c) && !vpn(c) && leadsHome(host)

    /** Through a VPN, Android lets it through. */
    private fun vpn(c: Context) = c.getSystemService(ConnectivityManager::class.java).run { getNetworkCapabilities(activeNetwork)?.hasTransport(NetworkCapabilities.TRANSPORT_VPN) == true }

    /** A public name may lead to an address of the home. */
    private fun leadsHome(host: String) = Link.isLocal(host) || try { InetAddress.getAllByName(host).any(::isHome) } catch (_: UnknownHostException) { false }

    fun isHome(a: InetAddress): Boolean {
        val b = a.address
        return a.isSiteLocalAddress || a.isLinkLocalAddress || (b.size == 4 && b[0].toInt() == 100 && b[1].toInt() and 0xC0 == 64) || (b.size == 16 && b[0].toInt() and 0xFE == 0xFC)
    }

    /** Refused twice, Android does not ask any more: only the settings of the phone are left. Right after an answer. */
    fun forGood(a: Activity) = refused(a) && !a.shouldShowRequestPermissionRationale(PERMISSION)

    fun settings(a: Activity) = a.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", a.packageName, null)))
}
