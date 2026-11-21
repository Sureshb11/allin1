// React Native glue for the phone encoder. The Swift side (LLStreamView,
// LLKeychain) only knows UIKit and HaishinKit; this file is the only one that
// imports React, so the pod needs no Swift↔React module wiring.
//
// One camera view at a time: the module's methods act on the mounted view.

#import <React/RCTBridgeModule.h>
#import <React/RCTEventEmitter.h>
#import <React/RCTViewManager.h>
// The Swift interface header lives in the framework when pods are built as
// (static) frameworks, and beside the sources when they are plain libraries.
#if __has_include(<LiveStreamer/LiveStreamer-Swift.h>)
#import <LiveStreamer/LiveStreamer-Swift.h>
#else
#import "LiveStreamer-Swift.h"
#endif

static __weak LLStreamView *gView = nil;

@interface LiveStreamer : RCTEventEmitter <RCTBridgeModule>
+ (void)emit:(NSDictionary *)body;
@end

static __weak LiveStreamer *gEmitter = nil;

@interface LLLiveCameraViewManager : RCTViewManager
@end

@implementation LLLiveCameraViewManager

RCT_EXPORT_MODULE(LLLiveCameraView)

+ (BOOL)requiresMainQueueSetup { return YES; }

- (UIView *)view
{
  LLStreamView *view = [LLStreamView new];
  view.onEvent = ^(NSDictionary<NSString *, id> *body) { [LiveStreamer emit:body]; };
  gView = view;
  return view;
}

@end

@implementation LiveStreamer {
  BOOL _listening;
}

RCT_EXPORT_MODULE(LiveStreamer)

+ (BOOL)requiresMainQueueSetup { return YES; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }
- (NSArray<NSString *> *)supportedEvents { return @[ @"LiveStreamerEvent" ]; }

- (instancetype)init
{
  if ((self = [super init])) { gEmitter = self; }
  return self;
}

- (void)startObserving { _listening = YES; }
- (void)stopObserving { _listening = NO; }

+ (void)emit:(NSDictionary *)body
{
  dispatch_async(dispatch_get_main_queue(), ^{
    LiveStreamer *emitter = gEmitter;
    if (emitter && emitter->_listening) {
      [emitter sendEventWithName:@"LiveStreamerEvent" body:body];
    }
  });
}

RCT_EXPORT_METHOD(start:(NSString *)url
                  key:(NSString *)key
                  options:(NSDictionary *)options
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  LLStreamView *view = gView;
  if (!view) { reject(@"no_camera", @"The camera isn’t ready yet.", nil); return; }
  [view start:url key:key options:options ?: @{} completion:^(NSString *error) {
    if (error) { reject(@"start_failed", error, nil); } else { resolve(@YES); }
  }];
}

RCT_EXPORT_METHOD(stop:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  [gView stop];
  resolve(@YES);
}

RCT_EXPORT_METHOD(switchCamera:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  [gView switchCamera];
  resolve(@YES);
}

RCT_EXPORT_METHOD(setMuted:(BOOL)muted resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  [gView setMuted:muted];
  resolve(@YES);
}

RCT_EXPORT_METHOD(setOverlay:(NSString *)base64 resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  UIImage *image = nil;
  if ([base64 isKindOfClass:[NSString class]] && base64.length) {
    NSData *data = [[NSData alloc] initWithBase64EncodedString:base64 options:NSDataBase64DecodingIgnoreUnknownCharacters];
    image = data ? [UIImage imageWithData:data] : nil;
  }
  [gView setOverlay:image];
  resolve(@(image != nil));
}

RCT_EXPORT_METHOD(saveKey:(NSString *)target key:(NSString *)key resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  resolve(@([LLKeychain save:key account:target]));
}

RCT_EXPORT_METHOD(loadKey:(NSString *)target resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  NSString *key = [LLKeychain load:target];
  resolve(key ?: [NSNull null]);
}

RCT_EXPORT_METHOD(clearKey:(NSString *)target resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject)
{
  [LLKeychain clear:target];
  resolve(@YES);
}

@end
