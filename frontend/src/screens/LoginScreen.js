// LoginScreen — "Stadium Under Lights" redesign (Kinetic Athlete).
// Deep-night surfaces with an electric-blue glow; the blue gradient is the
// primary action identity, lime is reserved for the LIVE signal.
import { useTheme, useThemedStyles } from "../theme/ThemeContext";
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, TextInput,
  KeyboardAvoidingView, Platform, StatusBar, ScrollView, Modal, Animated
} from 'react-native';
import { BottomSheetModal, BottomSheetBackdrop, BottomSheetScrollView } from '@gorhom/bottom-sheet';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import Svg, { Defs, RadialGradient, Stop, Rect } from 'react-native-svg';
import legendsApi from '../services/LegendsApi';
import { showToast } from '../components/Toast';
import { haptic } from '../utils/haptics';
import BrandLogo from '../components/BrandLogo';
import GradientButton from '../components/GradientButton';
import ThemeToggleButton from '../components/ThemeToggleButton';
import OtpInput from '../components/OtpInput';
import { type, radius as radiusScale } from '../theme/tokens';

// ISO badge instead of a flag emoji: the RN font patch forces the app font on every
// Text, and on iOS the regional-indicator flags rendered as two missing-glyph
// boxes (which also widened the picker until the phone field read "000…").
const COUNTRIES = [
  { code: '+91', name: 'India', iso: 'IN' },
  { code: '+1', name: 'USA', iso: 'US' },
  { code: '+44', name: 'UK', iso: 'GB' },
  { code: '+61', name: 'Australia', iso: 'AU' },
  { code: '+965', name: 'Kuwait', iso: 'KW' },
  { code: '+971', name: 'UAE', iso: 'AE' },
];

function TopGlow({ color, dim }) {
  const scale = useRef(new Animated.Value(1)).current;
  const animX = useRef(new Animated.Value(0)).current;
  const animY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.loop(
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.15, duration: 3000, useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: 3000, useNativeDriver: true })
        ])
      ),
      Animated.loop(
        Animated.sequence([
          Animated.timing(animX, { toValue: 40, duration: 4000, useNativeDriver: true }),
          Animated.timing(animY, { toValue: 20, duration: 3500, useNativeDriver: true }),
          Animated.timing(animX, { toValue: -20, duration: 4500, useNativeDriver: true }),
          Animated.timing(animY, { toValue: 0, duration: 3000, useNativeDriver: true }),
          Animated.timing(animX, { toValue: 0, duration: 3000, useNativeDriver: true }),
        ])
      )
    ]).start();
  }, []);

  return (
    <Animated.View pointerEvents="none" style={{ 
      position: 'absolute', top: -50, left: -50, right: -50, bottom: -50, 
      transform: [{ scale }, { translateX: animX }, { translateY: animY }] 
    }}>
      <Svg width="100%" height={420}>
        <Defs>
          <RadialGradient id="lg" cx="50%" cy="0%" r="85%">
            <Stop offset="0" stopColor={color} stopOpacity={dim ? 0.18 : 0.35} />
            <Stop offset="0.6" stopColor={color} stopOpacity={0.05} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="420" fill="url(#lg)" />
      </Svg>
    </Animated.View>
  );
}

