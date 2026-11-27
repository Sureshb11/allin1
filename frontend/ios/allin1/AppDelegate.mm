#import "AppDelegate.h"

#import <React/RCTBundleURLProvider.h>
#import <React/RCTConstants.h>
#import <React/RCTLinkingManager.h>
#import <React-RCTAppDelegate/RCTDefaultReactNativeFactoryDelegate.h>
#import <React-RCTAppDelegate/RCTReactNativeFactory.h>
#import <ReactAppDependencyProvider/RCTAppDependencyProvider.h>
#import <OrientationDirector/OrientationDirector-Swift.h>

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions
{
  // iOS 27 refuses to launch an app built with its SDK that doesn't use scenes, so React Native
  // starts in SceneDelegate below, once there's a scene to put its window in.

  // Info.plist allows landscape so the scoring screen can turn sideways (tripod at the boundary);
  // every other screen is portrait. Start portrait before JS runs, so a phone held sideways at
  // launch doesn't open the app landscape. ScoringScreen unlocks it (react-native-orientation-director).
  SharedOrientationDirectorImpl.shared.supportedInterfaceOrientations = UIInterfaceOrientationMaskPortrait;
  return YES;
}

// What the window may turn to right now: portrait, unless the scoring screen has unlocked it.
- (UIInterfaceOrientationMask)application:(UIApplication *)application
    supportedInterfaceOrientationsForWindow:(UIWindow *)window
{
  return SharedOrientationDirectorImpl.shared.supportedInterfaceOrientations;
}

@end

#pragma mark - Scene lifecycle

// Named in Info.plist (UIApplicationSceneManifest). One window, one scene.
// It is also React Native's factory delegate (bundle URL, dependency provider), as in RN 0.88's
// own template, which has the same SceneDelegate in Swift.
@interface SceneDelegate : RCTDefaultReactNativeFactoryDelegate <UIWindowSceneDelegate>
@property (nonatomic, strong) UIWindow *window;
@property (nonatomic, strong) RCTReactNativeFactory *reactNativeFactory;
@end

@implementation SceneDelegate

- (void)scene:(UIScene *)scene
    willConnectToSession:(UISceneSession *)session
                 options:(UISceneConnectionOptions *)connectionOptions
{
  if (![scene isKindOfClass:[UIWindowScene class]]) {
    return;
  }
  self.dependencyProvider = [RCTAppDependencyProvider new];
  self.reactNativeFactory = [[RCTReactNativeFactory alloc] initWithDelegate:self];
  self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];

  // A cold start from a locallegends:// link arrives in connectionOptions, not launchOptions;
  // the factory hands its first URL to Linking.getInitialURL().
  [self.reactNativeFactory startReactNativeWithModuleName:@"LocalLegends"
                                                 inWindow:self.window
                                        initialProperties:@{}
                                        connectionOptions:connectionOptions];

  ((AppDelegate *)[UIApplication sharedApplication].delegate).window = self.window;
}

// Links opened while the app is running.
- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)URLContexts
{
  [RCTLinkingManager scene:scene openURLContexts:URLContexts];
}

- (void)scene:(UIScene *)scene continueUserActivity:(NSUserActivity *)userActivity
{
  [RCTLinkingManager scene:scene continueUserActivity:userActivity];
}

// Rotation / resize: React Native listens for this to re-measure.
- (void)windowScene:(UIWindowScene *)windowScene
    didUpdateCoordinateSpace:(id<UICoordinateSpace>)previousCoordinateSpace
        interfaceOrientation:(UIInterfaceOrientation)previousInterfaceOrientation
             traitCollection:(UITraitCollection *)previousTraitCollection
{
  [[NSNotificationCenter defaultCenter] postNotificationName:RCTWindowFrameDidChangeNotification
                                                      object:[UIApplication sharedApplication].delegate];
}

// iOS 27 asks the scene, not the app delegate (whose method above serves iOS 26 and earlier).
- (UIInterfaceOrientationMask)supportedInterfaceOrientationsForWindowScene:(UIWindowScene *)windowScene
    API_AVAILABLE(ios(27.0))
{
  return SharedOrientationDirectorImpl.shared.supportedInterfaceOrientations;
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
