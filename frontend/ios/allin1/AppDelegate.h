#import <UIKit/UIKit.h>

// The app delegate no longer runs React Native: since RN 0.88 the SceneDelegate (AppDelegate.mm)
// owns an RCTReactNativeFactory and starts it when the scene connects. `window` is kept and set to
// React Native's window, because some libraries still look it up through the app delegate.
@interface AppDelegate : UIResponder <UIApplicationDelegate>

@property (nonatomic, strong, nullable) UIWindow *window;

@end
