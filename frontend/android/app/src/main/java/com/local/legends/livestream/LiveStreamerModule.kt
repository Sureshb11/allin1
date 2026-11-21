package com.local.legends.livestream

import android.graphics.BitmapFactory
import android.util.Base64
import android.view.View
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManager
import java.lang.ref.WeakReference

/** Registered by hand in MainApplication — app-local, nothing to autolink. */
class LiveStreamerPackage : ReactPackage {
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(LiveStreamerModule(reactContext))

    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<out View, *>> =
        listOf(LiveCameraViewManager(reactContext))
}

/** <LiveCameraView/> — one at a time; the module's methods act on the mounted one. */
class LiveCameraViewManager(private val appContext: ReactApplicationContext) : SimpleViewManager<LiveCameraView>() {
    override fun getName() = "LLLiveCameraView"

    override fun createViewInstance(context: ThemedReactContext): LiveCameraView {
        val view = LiveCameraView(context)
        view.emit = { body ->
            appContext.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("LiveStreamerEvent", body)
        }
        LiveStreamerModule.current = WeakReference(view)
        return view
    }

    override fun onDropViewInstance(view: LiveCameraView) {
        view.release()
        if (LiveStreamerModule.current?.get() === view) LiveStreamerModule.current = null
        super.onDropViewInstance(view)
    }
}

class LiveStreamerModule(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    companion object {
        var current: WeakReference<LiveCameraView>? = null
    }

    override fun getName() = "LiveStreamer"

    private fun onView(promise: Promise, block: (LiveCameraView) -> Any?) {
        UiThreadUtil.runOnUiThread {
            val view = current?.get()
            if (view == null) promise.reject("no_camera", "The camera isn't ready yet.")
            else runCatching { promise.resolve(block(view)) }.onFailure { promise.reject("stream_error", it.message, it) }
        }
    }

    @ReactMethod
    fun start(url: String, key: String, options: ReadableMap?, promise: Promise) {
        val bitrate = if (options?.hasKey("videoBitrate") == true) options.getDouble("videoBitrate").toInt() else null
        UiThreadUtil.runOnUiThread {
            val view = current?.get()
            if (view == null) { promise.reject("no_camera", "The camera isn't ready yet."); return@runOnUiThread }
            val error = view.start(url, key, bitrate)
            if (error == null) promise.resolve(true) else promise.reject("start_failed", error)
        }
    }

    @ReactMethod fun stop(promise: Promise) = onView(promise) { it.stop(); true }

    @ReactMethod fun switchCamera(promise: Promise) = onView(promise) { it.switchCamera(); true }

    @ReactMethod fun setMuted(muted: Boolean, promise: Promise) = onView(promise) { it.setMuted(muted); true }

    @ReactMethod
    fun setOverlay(base64: String?, promise: Promise) {
        val bitmap = base64?.takeIf { it.isNotEmpty() }?.let {
            runCatching { Base64.decode(it, Base64.DEFAULT) }.getOrNull()
                ?.let { bytes -> BitmapFactory.decodeByteArray(bytes, 0, bytes.size) }
        }
        onView(promise) { it.setOverlay(bitmap); bitmap != null }
    }

    @ReactMethod fun saveKey(target: String, key: String, promise: Promise) = promise.resolve(StreamKeyStore.save(context, target, key))

    @ReactMethod fun loadKey(target: String, promise: Promise) = promise.resolve(StreamKeyStore.load(context, target))

    @ReactMethod fun clearKey(target: String, promise: Promise) { StreamKeyStore.clear(context, target); promise.resolve(true) }

    // NativeEventEmitter on Android expects these to exist.
    @ReactMethod fun addListener(eventName: String) {}

    @ReactMethod fun removeListeners(count: Double) {}
}
