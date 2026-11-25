import React, {useState, useEffect} from 'react';
import {StatusBar, Linking, AppState, Text as RNText, TextInput as RNTextInput} from 'react-native';
import 'react-native-gesture-handler';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { SafeAreaProvider } from 'react-native-safe-area-context';

// Clamp global font scaling. A large system font ("Display size" / accessibility
// large text) would otherwise enlarge every label while fixed-height cards, chips
// and score rows stay put — causing text to overflow / overwrite on real devices.
// Users can still enlarge text up to this cap; past it, layout integrity wins.
// Applied once here so it covers every <Text>/<TextInput> app-wide.
const MAX_FONT_SCALE = 1.2;
RNText.defaultProps = RNText.defaultProps || {};
RNText.defaultProps.maxFontSizeMultiplier = MAX_FONT_SCALE;
RNTextInput.defaultProps = RNTextInput.defaultProps || {};
RNTextInput.defaultProps.maxFontSizeMultiplier = MAX_FONT_SCALE;
import {NavigationContainer, DefaultTheme, DarkTheme} from '@react-navigation/native';
import {createStackNavigator} from '@react-navigation/stack';
import AuthNavigator from './src/navigation/AuthNavigator';
import { registerForPush, onNotificationTap, onForegroundMessage } from './src/services/push';
import { navigationRef, openFromNotification, openFromLink } from './src/utils/notificationRoute';
import { parseDeepLink } from './src/utils/shareLinks';
import { loadSelectedSport } from './src/utils/selectedSport';
import AppNavigator from './src/navigation/AppNavigator';
import SportPickerScreen from './src/screens/SportPickerScreen';
import PlayerSetupScreen from './src/screens/PlayerSetupScreen';
import HistoricalStatsQuestionScreen from './src/screens/HistoricalStatsQuestionScreen';
import HistoricalStatsSourceScreen from './src/screens/HistoricalStatsSourceScreen';
import HistoricalStatsUploadScreen from './src/screens/HistoricalStatsUploadScreen';
import HistoricalStatsSuccessScreen from './src/screens/HistoricalStatsSuccessScreen';
import RummyHomeScreen from './src/sports/rummy/screens/RummyHomeScreen';
import RummyNewGameScreen from './src/sports/rummy/screens/RummyNewGameScreen';
import RummyGameScreen from './src/sports/rummy/screens/RummyGameScreen';
import SplashScreen from './src/components/SplashScreen';
import { ToastHost, showNotification, showToast } from './src/components/Toast';
import { unregisterFromPush } from './src/services/push';
import { clearCurrentUser } from './src/utils/currentUser';
import { clearUnreadCount } from './src/utils/unreadCount';
import { clearUnreadChats } from './src/utils/unreadChats';
import { clearPlayerSetup } from './src/utils/playerSetup';
import { ThemeProvider, useTheme } from './src/theme/ThemeContext';
import legendsApi from './src/services/LegendsApi';
import { applyServerConfigs } from './src/sports/scoring';

const Stack = createStackNavigator();

// ⚙️ DEV ONLY — bypass the login/OTP screens and start straight on the app so
// you can develop & test in-app flows without signing in.
// Flip the right-hand side to `true` for local work; the `__DEV__` guard means
// it can NEVER reach a release build (this shipped enabled once — hence the guard).
const DEV_BYPASS_LOGIN = __DEV__ && false;

// Banner icon per notification type, so a like doesn't look like a join request.
const NOTIFICATION_ICON = {
  like: 'heart',
  comment: 'comment-text',
  match: 'cricket',
  achievement: 'trophy',
  tournament: 'trophy-outline',
  chat: 'message-text',
};

