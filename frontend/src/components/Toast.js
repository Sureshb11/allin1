import { useTheme, useThemedStyles } from "../theme/ThemeContext"; // Toast — branded, non-blocking in-app notifications to replace OS Alert popups.
// Mount <ToastHost/> once at the app root; call showToast(message, type?) from
// anywhere (no context/props needed). Types: 'success' | 'error' | 'info'.
//
//   import { showToast } from '../components/Toast';
//   showToast('OTP sent · code 1234', 'success');

import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Text, StyleSheet, Animated, Easing, TouchableOpacity, PanResponder, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { haptic } from '../utils/haptics';
import { type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';

// Colours come from the active palette (accent green / semantic red / neutral),
// so a toast reads correctly in dark, light and sunlight — the old fixed lime
// and blue were near-invisible on white and blue is retired from the brand.
const kindOf = (C, type) => ({
  success: { color: C.lime, icon: 'check-circle' },
  error: { color: C.coral, icon: 'alert-circle' },
  info: { color: C.textVariant, icon: 'information' },
})[type] || { color: C.textVariant, icon: 'information' };

// Tiny module-level pub/sub so any module can fire a toast without a provider tree.
let listener = null;
let seq = 0;
// options: { title, icon, onPress, action: { label, onPress }, haptic: false }
//   `action` draws a button on the right — "Undo" after a step that's cheap to
//   reverse — and keeps the toast up longer (5s) so there's time to reach it.
// Every toast is also announced to VoiceOver / TalkBack.
// Legacy note on options: — every success/error toast
// carries a matching tap so the outcome is felt as well as seen; pass
// haptic:false where the caller already fired its own.
export function showToast(message, type = 'info', duration = 2600, options = {}) {
  if (options.haptic !== false) {
    if (type === 'error') haptic.warn();
    else if (type === 'success') haptic.success();   // the system's "done" feel, not a tap tick
  }
  const d = options.action && duration === 2600 ? 5000 : duration;
  AccessibilityInfo.announceForAccessibility?.([options.title, message].filter(Boolean).join('. '));
  listener?.({ id: ++seq, message, type, duration: d, ...options });
}

// An incoming push, shown while the app is open. Android only draws a tray
// notification when the app is BACKGROUNDED, so without this a like or comment
// arriving while you're looking at the app is completely silent.
//
// Same banner as a toast — it already slides down from the top, dismisses on
// swipe and is tappable — plus a title line and a tap action, so it behaves the
// way a notification should rather than being a second widget to maintain.
export function showNotification({ title, message, icon, onPress }) {
  listener?.({ id: ++seq, message, title, icon, onPress, type: 'info', duration: 4200 });
}

export function ToastHost() {const s = useThemedStyles(makeS);const C = useTheme().colors;
  const [toast, setToast] = useState(null);
  const a = useRef(new Animated.Value(0)).current;
  const pan = useRef(new Animated.ValueXY()).current;
  const timer = useRef(null);

  // Clears only the toast it was hiding. A tap action (Undo, a notification's
  // onPress) can raise a new toast while this one fades; clearing blindly on
  // completion wiped the new one before it was seen.
  const shownId = useRef(null);
  const hide = () => {
    const id = shownId.current;
    Animated.timing(a, { toValue: 0, duration: 180, easing: Easing.in(Easing.quad), useNativeDriver: false }).
    start(({ finished }) => { if (finished && shownId.current === id) setToast(null); });
  };

  const panResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, gestureState) => Math.abs(gestureState.dy) > 5,
      onPanResponderMove: (_, gestureState) => {
        if (gestureState.dy < 0) { // Only allow swiping up
          pan.y.setValue(gestureState.dy);
        }
      },
      onPanResponderRelease: (_, gestureState) => {
        if (gestureState.dy < -20) {
          hide();
        } else {
          Animated.spring(pan, { toValue: { x: 0, y: 0 }, useNativeDriver: false }).start();
        }
      }
    })
  ).current;

  useEffect(() => {
    listener = (t) => {
      clearTimeout(timer.current);
      shownId.current = t.id;
      setToast(t);
      a.setValue(0);
      pan.setValue({ x: 0, y: 0 });
      Animated.spring(a, { toValue: 1, friction: 7, tension: 70, useNativeDriver: false }).start();
      timer.current = setTimeout(hide, t.duration);
    };
    return () => {listener = null;clearTimeout(timer.current);};
  }, [a, pan]);

  if (!toast) return null;
  const k = kindOf(C, toast.type);
  const style = {
    opacity: a,
    transform: [
      { translateY: a.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) },
      { translateY: pan.y }
    ]
  };

  return (
    <Animated.View pointerEvents="box-none" style={[s.wrap, style]} {...panResponder.panHandlers}>
      <TouchableOpacity accessibilityRole="button"
        activeOpacity={0.9}
        onPress={() => { const go = toast.onPress; hide(); go?.(); }}
        style={[s.card, { borderColor: k.color + '33' }]}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: k.color + '1A', borderRadius: radiusScale.xl }]} />
        <Icon name={toast.icon || k.icon} size={20} color={k.color} />
        <View style={{ flex: 1 }}>
          {!!toast.title && <Text style={s.title} numberOfLines={1}>{toast.title}</Text>}
          <Text style={s.msg} numberOfLines={3}>{toast.message}</Text>
        </View>
        {!!toast.action && (
          <TouchableOpacity hitSlop={10} accessibilityRole="button" accessibilityLabel={toast.action.label}
            onPress={() => { const act = toast.action.onPress; hide(); act?.(); }}
            style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: radiusScale.full, backgroundColor: C.lime + '26' }}>
            <Text style={[s.title, { color: C.lime, marginBottom: 0 }]}>{toast.action.label}</Text>
          </TouchableOpacity>
        )}
        {!!toast.onPress && !toast.action && <Icon name="chevron-right" size={18} color={k.color} />}
      </TouchableOpacity>
    </Animated.View>);

}

const makeS = (C) => StyleSheet.create({
  wrap: { position: 'absolute', top: 54, left: 16, right: 16, zIndex: 9999, alignItems: 'center' },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: C.surface, borderRadius: radiusScale.xl, paddingVertical: 13, paddingHorizontal: 16,
    borderWidth: 1, maxWidth: 520, width: '100%',
    shadowColor: fixed.shadow, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.4, shadowRadius: 14, elevation: 12
  },
  title: { color: C.ink, fontSize: typeScale.callout.fontSize, fontWeight: '800', marginBottom: 1 },
  msg: { flex: 1, color: C.ink, fontSize: typeScale.callout.fontSize, fontWeight: '600', lineHeight: 19 }
});