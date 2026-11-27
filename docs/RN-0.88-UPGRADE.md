# React Native 0.75.2 → 0.88.0 and React Navigation 6 → 7

Branch `rn-0.88-upgrade`, 27 Nov 2026. Guided by the official template diff
(`@react-native-community/template` 0.75.2 → 0.88.0, the same source the Upgrade Helper uses).
This replaces Dependabot's package.json-only bump (`2d65ddb`), which would have broken the native
projects, the font patch and the navigators.

## What 0.88 means for this app

- **New Architecture only.** RN 0.82 removed the legacy architecture; the app was still on it
  (`newArchEnabled=false`). Now Fabric + TurboModules + bridgeless everywhere. The app's own native
  modules (LiveStreamer on both platforms, Android KeepAwake) are old-style bridge modules and run
  through RN's interop layer. They compile, but they weren't exercised (see "Not verified").
- **React 19.3.** React 19 ignores `defaultProps` on function components. `Text`, `TextInput` and
  `TouchableOpacity`'s exported wrapper are all function components now, so three app-wide defaults set in
  `index.js` / `App.js` had silently stopped working. They live in the patch now (below).
- **iOS prebuilt core.** `pod install` now pulls a prebuilt React Native core and dependencies
  (`React-Core-prebuilt`, `ReactNativeDependencies`), so a clean iOS build is much faster.

## Versions

