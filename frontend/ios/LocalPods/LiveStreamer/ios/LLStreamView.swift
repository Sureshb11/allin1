import AVFoundation
import CoreMedia
import CoreVideo
import HaishinKit
import UIKit
import VideoToolbox

/// The camera preview and the encoder behind it.
///
/// camera + mic → MediaMixer (offscreen, 1280×720) → RTMPStream → RTMP(S) ingest
///                    └── ImageScreenObject: the score bar PNG from JS
///
/// The preview is an output of the *stream*, so what the scorer sees is what is
/// broadcast — overlay included. The app's UI is portrait-locked, so when the
/// phone is held sideways the preview is counter-rotated to stay upright and the
/// encoder is told the camera's orientation; the stream is always landscape.
@objc(LLStreamView)
public final class LLStreamView: UIView {
    /// Status for JS: ["type": "connecting" | "live" | "reconnecting" | "failed" | "stopped" | "bitrate", …]
    @objc public var onEvent: (([String: Any]) -> Void)?

    private static let streamSize = CGSize(width: 1280, height: 720)
    private static let maxReconnects = 5

    private let mixer = MediaMixer(multiCamSessionEnabled: false, multiTrackAudioMixingEnabled: false, useManualCapture: true)
    private let connection = RTMPConnection()
    private lazy var stream = RTMPStream(connection: connection)
    private let preview = MTHKView(frame: .zero)
    @ScreenActor private var overlay: ImageScreenObject?

    private var didSetUp = false
    private var position: AVCaptureDevice.Position = .back
    private var landscape: UIDeviceOrientation = .landscapeLeft
    private var url: String?
    private var key: String?
    private var wantsLive = false
    private var reconnects = 0
    private var statusTask: Task<Void, Never>?
    private var statsTimer: Timer?
    #if targetEnvironment(simulator)
    private var testPattern: Timer?
    private var testFrame = 0
    #endif

    // MARK: lifecycle

    public override func didMoveToWindow() {
        super.didMoveToWindow()
        if window != nil { setUp() } else { tearDown() }
    }

    public override func layoutSubviews() {
        super.layoutSubviews()
        layoutPreview()
    }

    private func setUp() {
        guard !didSetUp else { return }
        didSetUp = true
        backgroundColor = .black
        preview.videoGravity = .resizeAspect
        addSubview(preview)

        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playAndRecord, mode: .videoRecording, options: [.defaultToSpeaker, .allowBluetooth])
        try? session.setActive(true)

        UIDevice.current.beginGeneratingDeviceOrientationNotifications()
        NotificationCenter.default.addObserver(self, selector: #selector(orientationChanged), name: UIDevice.orientationDidChangeNotification, object: nil)
        if UIDevice.current.orientation.isLandscape { landscape = UIDevice.current.orientation }

        let orientation = videoOrientation()
        Task {
            var mixing = await mixer.videoMixerSettings
            mixing.mode = .offscreen          // needed to composite the score bar
            await mixer.setVideoMixerSettings(mixing)
            await mixer.setVideoOrientation(orientation)
            await mixer.addOutput(stream)
            await stream.addOutput(preview)
            await stream.setVideoSettings(VideoCodecSettings(
                videoSize: Self.streamSize,
                bitRate: 2_500_000,
                profileLevel: kVTProfileLevel_H264_Main_AutoLevel as String,
                maxKeyFrameIntervalDuration: 2      // YouTube wants a keyframe every 2s
            ))
            var audio = await stream.audioSettings
            audio.bitRate = 128_000
            await stream.setAudioSettings(audio)
            await stream.setBitrateStorategy(HKStreamVideoAdaptiveBitRateStrategy(mamimumVideoBitrate: 2_500_000))
            try? await mixer.attachVideo(Self.camera(.back))
            try? await mixer.attachAudio(AVCaptureDevice.default(for: .audio))
            await mixer.startRunning()
        }
        Task { @ScreenActor in
            await mixer.screen.size = Self.streamSize
            await mixer.screen.backgroundColor = UIColor.black.cgColor
        }
        #if targetEnvironment(simulator)
        startTestPattern()   // the simulator has no camera
        #endif
    }

    private func tearDown() {
        guard didSetUp else { return }
        didSetUp = false
        NotificationCenter.default.removeObserver(self)
        #if targetEnvironment(simulator)
        testPattern?.invalidate(); testPattern = nil
        #endif
        let wasLive = wantsLive
        wantsLive = false
        stopMonitors()
        UIApplication.shared.isIdleTimerDisabled = false
        Task {
            if wasLive { _ = try? await stream.close(); try? await connection.close() }
            await mixer.stopRunning()
            try? await mixer.attachAudio(nil)
            try? await mixer.attachVideo(nil)
        }
    }

    // MARK: orientation