const Root = () => {
  const { colors, isDark } = useTheme();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [ready, setReady] = useState(false);

  // Restore a saved session on launch so reopening the app doesn't re-prompt OTP.
  useEffect(() => {
    // Restore the active sport BEFORE the first screens read it, otherwise
    // every sport-scoped query on launch runs with no filter — and the Arena
    // picker centres cricket instead of what you last played. Gated on `ready`
    // so nothing mounts until the value is in place (it's read synchronously
    // during render, so resolving it later would be too late).
    Promise.all([loadSelectedSport(), legendsApi.loadToken()]).then(([, token]) => {
      setIsAuthenticated(!!token);
      setReady(true);
      // Returning user: hand this device's FCM token to the backend so match
      // and award pushes reach it. Fire-and-forget — never blocks start-up.
      if (token) { registerForPush(); legendsApi.refreshSession(); }
    });
    // Hydrate the polymorphic sport rules from the DB (SportConfiguration).
    // Fire-and-forget: bundled config is the fallback if this fails or the
    // backend is older than this endpoint, so scoring never depends on it.
    legendsApi.getSportConfigs().then((res) => {
      if (res.success) applyServerConfigs(res.data);
    }).catch(() => {});
  }, []);

  // Sliding session: back in the foreground → refresh a day-old sign-in.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') legendsApi.refreshSession(); });
    return () => sub.remove();
  }, []);

  // Expired sign-in → the same clean-up as Log out, then Login with a note.
  // Push is unregistered best-effort (that call itself may 401 — harmless).
  useEffect(() => {
    legendsApi.onSessionExpired(async () => {
      unregisterFromPush().catch(() => {});
      await legendsApi.logout();
      clearCurrentUser();
      clearUnreadCount();
      clearUnreadChats();
      clearPlayerSetup();
      setIsAuthenticated(false);
      if (navigationRef.isReady()) navigationRef.reset({ index: 0, routes: [{ name: 'Auth' }] });
      showToast('For your security, please sign in again.', 'info', 5000, { title: 'Signed out' });
    });
    return () => legendsApi.onSessionExpired(null);
  }, []);

  // "Open in Local Legends" on a shared scorecard page: locallegends://match/<id>.
  // getInitialURL covers a cold start (the link launched the app); the listener
  // covers the app already running in the background.
  useEffect(() => {
    if (!ready) return undefined;
    const handle = (url) => {
      const data = parseDeepLink(url);
      if (!data) return;
      if (navigationRef.isReady()) openFromLink(data);
      else setTimeout(() => openFromLink(data), 400);
    };
    Linking.getInitialURL().then(handle).catch(() => {});
    const sub = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => sub.remove();
  }, [ready]);

  // Tapping a notification opens the thing it is about. The server has been
  // attaching a deep-link payload to every push since push was added and
  // nothing read it, so a "You advanced!" and a chat message both just brought
  // the app forward on whatever screen it was left on.
  //
  // Gated on `ready`: a cold start delivers the tap before the navigator
  // mounts, and navigating then is a no-op that loses the tap silently.
  useEffect(() => {
    if (!ready) return undefined;
    return onNotificationTap((data) => {
      // The navigator can still be a frame behind on a cold start.
      if (!openFromNotification(data)) setTimeout(() => openFromNotification(data), 400);
    });
  }, [ready]);

  // A push that arrives while the app is OPEN. Android only draws a tray
  // notification when the app is backgrounded, so a like or comment landing
  // while you're using the app was completely silent — the row went into the
  // bell screen and nothing told you. Instagram shows a banner; so do we.
  //
  // Score pings are data-only and deliberately silent: they refresh a live
  // scorecard, and buzzing the screen every few balls would be unusable.
  useEffect(() => {
    if (!ready) return undefined;
    return onForegroundMessage(({ title, body, data }) => {
      if (!title && !body) return;
      if (data?.type === 'score') return;
      showNotification({
        title: title || 'Local Legends',
        message: body || '',
        icon: NOTIFICATION_ICON[data?.type] || 'bell',
        onPress: () => openFromNotification(data || {}),
      });
    });
  }, [ready]);

  if (!ready) {
    // branded splash while we read the persisted token
    return <SplashScreen />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* Above the sheet provider, so a sheet opened from inside another sheet
          (Start match → team picker) still knows the safe-area insets: sheets
          render in the provider's own layer, outside the navigators' provider. */}
      <SafeAreaProvider>
      <BottomSheetModalProvider>
      <StatusBar
        barStyle={isDark ? 'light-content' : 'dark-content'}
        backgroundColor={colors.bg}
      />
      {/* Themed, so React Navigation's OWN chrome follows the app.
          NavigationContainer had no theme, so it fell back to DefaultTheme — a
          light bar with dark text — and the 24 screens that set
          headerShown:true each rendered a light system header inside a dark
          app. Four of them were "fixed" one at a time by hiding the header and
          hand-drawing a replacement; this is the fix the other twenty needed,
          and it costs one prop instead of twenty edits (several of those
          screens have no back button of their own, so hiding their header
          would have stranded them). */}
      <NavigationContainer
        ref={navigationRef}
        theme={{
          ...(isDark ? DarkTheme : DefaultTheme),
          colors: {
            ...(isDark ? DarkTheme : DefaultTheme).colors,
            background: colors.bg,
            card: colors.surfaceLow,      // header + tab bar surface
            text: colors.textPrimary,
            border: colors.faint,
            primary: colors.lime,          // back arrow + header tint
            notification: colors.coral,
          },
        }}>
          <Stack.Navigator
          id="RootStack"
          screenOptions={{ headerShown: false, animationEnabled: false, cardStyle: { backgroundColor: colors.bg } }}
          initialRouteName={(DEV_BYPASS_LOGIN) ? 'MainApp' : (isAuthenticated ? 'SportPicker' : 'Auth')}
        >
          <Stack.Screen name="Auth" component={AuthNavigator} />
          {/* SportPicker shown on every launch after auth */}
          <Stack.Screen name="SportPicker" component={SportPickerScreen} />
          {/* Asked once on the way into cricket, and skippable — see the screen. */}
          <Stack.Screen name="PlayerSetup" component={PlayerSetupScreen} />
          <Stack.Screen name="HistoricalStatsQuestion" component={HistoricalStatsQuestionScreen} />
          <Stack.Screen name="HistoricalStatsSource" component={HistoricalStatsSourceScreen} />
          <Stack.Screen name="HistoricalStatsUpload" component={HistoricalStatsUploadScreen} />

          <Stack.Screen name="HistoricalStatsSuccess" component={HistoricalStatsSuccessScreen} />
          <Stack.Screen name="RummyHome" component={RummyHomeScreen} />
          <Stack.Screen name="RummyNewGame" component={RummyNewGameScreen} />
          <Stack.Screen name="RummyGame" component={RummyGameScreen} />
          <Stack.Screen name="MainApp" component={AppNavigator} />
        </Stack.Navigator>
      </NavigationContainer>
      <ToastHost />
      </BottomSheetModalProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
};

const App = () => (
  <ThemeProvider>
    <Root />
  </ThemeProvider>
);

export default App;
