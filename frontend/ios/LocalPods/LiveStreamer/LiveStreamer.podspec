# Local Legends phone encoder: camera + mic → RTMP(S), with the live score
# bar composited into the video (HaishinKit's offscreen mixer).
#
# A local pod rather than files in the app target, so adding it needs no
# hand-edits to allin1.xcodeproj — `pod install` wires it up.
Pod::Spec.new do |s|
  s.name          = 'LiveStreamer'
  s.version       = '1.0.0'
  s.summary       = 'Stream a match from the phone camera with the score burned in.'
  s.homepage      = 'https://allin1-api.vercel.app'
  s.license       = { :type => 'Proprietary' }
  s.author        = 'Local Legends'
  s.platforms     = { :ios => '15.1' }
  s.source        = { :path => '.' }
  s.source_files  = 'ios/**/*.{h,m,swift}'
  s.swift_version = '5.10'
  s.frameworks    = 'AVFoundation', 'Security', 'CoreMedia', 'CoreVideo'
  s.dependency 'React-Core'
  # 2.0.9 is the last HaishinKit release published to CocoaPods (2.1+ is SPM only).
  s.dependency 'HaishinKit', '2.0.9'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
