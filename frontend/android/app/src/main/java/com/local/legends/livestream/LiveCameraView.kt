package com.local.legends.livestream

import android.graphics.Bitmap
import android.view.SurfaceHolder
import android.widget.FrameLayout
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.WritableMap
import com.facebook.react.uimanager.ThemedReactContext
import com.pedro.common.ConnectChecker
import com.pedro.encoder.input.gl.render.filters.`object`.ImageObjectFilterRender
import com.pedro.encoder.input.video.CameraHelper
import com.pedro.encoder.utils.gl.TranslateTo
import com.pedro.library.rtmp.RtmpCamera2
import com.pedro.library.util.BitrateAdapter
import com.pedro.library.view.OpenGlView

/**
 * The camera preview and the encoder behind it (RootEncoder).
 *
 * camera + mic → RtmpCamera2 (1280×720, GL pipeline) → RTMP(S) ingest
 *                     └── ImageObjectFilterRender: the score bar PNG from JS
 *
 * The OpenGlView shows the filtered frames, so the preview is what is broadcast,
 * score bar included. The stream is landscape (rotation 0) — the scorer holds
 * the phone sideways; the app's UI stays portrait.
 */
class LiveCameraView(private val reactContext: ThemedReactContext) :
    FrameLayout(reactContext), ConnectChecker, SurfaceHolder.Callback {

    companion object {
        const val WIDTH = 1280
        const val HEIGHT = 720
        const val FPS = 30
        const val AUDIO_BITRATE = 128 * 1000
        const val MAX_RETRIES = 5
    }

    var emit: ((WritableMap) -> Unit)? = null

    private val glView = OpenGlView(reactContext)
    // Lazy so the bitrate adapter's callback can refer to it; init touches it first, right after addView.
    private val camera: RtmpCamera2 by lazy { RtmpCamera2(glView, this) }
    private val overlay = ImageObjectFilterRender()
    private var overlayAdded = false
    private var pendingOverlay: Bitmap? = null
    private var facing = CameraHelper.Facing.BACK
    private var videoBitrate = 2_500_000
    private var wantsLive = false
    private var retries = 0
    private val bitrateAdapter = BitrateAdapter { bitrate -> camera.setVideoBitrateOnFly(bitrate) }

    init {
        addView(glView, LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT))
        glView.holder.addCallback(this)
        camera.getStreamClient().setReTries(MAX_RETRIES)
        bitrateAdapter.setMaxBitrate(videoBitrate + AUDIO_BITRATE)
    }

    // RN lays children out itself; the GL surface needs a real measure pass.
    override fun requestLayout() {
        super.requestLayout()
        post {
            measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
            layout(left, top, right, bottom)
        }
    }

    private fun prepare(): Boolean =
        camera.prepareVideo(WIDTH, HEIGHT, FPS, videoBitrate, 0) &&
            camera.prepareAudio(AUDIO_BITRATE, 44100, true)

    // ── preview lifecycle follows the surface ──
    override fun surfaceCreated(holder: SurfaceHolder) {}

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, w: Int, h: Int) {
        if (!camera.isOnPreview) {
            prepare()
            camera.startPreview(facing, WIDTH, HEIGHT, 0)
            pendingOverlay?.let { applyOverlay(it) }
        }
    }

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        if (camera.isStreaming) { wantsLive = false; camera.stopStream() }
        if (camera.isOnPreview) camera.stopPreview()
        overlayAdded = false
        keepScreenOn = false
    }

    fun release() {
        wantsLive = false
        if (camera.isStreaming) camera.stopStream()
        if (camera.isOnPreview) camera.stopPreview()
        keepScreenOn = false
    }

    // ── streaming ──
    /** url = ingest server, key = stream key. Returns null on start, else a reason. */
    fun start(url: String, key: String, bitrate: Int?): String? {
        if (bitrate != null && bitrate > 0) {
            videoBitrate = bitrate
            bitrateAdapter.setMaxBitrate(bitrate + AUDIO_BITRATE)
        }
        if (camera.isStreaming) return null
        if (!prepare()) return "This phone's camera or microphone couldn't start the encoder."
        wantsLive = true
        retries = 0
        keepScreenOn = true
        camera.startStream("${url.trimEnd('/')}/$key")
        return null
    }

    fun stop() {
        val was = wantsLive || camera.isStreaming
        wantsLive = false
        if (camera.isStreaming) camera.stopStream()
        keepScreenOn = false
        if (was) send("stopped")
    }

    fun switchCamera() {
        runCatching { camera.switchCamera() }
        facing = if (facing == CameraHelper.Facing.BACK) CameraHelper.Facing.FRONT else CameraHelper.Facing.BACK
    }

    fun setMuted(muted: Boolean) {
        if (muted) camera.disableAudio() else camera.enableAudio()
    }

    /** The score bar: full width, along the bottom of the frame. */
    fun setOverlay(bitmap: Bitmap?) {
        pendingOverlay = bitmap
        if (bitmap != null && camera.isOnPreview) applyOverlay(bitmap)
        if (bitmap == null && overlayAdded) overlay.setImage(Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888))
    }

    private fun applyOverlay(bitmap: Bitmap) {
        if (!overlayAdded) {
            camera.getGlInterface().addFilter(overlay)
            overlayAdded = true
        }
        overlay.setImage(bitmap)
        // Scale is a percentage of the frame on each axis.
        val heightPct = 100f * (bitmap.height.toFloat() / bitmap.width.toFloat()) * (WIDTH.toFloat() / HEIGHT.toFloat())
        overlay.setScale(100f, heightPct)
        overlay.setPosition(TranslateTo.BOTTOM)
    }

    // ── ConnectChecker (called off the main thread) ──
    private fun send(type: String, message: String? = null, bitrate: Long? = null) {
        val map = Arguments.createMap()
        map.putString("type", type)
        message?.let { map.putString("message", it) }
        bitrate?.let { map.putDouble("bitrate", it.toDouble()) }
        post { emit?.invoke(map) }
    }

    override fun onConnectionStarted(url: String) = send("connecting")

    override fun onConnectionSuccess() {
        retries = 0
        send("live")
    }

    override fun onConnectionFailed(reason: String) {
        // A ground's 4G drops for a few seconds all the time — retry with backoff.
        if (wantsLive && camera.getStreamClient().reTry(minOf(8000L, 1000L shl retries.coerceAtMost(3)), reason)) {
            retries += 1
            send("reconnecting")
        } else {
            wantsLive = false
            post { if (camera.isStreaming) camera.stopStream(); keepScreenOn = false }
            send("failed", "Couldn't connect to the streaming server. Check the stream key, that live streaming is on for the channel, and your signal.")
        }
    }

    override fun onNewBitrate(bitrate: Long) {
        bitrateAdapter.adaptBitrate(bitrate, camera.getStreamClient().hasCongestion())
        send("bitrate", bitrate = bitrate)
    }

    override fun onDisconnect() {}

    override fun onAuthError() {
        wantsLive = false
        post { if (camera.isStreaming) camera.stopStream(); keepScreenOn = false }
        send("failed", "The platform refused the stream key.")
    }

    override fun onAuthSuccess() {}
}