| Package | Before | After |
| --- | --- | --- |
| react-native | 0.75.2 | **0.88.0** (0.88.1 is out — a patch bump, not taken: the brief said 0.88.0) |
| react / react-test-renderer | 18.3.1 | 19.3.0 |
| @react-native/{babel-preset, eslint-config, metro-config, typescript-config} | 0.75.2 | 0.88.0 (+ `@react-native/jest-preset`) |
| @react-native-community/cli (+ platform-ios/android) | ^20.0.1 | 20.2.0 (the template's pin) |
| @react-navigation/native | 6.1 | 7.5.2 |
| @react-navigation/stack | 6.4 | 7.12.2 |
| @react-navigation/bottom-tabs | 6.6 | 7.22.0 |
| @react-navigation/elements | (transitive) | 2.9.46, now listed |
| react-native-reanimated | 3.15 | **4.8.0** (+ `react-native-worklets` 0.14.0; reanimated 4 needs the New Architecture) |
| @gorhom/bottom-sheet | 4.6.4 | **5.2.14** (4.x doesn't support reanimated 4) |
| react-native-gesture-handler | 2.24.0 | 2.33.1 (stayed on 2.x; 3.x changes the gesture API) |
| react-native-screens | 3.34 | 4.30.1 (React Navigation 7 needs ≥ 4) |
| react-native-safe-area-context | 4.10 | 5.11.1 |
| react-native-view-shot | 5.1.1 | 6.3.0 (needs RN ≥ 0.80; `captureRef` / `ViewShot` unchanged) |
| react-native-svg / maps / video / image-picker / haptic-feedback | | latest minor in the same major |
| Firebase (app, messaging), async-storage, blur, datetimepicker, share, vector-icons | | unchanged, all build on 0.88 |
| Node engine | ≥ 18 | ≥ 22.11 (RN 0.88 needs ^22.13 / ^24.3) |

The lockfile was regenerated from scratch: the old one couldn't resolve reanimated 4 against bottom-sheet.
LiveStreamer's dependencies are unchanged: HaishinKit 2.0.9 (iOS, local pod) and RootEncoder 2.5.2 (Android).
RootEncoder could now go newer, since RN 0.88's Kotlin 2.2 reads Kotlin 2.1+ libraries, but it wasn't needed.

## Native

**iOS** (`frontend/ios`)
- `AppDelegate.mm` rewritten for `RCTReactNativeFactory`, still in ObjC++. `RCTAppDelegate` is gone from the
  template. The `SceneDelegate` (UIScene lifecycle, needed for iOS 27) subclasses
  `RCTDefaultReactNativeFactoryDelegate`, creates the window and calls
  `startReactNativeWithModuleName:inWindow:initialProperties:connectionOptions:`. This is what RN 0.88's own Swift
  template does. Cold-start links come in through `connectionOptions`. Running-app links and universal links go
  through `RCTLinkingManager scene:openURLContexts:` / `scene:continueUserActivity:`.
  `AppDelegate.window` is still set to React Native's window, for libraries that look it up there.
- `Info.plist`: `RCTNewArchEnabled` and `CADisableMinimumFrameDurationOnPhone`, as in the template.
- `Podfile`: `platform :ios, min_ios_version_supported` (still 15.1).
- `project.pbxproj`: the bundle script phase quotes its paths (template change). The rest is what
  `pod install` writes (header search paths, `-DRCT_REMOVE_LEGACY_ARCH=1`).
- Built with `USE_FRAMEWORKS=static pod install`, CocoaPods 1.15.2 on the system Ruby 2.6.

**Android** (`frontend/android`)
- Gradle 9.4.1 (wrapper, `gradlew`, `gradlew.bat`; the BSB-drive block at the top of `gradlew` is kept),
  AGP 9 and Kotlin 2.2.0. Their versions now come from the RN Gradle plugin: `settings.gradle` gained the
  template's top-level `includeBuild('../node_modules/@react-native/gradle-plugin')`.
- compileSdk 37, targetSdk 36, minSdk 24, build-tools 37.0.0, NDK 27.1.12297006, set in both `build.gradle` and
  `settings.gradle`'s `beforeProject`. Gradle downloaded the missing SDK parts.
- `gradle.properties`: `newArchEnabled=true`, `edgeToEdgeEnabled=true` (Android 16 enforces it at targetSdk 36),
  and the AGP 9 opt-outs `android.builtInKotlin=false` / `android.newDsl=false`. Removed
  `android.defaults.buildfeatures.buildconfig` (AGP 9 rejects it; the app declares `buildConfig true` itself) and
  `suppressUnsupportedCompileSdk`.
- `build.gradle`: `apply plugin: "com.facebook.react.rootproject"` goes last. It evaluates the app project, and
  the file's `afterEvaluate` hooks must be registered before that. `clean` uses the non-deprecated API.
- `app/build.gradle`: `proguard-android-optimize.txt` (AGP 9 rejects `proguard-android.txt`).
- `MainApplication.kt`: `getDefaultReactHost(context, packageList)` and `loadReactNative(this)` replace
  `ReactNativeHost` / `SoLoader` / `load()`. The Selawik font registration, the notification channels and the two
  hand-added packages (KeepAwake, LiveStreamer) are unchanged.
- `MainActivity.kt`: `fabricEnabled`, as in the template.
- `KeepAwakeModule.kt`: `reactApplicationContext.currentActivity`. The module base class no longer has
  `currentActivity`.
- `.gitignore`: `android/app/.cxx/`, where the New Architecture's C++ builds land.

## The patch: `patches/react-native+0.88.0.patch`

Re-created against 0.88's Text.js / TextInput.js, which now gather their style fixes in an `overrides` array
instead of copying the flattened style:

1. **Selawik everywhere** (Text.js, TextInput.js), with the same rule as before. It applies when the text sets no
   fontFamily of its own (icon fonts do) or uses one of the old brand families. Weight up to 500 → Regular,
   600 → Semibold, 700+ → Bold. Android uses the `selawik` res/font family; iOS uses the face's PostScript name
   (`Selawik-Bold`) with the weight set to that face's own. It's written into a **new** style object appended after
   the original, never into the flattened style, which can be frozen in debug builds. It also applies to text with
   no style at all, as before.
2. **Text scales to at most 1.2×** (Text.js, TextInput.js): `maxFontSizeMultiplier` defaults to 1.2 when unset.
   `index.js` used to set this through `defaultProps`.
3. **Press opacity 0.8** (TouchableOpacity.js): the default `activeOpacity` is 0.8, not RN's 0.2. This was also a
   `defaultProps` default in `index.js`.

The old patch also carried build junk (`.gradle/` caches, a generated Fabric provider, a problems report). It's
gone. Check the patch is applied with
`git apply --check -R --include='*Libraries/*' patches/react-native+0.88.0.patch`.

## JavaScript

- **Babel**: `react-native-worklets/plugin` replaces `react-native-reanimated/plugin` (reanimated 4).
- **React Navigation 7**:
  - `navigate()` no longer goes back to a screen already in the stack. It pushes a new copy unless asked to
    pop. Where going back was the point, the calls now pass `{ pop: true }` (or `pop: true` beside a nested
    `screen`). That covers the dock's tab buttons (Profile from inside the Home stack), Explore menu items, the
    header's Chats / Notifications icons, HomeScreen's quick actions, Premium's links, Profile → Pavilion
    (My Stats), My bookings → Pavilion (Grounds) and SportScoring → Home after a match. Detail screens
    (TeamProfile, PlayerProfile, Scorecard, Chat…) keep the new push behaviour on purpose. In 6, opening team B
    from a stack holding team A rewound to A's screen and swapped its params, losing the screens in between.
  - A navigate from the root container no longer reaches nested navigators. `openFromNotification`
    (notification taps, shared links) now names the path: MainApp → the focused tab → screen. It passes
    `merge: true` so MainApp's `sport` param and the tab's params survive. It returns false when the main app
    isn't mounted, and App.js already retries once.
  - `animationEnabled: false` → `animation: 'none'` (root stack).
  - Checked and unchanged: the custom `header` (`NavScreenHeader` gets `navigation, route, options, back` as
    before), the GlassDock / AutoHideTabBar custom tab bar (`state`, `navigation.emit('tabPress')`), the theme
    (spreads `DarkTheme` / `DefaultTheme`, so v7's required `fonts` are there), `getParent('RootStack')`,
    `transparentModal`.
- **bottom-sheet 5** sizes sheets to their content by default (`enableDynamicSizing` was off in 4). The five
  creation drawers (`useDrawerSheet`) and Login's country-code sheet set it back to `false` so they open at their
  fixed heights. `ui/Sheet` already chose it explicitly.
- Removed the dead `defaultProps` blocks from `index.js` and `App.js` (see the patch).

## Checks run

| Check | Result |
| --- | --- |
| `USE_FRAMEWORKS=static pod install` | ✅ 117 pods |
| iOS simulator build (`xcodebuild … Debug iphonesimulator`) | ✅ BUILD SUCCEEDED, first try |
| Android `./gradlew assembleDebug` | ✅ BUILD SUCCESSFUL, `app-debug.apk` (built for arm64-v8a only, `-PreactNativeArchitectures=arm64-v8a`, to save time) |
| App launches (iOS 26.3 simulator, Metro 0.87) | ✅ a cold start lands on **Choose Your Arena**; the signed-in cricket feed with the GlassDock also rendered; Selawik text; no red box or LogBox |
| `npx eslint .` | ✅ 0 errors, 220 warnings (was 0 errors, ~4,800 warnings; the 0.88 config drops the old stylistic rules) |
| `npm run ui:guard` | ✅ clean |
| `node scripts/ux-audit.js` | ✅ runs |
| `npx jest` | navigation test passes. `runOutEngine.test.js` has 8 failing commentary tests, the **same 8 that fail on the code before the upgrade** |

To keep the main checkout untouched, the app was tested from a worktree, with its own Metro on port 8090
(`RCT_jsLocation` set on the simulator for the test). Afterwards the simulator was put back as it was: the
original 0.75 build reinstalled and the setting removed.

## Not verified — please check

- **Android at runtime.** There's no emulator or AVD on this Mac, so the APK compiled but was never launched.
  The riskiest parts: the LiveStreamer and KeepAwake modules under bridgeless interop, edge-to-edge insets
  (status and navigation bars now draw over the app; screens rely on safe-area insets), and the Selawik
  `res/font` mapping.
- **Anything past the first screens.** The simulator is signed in to the real account, so only launches were
  done, with no taps through the app. Worth tapping through:
  - the dock (each tab, Profile from inside the Home stack, back behaviour), Explore, notification and
    shared-link opens (`openFromNotification`'s new path);
  - every bottom sheet: Start match → team picker, Create tournament / team / post, comments, filters, Login's
    country code;
  - reanimated / gesture screens: swipe-to-switch tabs (`useFilterSwipe`), the Pavilion pager, the sport-picker
    honeycomb, the Scorecard tab bar;
  - the live scoring screen and its sheets.
- **Go Live / LiveStreamer** on either platform. The local pod and Android module compile, but streaming wasn't
  run. HaishinKit 2.0.9 is unchanged.
- **Push notifications.** Firebase 21 compiles on both platforms but wasn't exercised. iOS has no
  `GoogleService-Info.plist`, as before.
- **A real iPhone on iOS 27.** The scene lifecycle was re-done on the factory. The simulator runs iOS 26.3,
  which doesn't enforce scenes.
- **Release builds.** Not built on either platform: R8 with the optimize config, and the embedded
  `index.android.bundle`.
- **Dark / light / sunlight** look and the largest Dynamic Type size weren't re-checked under the new text
  pipeline.

## Notes for whoever runs it next

- After `npm install`, re-run `USE_FRAMEWORKS=static pod install` in `frontend/ios`. Run `npm start --reset-cache`
  before the first launch.
- The Gradle wrapper's download of 9.4.1 timed out from Java here (a GitHub release redirect), though curl got
  through. Fetching the zip with curl into `~/.gradle/wrapper/dists/gradle-9.4.1-bin/<hash>/` and adding a
  `.ok` marker works around it. (Gradle was run outside Claude Code's sandbox here, where Java had no network.)
- Deprecation warnings left in place on purpose, because the 0.88 template has the same ones:
  `DefaultReactActivityDelegate(…, fabricEnabled)` and `ReactPackage.createNativeModules`.