    private static func camera(_ position: AVCaptureDevice.Position) -> AVCaptureDevice? {
        AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: position)
    }

    /// Device landscapeLeft (top of the phone to the left) is the camera's landscapeRight.
    private func videoOrientation() -> AVCaptureVideoOrientation {
        landscape == .landscapeRight ? .landscapeLeft : .landscapeRight
    }

    @objc private func orientationChanged() {
        let o = UIDevice.current.orientation
        guard o.isLandscape, o != landscape else { return }   // portrait/flat keeps the last landscape
        landscape = o
        let orientation = videoOrientation()
        Task { await mixer.setVideoOrientation(orientation) }
        DispatchQueue.main.async { self.layoutPreview() }
    }

    /// Show the landscape stream upright to someone holding the phone sideways,
    /// inside a UI that stays portrait.
    private func layoutPreview() {
        let w = bounds.width, h = bounds.height
        guard w > 0, h > 0 else { return }
        preview.transform = .identity
        preview.bounds = CGRect(x: 0, y: 0, width: h, height: w)
        preview.center = CGPoint(x: w / 2, y: h / 2)
        preview.transform = CGAffineTransform(rotationAngle: landscape == .landscapeRight ? -.pi / 2 : .pi / 2)
    }

    // MARK: streaming

    @objc public func start(_ url: String, key: String, options: [String: Any], completion: @escaping (String?) -> Void) {
        self.url = url
        self.key = key
        wantsLive = true
        reconnects = 0
        if let bitrate = options["videoBitrate"] as? Int, bitrate > 0 {
            Task {
                var video = await stream.videoSettings
                video.bitRate = bitrate
                await stream.setVideoSettings(video)
                await stream.setBitrateStorategy(HKStreamVideoAdaptiveBitRateStrategy(mamimumVideoBitrate: bitrate))
            }
        }
        emit(["type": "connecting"])
        Task {
            let error = await connectAndPublish()
            DispatchQueue.main.async {
                if let error {
                    self.wantsLive = false
                    self.emit(["type": "failed", "message": error])
                } else {
                    UIApplication.shared.isIdleTimerDisabled = true
                    self.startMonitors()
                    self.emit(["type": "live"])
                }
                completion(error)
            }
        }
    }

    /// nil on success, otherwise a sentence for the scorer.
    private func connectAndPublish() async -> String? {
        guard let url, let key else { return "No stream key." }
        if await connection.connected {
            _ = try? await stream.close()
            try? await connection.close()
        }
        do {
            _ = try await connection.connect(url)
        } catch {
            return "Couldn’t reach the streaming server. Check your internet connection."
        }
        do {
            _ = try await stream.publish(key)
        } catch {
            try? await connection.close()
            return "The platform refused the stream. Check the stream key, and that live streaming is turned on for the channel."
        }
        return nil
    }

    @objc public func stop() {
        let was = wantsLive
        wantsLive = false
        stopMonitors()
        UIApplication.shared.isIdleTimerDisabled = false
        Task {
            _ = try? await stream.close()
            try? await connection.close()
        }
        if was { emit(["type": "stopped"]) }
    }

    private func startMonitors() {
        statusTask?.cancel()
        statusTask = Task { [weak self] in
            guard let self else { return }
            for await status in await connection.status {
                if Task.isCancelled { break }
                let dropped = status.code == RTMPConnection.Code.connectClosed.rawValue
                    || status.code == RTMPConnection.Code.connectFailed.rawValue
                    || status.code == RTMPConnection.Code.connectIdleTimeOut.rawValue
                if dropped { await self.reconnect() }
            }
        }
        statsTimer?.invalidate()
        statsTimer = Timer.scheduledTimer(withTimeInterval: 2, repeats: true) { [weak self] _ in
            guard let self else { return }
            Task {
                let info = await self.stream.info
                let bitrate = info.currentBytesPerSecond * 8
                DispatchQueue.main.async { self.emit(["type": "bitrate", "bitrate": bitrate]) }
            }
        }
    }

    private func stopMonitors() {
        statusTask?.cancel(); statusTask = nil
        statsTimer?.invalidate(); statsTimer = nil
    }

    /// A ground's 4G drops for a few seconds all the time; try again with backoff
    /// before giving up on the broadcast.
    private func reconnect() async {
        guard wantsLive else { return }
        while wantsLive && reconnects < Self.maxReconnects {
            reconnects += 1
            await MainActor.run { self.emit(["type": "reconnecting", "attempt": self.reconnects]) }
            try? await Task.sleep(nanoseconds: UInt64(min(8, 1 << reconnects)) * 1_000_000_000)
            guard wantsLive else { return }
            if await connectAndPublish() == nil {
                reconnects = 0
                await MainActor.run { self.emit(["type": "live"]) }
                return
            }
        }
        guard wantsLive else { return }
        wantsLive = false
        await MainActor.run {
            UIApplication.shared.isIdleTimerDisabled = false
            self.stopMonitors()
            self.emit(["type": "failed", "message": "Lost the connection and couldn’t get it back. Check your signal and go live again."])
        }
    }

    // MARK: controls

    @objc public func switchCamera() {
        position = position == .back ? .front : .back
        let next = position
        Task {
            try? await mixer.attachVideo(Self.camera(next)) { unit in
                unit.isVideoMirrored = next == .front
            }
        }
    }

    @objc public func setMuted(_ muted: Bool) {
        Task {
            var audio = await mixer.audioMixerSettings
            audio.isMuted = muted
            await mixer.setAudioMixerSettings(audio)
        }
    }

    /// The score bar: a full-width PNG laid along the bottom of the frame.
    @objc public func setOverlay(_ image: UIImage?) {
        let cg = image.flatMap { Self.fitted($0, width: Int(Self.streamSize.width)) }
        Task { @ScreenActor in
            if self.overlay == nil {
                let object = ImageScreenObject()
                object.horizontalAlignment = .center
                object.verticalAlignment = .bottom
                self.overlay = object
                try? await self.mixer.screen.addChild(object)
            }
            guard let cg else {
                self.overlay?.cgImage = nil
                return
            }
            // Size first, in the image's own pixels: the CPU compositor blends
            // the bitmap 1:1 into the object's bounds.
            self.overlay?.size = CGSize(width: cg.width, height: cg.height)
            self.overlay?.cgImage = cg
        }
    }

    /// Redraws the PNG at exactly `width` pixels wide, 8-bit premultiplied
    /// BGRA. HaishinKit's CPU compositor (vImage alpha blend) reads the bitmap
    /// assuming its pixel size equals the object's bounds — a 2× or 3× capture
    /// from view-shot read past the end of the buffer and crashed.
    private static func fitted(_ image: UIImage, width: Int) -> CGImage? {
        guard image.size.width > 0 else { return nil }
        let height = max(1, Int((CGFloat(width) * image.size.height / image.size.width).rounded()))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1
        format.opaque = false
        let renderer = UIGraphicsImageRenderer(size: CGSize(width: width, height: height), format: format)
        return renderer.image { _ in
            image.draw(in: CGRect(x: 0, y: 0, width: width, height: height))
        }.cgImage
    }

    private func emit(_ body: [String: Any]) {
        onEvent?(body)
    }

    // MARK: simulator

    #if targetEnvironment(simulator)
    /// Moving colour bars in place of the camera, so the whole pipeline —
    /// mixer, overlay, encoder, RTMP — can be exercised on the simulator.
    private func startTestPattern() {
        testPattern = Timer.scheduledTimer(withTimeInterval: 1.0 / 30.0, repeats: true) { [weak self] _ in
            guard let self, let buffer = self.makeTestFrame() else { return }
            Task { await self.mixer.append(buffer, track: 0) }
        }
    }

    private func makeTestFrame() -> CMSampleBuffer? {
        let w = Int(Self.streamSize.width), h = Int(Self.streamSize.height)
        var pixel: CVPixelBuffer?
        let attrs = [kCVPixelBufferIOSurfacePropertiesKey as String: [:]] as CFDictionary
        guard CVPixelBufferCreate(kCFAllocatorDefault, w, h, kCVPixelFormatType_32BGRA, attrs, &pixel) == kCVReturnSuccess,
              let pb = pixel else { return nil }
        CVPixelBufferLockBaseAddress(pb, [])
        if let base = CVPixelBufferGetBaseAddress(pb) {
            let row = CVPixelBufferGetBytesPerRow(pb)
            let bars: [(UInt8, UInt8, UInt8)] = [(0, 160, 40), (171, 214, 0), (0, 174, 239), (245, 201, 104), (255, 77, 77), (60, 60, 60)]
            let shift = (testFrame * 4) % w
            for y in 0..<h {
                let line = base.advanced(by: y * row).assumingMemoryBound(to: UInt8.self)
                for x in 0..<w {
                    let c = bars[((x + shift) % w) * bars.count / w]
                    line[x * 4] = c.2; line[x * 4 + 1] = c.1; line[x * 4 + 2] = c.0; line[x * 4 + 3] = 255
                }
            }
        }
        CVPixelBufferUnlockBaseAddress(pb, [])
        testFrame += 1
        var format: CMVideoFormatDescription?
        CMVideoFormatDescriptionCreateForImageBuffer(allocator: kCFAllocatorDefault, imageBuffer: pb, formatDescriptionOut: &format)
        guard let format else { return nil }
        var timing = CMSampleTimingInfo(duration: CMTime(value: 1, timescale: 30),
                                        presentationTimeStamp: CMClockGetTime(CMClockGetHostTimeClock()),
                                        decodeTimeStamp: .invalid)
        var sample: CMSampleBuffer?
        CMSampleBufferCreateReadyWithImageBuffer(allocator: kCFAllocatorDefault, imageBuffer: pb, formatDescription: format,
                                                 sampleTiming: &timing, sampleBufferOut: &sample)
        return sample
    }
    #endif
}
