import { useTheme, useThemedStyles } from "../theme/ThemeContext";
import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, TouchableOpacity, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import { registerForPush } from '../services/push';
import { haptic } from '../utils/haptics';
import BrandLogo from '../components/BrandLogo';
import ThemeToggleButton from '../components/ThemeToggleButton';

import { showToast } from '../components/Toast';
import { AppText, Button } from '../components/ui';
import { radius, space } from '../theme/tokens';
import OtpInput from '../components/OtpInput';
const CODE_LENGTH = 4;
const FIRST_WAIT = 60;   // seconds before the first resend
const RESEND_WAIT = 120; // and after each resend

const MobileVerificationScreen = ({ route, navigation }) => {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const { phoneNumber, countryCode } = route.params || {};

  // ONE input holds the whole code; the four boxes only draw it. Four separate
  // one-character fields can't take a pasted code or the keyboard's "From
  // Messages" suggestion — iOS fills the focused field, which held one digit.
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [verified, setVerified] = useState(false);
  const [timer, setTimer] = useState(FIRST_WAIT);
  const inputRef = useRef(null);
  const [shakeKey, setShakeKey] = useState(0);

  // One countdown, driven by the value itself (it was two copies of the same
  // setInterval, one per path).
  useEffect(() => {
    if (timer <= 0) return undefined;
    const t = setTimeout(() => setTimer((x) => x - 1), 1000);
    return () => clearTimeout(t);
  }, [timer]);
  const canResend = timer === 0 && !loading;

  const formatTime = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  const wrongCode = (msg) => {
    setError(msg);
    setCode('');
    setShakeKey((k) => k + 1); // OtpInput shakes and buzzes
  };

  const verify = async (value = code) => {
    if (loading || verified) return;
    if (value.length < CODE_LENGTH) { setError(`Enter all ${CODE_LENGTH} digits`); return; }
    if (!phoneNumber) {
      showToast('Go back and enter your number again.', 'error', 4000, { title: 'Missing phone number' });
      return;
    }
    setLoading(true);
    try {
      const cleaned = String(phoneNumber).replace(/\s/g, '');
      const res = await legendsApi.verifyOtp(cleaned, value, countryCode);
      if (res.success) {
        haptic.success();
        setVerified(true);
        setTimeout(() => {
          registerForPush();
          navigation.replace('SportPicker');
        }, 700);
      } else {
        // The API says "Invalid OTP"; say what it means.
        wrongCode(!res.error || /invalid otp/i.test(res.error) ? 'That code didn’t match. Try again.' : res.error);
      }
    } catch {
      showToast('Check your connection and try again.', 'error', 4000, { title: 'Couldn’t reach the server' });
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (!canResend) return;
    setLoading(true);
    setTimer(RESEND_WAIT);
    setCode('');
    setError('');
    const cleaned = String(phoneNumber || '').replace(/\s/g, '');
    const res = await legendsApi.sendOtp(cleaned, countryCode);
    setLoading(false);
    if (res.success) showToast('A new code is on its way.', 'success');
    else { setTimer(0); showToast(res.error || 'Please try again.', 'error', 4000, { title: 'Couldn’t resend the code' }); }
    inputRef.current?.focus();
  };

  const displayPhone = phoneNumber ? `${countryCode || ''} ${phoneNumber}`.trim() : 'your phone';

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={[styles.topBar, { justifyContent: 'space-between' }]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8}
          style={styles.backButton} onPress={() => navigation.goBack()} activeOpacity={0.7}>
          <Icon name="arrow-left" size={20} color={DS.textPrimary} />
        </TouchableOpacity>
        <BrandLogo scale={0.8} />
        <ThemeToggleButton />
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.contentContainer}
        keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <View style={styles.mainContent}>
          <View style={styles.pillBadge}>
            <Icon name="shield-check" size={14} color={DS.lime} />
            <AppText variant="micro" tone="accent" upper>Security verification</AppText>
          </View>

          <AppText variant="title1" align="center">Verify your number</AppText>
          <AppText variant="callout" tone="muted" align="center" style={{ marginTop: space.sm, marginBottom: space.xxl }}>
            Enter the {CODE_LENGTH}-digit code sent to{'\n'}
            <AppText variant="callout" weight="700" tone="secondary">{displayPhone}</AppText>
          </AppText>

          <OtpInput ref={inputRef} value={code} onChange={(d) => { setCode(d); if (error) setError(''); }}
            onComplete={verify} error={error} shakeKey={shakeKey} done={verified} />

          {/* SMS isn't wired yet: the API accepts 1234 for every number. This
              chip goes when a real provider sends codes. */}
          <TouchableOpacity style={styles.testCodeChip} activeOpacity={0.7}
            accessibilityRole="button" accessibilityLabel="Use the test code, 1 2 3 4"
            onPress={() => { setCode('1234'); setError(''); verify('1234'); }}>
            <Icon name="lightning-bolt" size={14} color={DS.lime} />
            <AppText variant="caption" tone="secondary">
              Test code <AppText variant="caption" weight="800" tone="accent">1234</AppText> · tap to use
            </AppText>
          </TouchableOpacity>

          <View style={styles.resendSection}>
            {timer > 0 ? (
              <AppText variant="footnote" tone="muted" tabular>
                Didn’t get it? You can resend in <AppText variant="footnote" weight="700" tone="accent" tabular>{formatTime(timer)}</AppText>
              </AppText>
            ) : (
              <Button label="Resend code" variant="ghost" size="sm" icon="refresh" onPress={resend} disabled={!canResend} />
            )}
            <Button label="Wrong number? Change it" variant="ghost" size="sm" onPress={() => navigation.goBack()} />
          </View>
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Button fullWidth label={verified ? 'Verified' : 'Verify & join'} icon={verified ? 'check-circle' : 'arrow-right'}
          iconRight={!verified} loading={loading} disabled={verified} onPress={() => verify()} />
      </View>
    </KeyboardAvoidingView>
  );
};

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  contentContainer: { flexGrow: 1, paddingTop: 100, paddingBottom: space['3xl'] }, // ui-guard: allow (clears the absolute top bar)
  topBar: {
    position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10, flexDirection: 'row', alignItems: 'center',
    paddingTop: Platform.OS === 'ios' ? 54 : 34, paddingHorizontal: space.xl, paddingBottom: space.lg, gap: space.md,
    backgroundColor: DS.bg,
  },
  backButton: {
    width: 44, height: 44, borderRadius: radius.md, backgroundColor: DS.surfaceLow,
    alignItems: 'center', justifyContent: 'center',
  },
  mainContent: {
    marginHorizontal: space.lg, marginTop: space.sm, paddingHorizontal: space.xl, paddingVertical: space.xxl + 4,
    backgroundColor: DS.surfaceLow, borderRadius: radius.xxl, alignItems: 'center',
  },
  pillBadge: {
    flexDirection: 'row', alignItems: 'center', gap: space.xs + 2, backgroundColor: DS.tintAccent,
    borderRadius: radius.full, paddingHorizontal: space.md, paddingVertical: space.xs + 1, marginBottom: space.lg,
  },
  testCodeChip: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs + 2,
    backgroundColor: DS.tintAccent, borderRadius: radius.full, minHeight: 36,
    paddingHorizontal: space.md + 2, marginTop: space.sm, marginBottom: space.lg,
  },
  resendSection: { alignItems: 'center', gap: space.xs },
  footer: {
    paddingHorizontal: space.xl, paddingTop: space.sm + 2, paddingBottom: Platform.OS === 'ios' ? space['3xl'] - 2 : space.xl,
    backgroundColor: DS.bg,
  },
});

export default MobileVerificationScreen;