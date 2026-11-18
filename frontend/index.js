/**
 * @format
 */

import {AppRegistry, Text, TextInput, Platform, TouchableOpacity, LogBox} from 'react-native';
// Global font → Inter is applied directly in RN's patched Text.js / TextInput.js
// (see patches/react-native+0.75.2.patch). A JS render-wrapper can't do it because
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

// Honour the OS text-size setting, but only up to 1.2× the designed size.
// Text used to be locked (allowFontScaling = false) so labels couldn't clip on
// Large/Medium displays — which also meant people who need bigger text got none.
// 1.2× gives them a real bump while staying inside what the layouts can absorb.
// A component that must stay fixed (score digits, tiles) can still pass
// allowFontScaling={false} or its own maxFontSizeMultiplier.
const MAX_TEXT_SCALE = 1.2;
Text.defaultProps = Text.defaultProps || {};
Text.defaultProps.allowFontScaling = true;
Text.defaultProps.maxFontSizeMultiplier = MAX_TEXT_SCALE;

TextInput.defaultProps = TextInput.defaultProps || {};
TextInput.defaultProps.allowFontScaling = true;
TextInput.defaultProps.maxFontSizeMultiplier = MAX_TEXT_SCALE;

// One press feel everywhere. RN's default activeOpacity is 0.2 — a heavy
// white-out flash — and about half the app's 560 touchables never set one, so
// taps felt different from screen to screen (most explicit values are 0.8–0.85).
// An explicit activeOpacity on a touchable still wins over this default.
// (TouchableOpacity is a forwardRef, so React 18 applies defaultProps silently.)
TouchableOpacity.defaultProps = { ...(TouchableOpacity.defaultProps || {}), activeOpacity: 0.8 };

AppRegistry.registerComponent('LocalLegends', () => App);
