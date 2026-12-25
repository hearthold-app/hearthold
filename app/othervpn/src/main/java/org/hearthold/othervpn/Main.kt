package org.hearthold.othervpn

import android.app.Activity
import android.content.Intent
import android.net.VpnService
import android.os.Bundle
import android.util.Log

class Main : Activity() {
    override fun onCreate(state: Bundle?) { super.onCreate(state); Log.i("TRIAL", "other vpn allowed ${VpnService.prepare(this) == null}"); startService(Intent(this, Holder::class.java)) }
}
class Holder : VpnService() {
    private var held: android.os.ParcelFileDescriptor? = null
    override fun onStartCommand(i: Intent?, f: Int, id: Int): Int {
        held = Builder().setSession("other").addAddress("10.9.9.2", 32).addRoute("10.9.9.0", 24).establish()
        Log.i("TRIAL", "other vpn established ${held != null}")
        return START_STICKY
    }
}
