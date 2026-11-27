/**
 * @format
 */

import {AppRegistry, LogBox} from 'react-native';
// Global font → Archivo is applied directly in RN's patched Text.js / TextInput.js
// (see patches/react-native+0.88.0.patch). A JS render-wrapper can't do it because
// RN's Text wraps its output in a Context Provider, so wrapper styles never reach
// the native text node.
import { getApp } from '@react-native-firebase/app';
import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';
import App from './App';

// Background/quit-state push handler. Firebase requires this at module scope,
// outside the component tree, so the headless JS task can find it. Android
// renders the tray notification itself — we only need to acknowledge the data
// payload here (deep-link routing happens when the app is opened).
// Modular API: the namespaced messaging() form is deprecated in v22.
//
// Guarded like everything in services/push.js: Firebase is only configured for
// Android (google-services.json). iOS has no GoogleService-Info.plist, so
// getApp() throws there — and at module scope that killed the whole app before
// AppRegistry.registerComponent ran ("LocalLegends has not been registered").
// Without Firebase there is simply no background push; the app must still start.
try {
  setBackgroundMessageHandler(getMessaging(getApp()), async () => {});
} catch (e) {
  if (__DEV__) {
    console.log('[push] Firebase not configured on this platform — push disabled.');
    // push.js logs a warning per listener when Firebase is absent; on iOS that is
    // expected (no GoogleService-Info.plist), so keep it out of the dev LogBox,
    // where it covered every screen's bottom bar.
    LogBox.ignoreLogs(['[push]']);
  }
}

// Two app-wide defaults live in patches/react-native+0.88.0.patch, because
// React 19 ignores defaultProps on function components (Text, TextInput and
// TouchableOpacity's wrapper all are):
//   • Text and TextInput honour the OS text size up to 1.2× (maxFontSizeMultiplier),
//     so people who need bigger text get it while layouts still hold. A component
//     that must stay fixed passes allowFontScaling={false} or its own multiplier.
//   • TouchableOpacity presses to 0.8 opacity, not RN's heavy 0.2 white-out.
//     An explicit activeOpacity still wins.

AppRegistry.registerComponent('LocalLegends', () => App);
