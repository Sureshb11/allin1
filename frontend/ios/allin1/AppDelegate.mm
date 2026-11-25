#import "AppDelegate.h"

#import <React/RCTBundleURLProvider.h>
#import <React/RCTLinkingManager.h>
#import <React/RCTConstants.h>

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions
{
  self.moduleName = @"LocalLegends";
  // You can add your custom initial props in the dictionary below.
  // They will be passed down to the ViewController used by React Native.
  self.initialProps = @{};

  // iOS 27 refuses to launch an app built with its SDK that doesn't use scenes, so React Native
  // starts in SceneDelegate below, once there's a scene to put its window in.
  return YES;
}

// Runs React Native's own launch (bridge, root view, window), then moves its window onto the scene.
- (void)startReactNativeInScene:(UIWindowScene *)scene launchOptions:(NSDictionary *)launchOptions
{
  [super application:[UIApplication sharedApplication] didFinishLaunchingWithOptions:launchOptions];
  self.window.windowScene = scene;
  [self.window makeKeyAndVisible];
}

// Hands locallegends:// links (the "Open in Local Legends" button on a shared
// scorecard page) to React Native's Linking module. Without this, iOS opens
// the app but the URL never reaches JS.
- (BOOL)application:(UIApplication *)application
            openURL:(NSURL *)url
            options:(NSDictionary<UIApplicationOpenURLOptionsKey, id> *)options
{
  return [RCTLinkingManager application:application openURL:url options:options];
}

- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  return [self bundleURL];
}

- (NSURL *)bundleURL
{
#if DEBUG
  return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"index"];
#else
  return [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
#endif
}

@end

#pragma mark - Scene lifecycle

// Named in Info.plist (UIApplicationSceneManifest). One window, one scene.
@interface SceneDelegate : UIResponder <UIWindowSceneDelegate>
@property (nonatomic, strong) UIWindow *window;
@end

@implementation SceneDelegate

- (void)scene:(UIScene *)scene
    willConnectToSession:(UISceneSession *)session
                 options:(UISceneConnectionOptions *)connectionOptions
{
  if (![scene isKindOfClass:[UIWindowScene class]]) {
    return;
  }
  // A cold start from a locallegends:// link arrives here, not in launchOptions; hand it over so
  // Linking.getInitialURL() still sees it.
  NSMutableDictionary *launchOptions = [NSMutableDictionary dictionary];
  NSURL *url = connectionOptions.URLContexts.anyObject.URL;
  if (url) {
    launchOptions[UIApplicationLaunchOptionsURLKey] = url;
  }
  AppDelegate *app = (AppDelegate *)[UIApplication sharedApplication].delegate;
  [app startReactNativeInScene:(UIWindowScene *)scene launchOptions:launchOptions];
  self.window = app.window;
}

// Links opened while the app is running.
- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)URLContexts
{
  for (UIOpenURLContext *context in URLContexts) {
    [RCTLinkingManager application:[UIApplication sharedApplication] openURL:context.URL options:@{}];
  }
}

// Rotation / resize: React Native listens for this to re-measure (RCTAppDelegate did it as the
// scene's delegate before).
- (void)windowScene:(UIWindowScene *)windowScene
    didUpdateCoordinateSpace:(id<UICoordinateSpace>)previousCoordinateSpace
        interfaceOrientation:(UIInterfaceOrientation)previousInterfaceOrientation
             traitCollection:(UITraitCollection *)previousTraitCollection
{
  [[NSNotificationCenter defaultCenter] postNotificationName:RCTWindowFrameDidChangeNotification
                                                      object:[UIApplication sharedApplication].delegate];
}

@end
