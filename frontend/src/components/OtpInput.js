// OtpInput — the verification-code boxes, shared by Login's code step and
// MobileVerificationScreen.
//
//   <OtpInput value={code} onChange={setCode} onComplete={verify} error={err} shakeKey={n} />
//
// - ONE real TextInput holds the whole code, laid invisibly over the boxes, so
//   a tap anywhere on the row focuses it, and paste, the keyboard's "From
//   Messages" suggestion (iOS oneTimeCode) and Android's SMS autofill
//   (autoComplete sms-otp) all land in one place.
// - The last digit calls onComplete: no extra tap after typing or autofill.
// - Bump `shakeKey` to shake the row (a wrong code); it doesn't move under
//   Reduce Motion. `error` draws the boxes red and reads under them.
import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { Animated, Platform, StyleSheet, TextInput, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';
import { radius, space } from '../theme/tokens';
import { AppText } from './ui';
import { haptic } from '../utils/haptics';
import useReducedMotion from '../utils/useReducedMotion';

const OtpInput = forwardRef(function OtpInput({
  value = '', onChange, onComplete, length = 4, error, shakeKey = 0, editable = true, autoFocus = true, done = false,
}, ref) {
  const DS = useTheme().colors;
  const reduceMotion = useReducedMotion();
  const [focused, setFocused] = useState(false);
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!shakeKey) return;
    haptic.warn();
    if (reduceMotion) return;
    shake.setValue(0);
    Animated.sequence([10, -10, 7, -7, 3, 0].map((x) =>
      Animated.timing(shake, { toValue: x, duration: 45, useNativeDriver: true }))).start();
  }, [shakeKey, reduceMotion, shake]);

  const change = (text) => {
    const digits = text.replace(/\D/g, '').slice(0, length);
    if (digits.length > value.length) haptic.tick();
    onChange?.(digits);
    if (digits.length === length && digits !== value) onComplete?.(digits);
  };

  const active = Math.min(value.length, length - 1);
  return (
    <View>
      <Animated.View style={[styles.row, { transform: [{ translateX: shake }] }]}>
        {Array.from({ length }).map((_, i) => {
          const on = (focused && i === active) || done;
          return (
            <View key={i} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
              style={[styles.box, { backgroundColor: DS.surfaceHigh, borderColor: DS.border },
                i < value.length && { borderColor: DS.borderAccent },
                on && { borderColor: DS.lime, backgroundColor: DS.tintAccent },
                !!error && { borderColor: DS.dangerTxt }]}>
              <AppText variant="title1" tabular maxFontSizeMultiplier={1.2}>{value[i] || ''}</AppText>
            </View>
          );
        })}
        <TextInput
          ref={ref}
          value={value}
          onChangeText={change}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          autoFocus={autoFocus}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
          maxLength={length}
          caretHidden
          editable={editable && !done}
          selectionColor="transparent"
          accessibilityLabel={`Verification code, ${length} digits`}
          accessibilityHint={error || undefined}
          style={styles.hidden}
        />
      </Animated.View>
      {/* Reserved space, so the error appearing doesn't shove the button down. */}
      <AppText variant="footnote" tone="danger" align="center" accessibilityLiveRegion="polite"
        style={{ minHeight: 20, marginTop: space.sm }}>
        {error || ''}
      </AppText>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: space.md, width: '100%' },
  box: {
    flex: 1, height: 64, borderRadius: radius.lg, borderWidth: 2, alignItems: 'center', justifyContent: 'center',
  },
  // Invisible but not hidden: iOS only offers the code from Messages to an
  // input it can see.
  hidden: { ...StyleSheet.absoluteFillObject, opacity: 0.011, color: 'transparent' },
});

export default OtpInput;
