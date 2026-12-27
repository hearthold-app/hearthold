package org.hearthold.app

import android.annotation.SuppressLint
import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** The key of this phone for the tunnel: made here, never sent. On the disk it is encrypted by a key that the vault of Android
 *  (Keystore) does not give out, even to this application: a copy of the files opens nothing on another phone.
 *  It asks for no fingerprint: the daily message needs the tunnel while nobody holds the phone. Not on the main thread. */
object TunnelKey {
    private const val VAULT = "AndroidKeyStore"
    private const val ALIAS = "tunnel"
    private const val HOW = "AES/GCM/NoPadding"
    private const val NONCE = 12

    private fun store(c: Context) = c.getSharedPreferences("tunnel", Context.MODE_PRIVATE)
    private fun vault() = KeyStore.getInstance(VAULT).apply { load(null) }

    /** A new one, in the place of the former. Null on a phone without a screen lock: a thief would only have to open it. */
    @SuppressLint("ApplySharedPref")   // on the disk before the box hears of it
    fun make(c: Context): ByteArray? {
        forget(c)
        if (!hasScreenLock(c)) return null
        val key = ByteArray(32).also { SecureRandom().nextBytes(it) }
        key[0] = (key[0].toInt() and 248).toByte()   // the form WireGuard expects
        key[31] = (key[31].toInt() and 127 or 64).toByte()
        val cipher = Cipher.getInstance(HOW).apply { init(Cipher.ENCRYPT_MODE, wrap()) }
        val sealed = cipher.iv + cipher.doFinal(key)
        return if (store(c).edit().putString("key", Base64.encodeToString(sealed, Base64.NO_WRAP)).commit()) key else null
    }

    /** Null: none, or one this phone cannot open any more. The phone is then to be allowed again, at home. */
    fun load(c: Context): ByteArray? {
        val sealed = store(c).getString("key", null) ?: return null
        return try {
            val all = Base64.decode(sealed, Base64.NO_WRAP)
            val key = vault().getKey(ALIAS, null) as? SecretKey ?: return null
            Cipher.getInstance(HOW).run { init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, all, 0, NONCE)); doFinal(all, NONCE, all.size - NONCE) }
        } catch (_: GeneralSecurityException) { null } catch (_: IllegalArgumentException) { null }
    }

    @SuppressLint("ApplySharedPref")
    fun forget(c: Context) {
        store(c).edit().clear().commit()
        vault().deleteEntry(ALIAS)
    }

    private fun wrap(): SecretKey = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, VAULT).run {
        init(KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build())
        generateKey()
    }
}
