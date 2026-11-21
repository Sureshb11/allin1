package com.local.legends.livestream

import android.content.Context
import android.content.SharedPreferences
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKeys

/**
 * The channel's stream key is a password for the channel, so it is kept in
 * EncryptedSharedPreferences (AES-256, key in the Android Keystore) — never in
 * AsyncStorage, and never sent to our API.
 */
object StreamKeyStore {
    private const val FILE = "ll_stream_keys"

    private fun prefs(context: Context): SharedPreferences {
        val alias = MasterKeys.getOrCreate(MasterKeys.AES256_GCM_SPEC)
        return EncryptedSharedPreferences.create(
            FILE, alias, context,
            EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
            EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
        )
    }

    fun save(context: Context, target: String, key: String): Boolean =
        runCatching { prefs(context).edit().putString(target, key).apply(); true }.getOrDefault(false)

    fun load(context: Context, target: String): String? =
        runCatching { prefs(context).getString(target, null) }.getOrNull()

    fun clear(context: Context, target: String) {
        runCatching { prefs(context).edit().remove(target).apply() }
    }
}
