package org.hearthold.app

import java.net.InetAddress
import org.junit.Assert.assertEquals
import org.junit.Test

class HomeNetworkTest {
    @Test fun theAddressesOfAHome() {
        for ((a, home) in mapOf("192.168.1.20" to true, "10.0.2.2" to true, "172.16.0.1" to true, "172.32.0.1" to false, "169.254.1.1" to true, "100.64.0.1" to true, "100.127.255.1" to true,
            "100.63.0.1" to false, "100.128.0.1" to false, "93.184.216.34" to false, "fe80::1" to true, "fd12:3456::1" to true, "fc00::1" to true, "2001:db8::1" to false))
            assertEquals(a, home, HomeNetwork.isHome(InetAddress.getByName(a)))
    }
}