export default function LoginScreen({ navigation }) {
  const { colors: DS, isDark } = useTheme();
  const s = useThemedStyles(makeS);
  const [countryCode, setCountryCode] = useState('+91');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [otp, setOtp] = useState('');
  const [successAnim, setSuccessAnim] = useState(false);
  const focusPhoneAnim = useRef(new Animated.Value(0)).current;
  const [showOtpStep, setShowOtpStep] = useState(false);
  
  // Bottom Sheet Ref for Country Code
  const bottomSheetModalRef = useRef(null);
  const snapPoints = ['50%'];
  const handlePresentModalPress = useCallback(() => {
    bottomSheetModalRef.current?.present();
  }, []);
  const handleSheetChanges = useCallback((index) => {
    // console.log('handleSheetChanges', index);
  }, []);
  const renderBackdrop = useCallback((props) => (
    <BottomSheetBackdrop {...props} disappearsOnIndex={-1} appearsOnIndex={0} opacity={0.6} />
  ), []);
  const [showNameStep, setShowNameStep] = useState(false);
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  // Seconds until "Resend code" works: 60 after the first send, 120 after a
  // resend. It used to be tappable at once, as often as you liked.
  const [resendIn, setResendIn] = useState(0);
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((x) => x - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);
  const otpRef = useRef(null);

  const selectedCountry = COUNTRIES.find((c) => c.code === countryCode) || COUNTRIES[0];

  const focusOtpInput = () => {
    haptic.tick();
    if (otpRef.current) {
      otpRef.current.blur();
      setTimeout(() => {
        otpRef.current?.focus();
      }, 50);
    }
  };

  const handleSendOtp = async () => {
    haptic.tick();
    const cleaned = phoneNumber.replace(/\s/g, '');
    if (cleaned.length < 10) {
      showToast('Enter a valid 10-digit phone number', 'error');
      return;
    }
    setLoading(true);
    try {
      const result = await legendsApi.sendOtp(cleaned, countryCode);
      if (result.success) {
        setResendIn(showOtpStep ? 120 : 60);
        setOtp(''); setOtpError('');
        setShowOtpStep(true);
        showToast(`Code sent to ${countryCode} ${phoneNumber} · test 1234`, 'success', 3200);
        setTimeout(() => focusOtpInput(), 300);
      } else {
        showToast(result.error || 'Failed to send OTP. Try again.', 'error');
      }
    } catch {
      showToast('Server unreachable. Check your connection.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (value = otp) => {
    if (loading) return;
    if (value.length < 4) { setOtpError('Enter all 4 digits'); return; }
    setLoading(true);
    try {
      const cleaned = phoneNumber.replace(/\s/g, '');
      const result = await legendsApi.verifyOtp(cleaned, value, countryCode);
      if (result.success) {
        if (result.isNewUser) {
          setShowNameStep(true);
        } else {
          navigation.replace('SportPicker');
        }
      } else {
        // Under the boxes, with a shake, and cleared for the next try. The API
        // says "Invalid OTP"; say what it means.
        setOtpError(!result.error || /invalid otp/i.test(result.error) ? 'That code didn’t match. Try again.' : result.error);
        setOtp('');
        setShakeKey((k) => k + 1);
      }
    } catch {
      showToast('Server unreachable. Check your connection.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveName = async () => {
    const name = fullName.trim().replace(/\s+/g, ' ');
    if (name.length < 2) {
      showToast('Enter your name to continue', 'error');
      return;
    }
    const parts = name.split(' ');
    const firstName = parts[0];
    const lastName = parts.slice(1).join(' ') || '';
    setLoading(true);
    try {
      const result = await legendsApi.updateUserProfile({ firstName, lastName });
      if (result.success) {
        showToast(`Welcome to the arena, ${firstName}!`, 'success');
        navigation.replace('SportPicker');
      } else {
        showToast(result.error || 'Could not save your name. Try again.', 'error');
      }
    } catch {
      showToast('Server unreachable. Check your connection.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />
      <TopGlow color={DS.blueSoft} dim={!isDark} />

      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {/* Brand Header */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 24, paddingTop: 56, paddingBottom: 8 }}>
          <BrandLogo tagline scale={1.2} />
          <ThemeToggleButton />
        </View>

        {/* Hero Step Title */}
        <View style={s.hero}>
          {showNameStep || showOtpStep ? (
            <View style={[s.pill, s.pillBlue]}>
              <Icon name={showNameStep ? 'account-star' : 'shield-check'} size={14} color={DS.blueSoft} />
              <Text style={[s.pillTxt, { color: DS.blueSoft }]}>{showNameStep ? 'ALMOST THERE' : 'VERIFY CODE'}</Text>
            </View>
          ) : (
            <View style={s.pill}>
              <View style={s.pillDot} />
              <Text style={s.pillTxt}>LIVE ARENA ACCESS</Text>
            </View>
          )}

          <Text style={s.h1}>
            {showNameStep ? (
              <>What's your{'\n'}<Text style={s.h1Accent}>name?</Text></>
            ) : showOtpStep ? (
              <>Enter the{'\n'}<Text style={s.h1Accent}>code</Text></>
            ) : (
              <>Get into{'\n'}the <Text style={s.h1Accent}>action</Text></>
            )}
          </Text>

          <Text style={s.sub}>
            {showNameStep ? (
              "This is how you'll show up on leaderboards and in your circle."
            ) : showOtpStep ? (
              `We sent a 4-digit verification code to ${countryCode} ${phoneNumber}.`
            ) : (
              "Enter your mobile number to receive a one-time code and join the arena."
            )}
          </Text>
        </View>

        {/* Form Container */}
        <View style={s.form}>
          {showNameStep ? (
            <>
              {/* Live Player Card Preview */}
              <View style={s.namePreviewBox}>
                <View style={s.avatarCircle}>
                  <Text style={s.avatarInitials}>
                    {fullName.trim()
                      ? fullName
                          .trim()
                          .split(' ')
                          .filter(Boolean)
                          .map((n) => n[0])
                          .join('')
                          .slice(0, 2)
                          .toUpperCase()
                      : '⚡'}
                  </Text>
                </View>
                <View style={s.namePreviewTextWrap}>
                  <Text style={s.previewTitle}>ARENA PLAYER CARD</Text>
                  <Text style={s.previewName} numberOfLines={1}>
                    {fullName.trim() || 'Your Name'}
                  </Text>
                  <Text style={s.previewTag}>Local Legends • Verified Athlete</Text>
                </View>
              </View>

              <Text style={s.label}>ENTER YOUR FULL NAME</Text>
              <View style={s.nameInputContainer}>
                <TextInput
                  style={s.nameInput}
                  placeholder="e.g. Virat Kohli"
                  placeholderTextColor={DS.textMuted}
                  value={fullName}
                  onChangeText={setFullName}
                  autoCapitalize="words"
                  autoFocus
                  textContentType="name"
                  autoComplete="name"
                  accessibilityLabel="Your full name"
                  editable={!loading}
                  returnKeyType="done"
                  onSubmitEditing={handleSaveName}
                />
                {fullName.length > 0 && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Clear name" onPress={() => setFullName('')} style={s.clearInputBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                    <Icon name="close-circle" size={20} color={DS.textMuted} />
                  </TouchableOpacity>
                )}
              </View>

              <GradientButton
                label="Enter the Arena"
                icon="arrow-right"
                iconRight
                onPress={handleSaveName}
                loading={loading}
                disabled={fullName.trim().length < 2}
                height={56}
                style={s.primary}
                textStyle={{ fontSize: type.body.fontSize }}
              />
            </>
          ) : showOtpStep ? (
            <>
              <Text style={[s.label, { marginBottom: 12 }]}>VERIFICATION CODE</Text>
              {/* Tap anywhere on the boxes for the keyboard; the last digit
                  verifies. iOS offers the code from Messages above the keys. */}
              <OtpInput ref={otpRef} value={otp} error={otpError} shakeKey={shakeKey}
                onChange={(d) => { setOtp(d); if (otpError) setOtpError(''); }}
                onComplete={handleVerifyOtp} />

              {/* Quick Auto-fill Chip */}
              <TouchableOpacity
                style={s.testCodeChip}
                activeOpacity={0.7}
                accessibilityRole="button" accessibilityLabel="Use the test code, 1 2 3 4"
                onPress={() => { setOtp('1234'); setOtpError(''); handleVerifyOtp('1234'); }}
              >
                <Icon name="lightning-bolt" size={14} color={DS.lime} />
                <Text style={s.testCodeTxt}>
                  Test code <Text style={s.testCodeBold}>1234</Text> · tap to use
                </Text>
              </TouchableOpacity>

              <GradientButton
                label="Verify & Join"
                icon="arrow-right"
                iconRight
                onPress={() => handleVerifyOtp()}
                loading={loading}
                disabled={otp.length < 4}
                height={56}
                style={s.primary}
                textStyle={{ fontSize: type.body.fontSize }}
              />

              <View style={s.altRow}>
                <TouchableOpacity accessibilityRole="button" hitSlop={8}
                  onPress={() => { setShowOtpStep(false); setOtp(''); setOtpError(''); }}>
                  <Text style={s.linkMuted}>← Change number</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" hitSlop={8} onPress={handleSendOtp}
                  disabled={loading || resendIn > 0} accessibilityState={{ disabled: loading || resendIn > 0 }}>
                  <Text style={[s.linkAccent, resendIn > 0 && { color: DS.textMuted }]}>
                    {resendIn > 0 ? `Resend in ${Math.floor(resendIn / 60)}:${String(resendIn % 60).padStart(2, '0')}` : 'Resend code'}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <>
              <Animated.Text style={[s.label, { 
                opacity: focusPhoneAnim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
                transform: [{ translateY: focusPhoneAnim.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }]  // 15 slid it under the input row
              }]}>
                PHONE NUMBER
              </Animated.Text>
              <View style={s.phoneRow}>
                <TouchableOpacity
                  style={s.country}
                  onPress={handlePresentModalPress}
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel={`Country code ${selectedCountry.name || ''} ${countryCode}. Change`}
                >
                  <View style={s.isoBadge}><Text style={s.isoText}>{selectedCountry.iso}</Text></View>
                  <Text style={s.code}>{countryCode}</Text>
                  <Icon name="chevron-down" size={16} color={DS.textMuted} />
                </TouchableOpacity>

                <Animated.View style={[s.phoneInputWrap, { 
                  borderColor: focusPhoneAnim.interpolate({ inputRange: [0, 1], outputRange: [DS.surfaceHighest, DS.blueSoft] })
                }]}>
                  <TextInput
                    style={s.phoneInputInner}
                    placeholder="00000 00000"
                    placeholderTextColor={DS.textMuted}
                    value={phoneNumber}
                    onChangeText={(t) => {
                      setPhoneNumber(t.replace(/\D/g, '').slice(0, 10));
                      if (t.length > 0) Animated.timing(focusPhoneAnim, { toValue: 1, duration: 200, useNativeDriver: false }).start();
                    }}
                    onFocus={() => Animated.timing(focusPhoneAnim, { toValue: 1, duration: 200, useNativeDriver: false }).start()}
                    onBlur={() => { if (!phoneNumber) Animated.timing(focusPhoneAnim, { toValue: 0, duration: 200, useNativeDriver: false }).start(); }}
                    keyboardType="phone-pad"
                    textContentType="telephoneNumber"
                    autoComplete="tel"
                    accessibilityLabel="Phone number, 10 digits"
                    maxLength={10}
                    editable={!loading}
                  />
                </Animated.View>
              </View>
              {/* Why Send OTP is still grey: it stays disabled until all ten
                  digits are in, and said nothing about it. */}
              <Text style={s.phoneHint} accessibilityLiveRegion="polite">
                {phoneNumber.length > 0 && phoneNumber.length < 10
                  ? `${10 - phoneNumber.length} more digit${10 - phoneNumber.length === 1 ? '' : 's'}`
                  : ' '}
              </Text>

              {/* Bottom Sheet for Country Code Selection */}
              <BottomSheetModal
                ref={bottomSheetModalRef}
                index={0}
                snapPoints={snapPoints}
                enableDynamicSizing={false}
                onChange={handleSheetChanges}
                backdropComponent={renderBackdrop}
                backgroundStyle={{ backgroundColor: DS.surfaceHigh }}
                handleIndicatorStyle={{ backgroundColor: DS.textMuted }}
              >
                <BottomSheetScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingVertical: 10 }}>
                  <Text style={[s.label, { paddingHorizontal: 20, marginBottom: 12, marginTop: 4, letterSpacing: 1.2 }]}>
                    SELECT COUNTRY
                  </Text>
                  {COUNTRIES.map((c) => (
                    <TouchableOpacity
                      key={c.code}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: c.code === countryCode }}
                      accessibilityLabel={`${c.name} ${c.code}`}
                      style={[s.dropRow, c.code === countryCode && s.dropRowActive]}
                      onPress={() => {
                        setCountryCode(c.code);
                        bottomSheetModalRef.current?.dismiss();
                      }}
                    >
                      <View style={s.isoBadge}><Text style={s.isoText}>{c.iso}</Text></View>
                      <Text numberOfLines={1} style={s.dropName}>{c.name}</Text>
                      <Text style={s.dropCode}>{c.code}</Text>
                      {c.code === countryCode && <Icon name="check-circle" size={18} color={DS.lime} />}
                    </TouchableOpacity>
                  ))}
                </BottomSheetScrollView>
              </BottomSheetModal>

              <GradientButton
                label="Send OTP"
                icon="lightning-bolt"
                iconRight
                onPress={handleSendOtp}
                loading={loading}
                disabled={phoneNumber.length < 10}
                height={56}
                style={s.primary}
                textStyle={{ fontSize: type.body.fontSize }}
              />
            </>
          )}
        </View>

        <Text style={s.footer}>
          By continuing you agree to Local Legends'{'\n'}
          <Text style={s.footerLink}>Terms of Service</Text> & <Text style={s.footerLink}>Privacy Policy</Text>
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const makeS = (DS) => StyleSheet.create({
  root: { flex: 1, backgroundColor: DS.bg },
  scroll: { flexGrow: 1, paddingBottom: 32 },

  hero: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 20 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start',
    backgroundColor: DS.lime + '1f', borderRadius: radiusScale.xl, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 16
  },
  pillBlue: { backgroundColor: DS.blueSoft + '2b' },
  pillDot: { width: 7, height: 7, borderRadius: radiusScale.full, backgroundColor: DS.lime },
  pillTxt: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.lime, letterSpacing: 1.5 },
  h1: { fontSize: type.display.fontSize, fontWeight: '900', color: DS.textPrimary, lineHeight: 48, letterSpacing: -0.5 },
  h1Accent: { color: DS.blueSoft },
  sub: { fontSize: type.subhead.fontSize, fontWeight: '600', color: DS.textVariant, lineHeight: 22, marginTop: 12 },

  form: {
    marginHorizontal: 16, backgroundColor: DS.surfaceLow, borderRadius: radiusScale.xxl, padding: 20,
    ...(DS.mode === 'dark' ? {
      shadowColor: DS.blueSoft, shadowOpacity: 0.15, shadowRadius: 20,
      shadowOffset: { width: 0, height: 0 }, elevation: 6,
    } : {}),
  },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  label: { fontSize: type.caption.fontSize, fontWeight: '800', color: DS.textSecondary, letterSpacing: 1.8 },

  phoneRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  country: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.xl, paddingHorizontal: 14, height: 58,
    borderWidth: 1.5, borderColor: DS.surfaceHighest
  },
  isoBadge: {
    minWidth: 30, height: 22, paddingHorizontal: 5, borderRadius: radiusScale.sm,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: DS.tintAccentStrong, borderWidth: 1, borderColor: DS.borderAccent,
  },
  isoText: { fontSize: type.micro.fontSize, fontWeight: '900', letterSpacing: 0.8, color: DS.lime },
  code: { fontSize: type.body.fontSize, fontWeight: '800', color: DS.textPrimary },
  phoneInputWrap: {
    flex: 1, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.xl, height: 58,
    borderWidth: 1.5, overflow: 'hidden'
  },
  phoneInputInner: {
    flex: 1, paddingHorizontal: 16,
    fontSize: type.headline.fontSize, fontWeight: '800', color: DS.textPrimary, letterSpacing: 1.2
  },
  namePreviewBox: {
    flexDirection: 'row', alignItems: 'center', gap: 14,
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.xl, padding: 14, marginBottom: 18,
    borderWidth: 1.5, borderColor: DS.blueSoft + '40'
  },
  avatarCircle: {
    width: 52, height: 52, borderRadius: radiusScale.full,
    backgroundColor: DS.lime, alignItems: 'center', justifyContent: 'center',
    shadowColor: DS.lime, shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.3, shadowRadius: 6, elevation: 4
  },
  avatarInitials: { fontSize: type.title3.fontSize, fontWeight: '900', color: DS.bg },
  namePreviewTextWrap: { flex: 1 },
  previewTitle: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.blueSoft, letterSpacing: 1.5 },
  previewName: { fontSize: type.headline.fontSize, fontWeight: '900', color: DS.textPrimary, marginTop: 2 },
  previewTag: { fontSize: type.micro.fontSize, fontWeight: '600', color: DS.textMuted, marginTop: 2 },

  nameInputContainer: { position: 'relative', justifyContent: 'center', marginTop: 10, marginBottom: 16 },
  nameInput: {
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, paddingLeft: 16, paddingRight: 44, height: 58,
    fontSize: type.headline.fontSize, fontWeight: '800', color: DS.textPrimary,
    borderWidth: 1.5, borderColor: DS.surfaceHighest
  },
  clearInputBtn: { position: 'absolute', right: 14 },

  dropdown: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, marginTop: 12, overflow: 'hidden' },
  dropRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14 },
  dropRowActive: { backgroundColor: DS.blueDeep + '22' },
  dropName: { flex: 1, fontSize: type.subhead.fontSize, color: DS.textPrimary, fontWeight: '600' },
  dropCode: { fontSize: type.callout.fontSize, color: DS.textMuted, fontWeight: '600' },


  testCodeChip: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: DS.lime + '14', borderRadius: radiusScale.xl, paddingVertical: 8, paddingHorizontal: 14,
    marginTop: 12, alignSelf: 'center'
  },
  testCodeTxt: { fontSize: type.caption.fontSize, fontWeight: '600', color: DS.textSecondary },
  testCodeBold: { color: DS.lime, fontWeight: '800' },

  primary: { borderRadius: radiusScale.xl, marginTop: 18 },

  altRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  linkMuted: { fontSize: type.callout.fontSize, color: DS.textVariant, fontWeight: '700', paddingVertical: 6 },
  linkAccent: { fontSize: type.callout.fontSize, color: DS.blueSoft, fontWeight: '800', paddingVertical: 6 },

  phoneHint: { fontSize: type.caption.fontSize, color: DS.textMuted, marginTop: 6, minHeight: 16 },
  footer: { fontSize: type.caption.fontSize, color: DS.textSecondary, textAlign: 'center', marginTop: 24, paddingHorizontal: 24, lineHeight: 18 },
  footerLink: { color: DS.textVariant, fontWeight: '800' }
});
