// Receive payments — where an organiser's entry fees and a ground owner's
// booking fees land.
//
// Razorpay Route: payers pay through Local Legends' Razorpay account and
// Razorpay moves the payee's share straight to the payee's own linked account,
// settled to the UPI ID entered here. The server keeps only Razorpay's account
// id and a masked label (ab••••@okhdfcbank), never the UPI ID itself.
import React, { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { View, StyleSheet, ScrollView } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import EmptyState, { LoadingState } from '../components/EmptyState';
import KeyboardSafe from '../components/KeyboardSafe';
import { showToast } from '../components/Toast';
import { AppText, Button, Card, TextField } from '../components/ui';
import { radius, space } from '../theme/tokens';
import legendsApi from '../services/LegendsApi';
import { splitNote } from '../utils/payments';
import { haptic } from '../utils/haptics';

const VPA = /^[\w.\-]{2,256}@[a-zA-Z][\w]{1,64}$/;

export default function PayoutSetupScreen({ navigation }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [state, setState] = useState(null);          // { configured, account }
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', phone: '', vpa: '' });
  const [errs, setErrs] = useState({});

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: true, headerTitle: 'Receive payments', headerSubtitle: 'Entry fees & ground bookings' });
  }, [navigation]);

  const load = useCallback(async () => {
    setLoading(true);
    const [acc, me] = await Promise.all([legendsApi.getPayoutAccount(), legendsApi.getUserProfile()]);
    if (acc.success) { setState(acc.data); setError(null); } else setError(acc.error);
    const u = me?.success ? me.data || {} : {};
    setForm((f) => ({
      ...f,
      name: f.name || `${u.firstName || ''} ${u.lastName || ''}`.trim(),
      email: f.email || u.email || '',
      phone: f.phone || (u.phone || '').replace(/^\+91/, ''),
    }));
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (v) => { setForm((f) => ({ ...f, [k]: v })); setErrs((e) => ({ ...e, [k]: undefined })); };

  const save = async () => {
    const e = {};
    if (form.name.trim().length < 4) e.name = 'Your full name, as on your bank / UPI account';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) e.email = 'Enter a valid email';
    if (!/^\+?\d{10,15}$/.test(form.phone.replace(/\s/g, ''))) e.phone = 'Enter a 10-digit mobile number';
    if (!VPA.test(form.vpa.trim())) e.vpa = 'A UPI ID looks like name@okhdfcbank';
    setErrs(e);
    if (Object.keys(e).length) { haptic.warn(); return; }
    setBusy(true);
    const res = await legendsApi.setupPayoutAccount({
      name: form.name.trim(), email: form.email.trim(), phone: form.phone.replace(/\s/g, ''), vpa: form.vpa.trim(),
    });
    setBusy(false);
    if (!res.success) { showToast(res.error || 'Couldn’t set up payouts', 'error'); return; }
    setState((st) => ({ ...st, account: res.data }));
    setEditing(false);
    setForm((f) => ({ ...f, vpa: '' }));
    showToast('Payments will now reach your UPI ID.', 'success', 3200, { title: 'Payouts set up' });
  };

  if (loading) return <LoadingState label="Checking your payout account…" />;
  if (error && !state) {
    return <EmptyState icon="cloud-off-outline" title="Couldn’t load your payout account" subtitle="Check your connection and try again."
                       action={{ label: 'Try again', onPress: load }} />;
  }
  if (state && !state.configured) {
    return <EmptyState icon="cash-fast" title="Online payments aren’t switched on yet"
                       subtitle="Collect entry fees and booking fees directly for now — this will open up soon." />;
  }

  const account = state?.account;
  const showForm = !account || editing;

  return (
    <KeyboardSafe>
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        {account && (
          <Card style={s.accountCard}>
            <View style={s.accountIcon}><Icon name="check-decagram" size={22} color={DS.lime} /></View>
            <View style={{ flex: 1, gap: space.xs }}>
              <AppText variant="headline">Payouts go to {account.label}</AppText>
              <AppText variant="footnote" weight="400" tone="secondary">
                Entry fees for your tournaments and fees for your grounds are paid straight to this UPI ID.
              </AppText>
            </View>
          </Card>
        )}

        {showForm ? (
          <Card style={{ gap: space.md }}>
            <View style={{ gap: space.xs }}>
              <View style={s.inline}>
                <Icon name="bank-transfer-in" size={18} color={DS.lime} />
                <AppText variant="headline" accessibilityRole="header">{account ? 'Change UPI ID' : 'Where should payments go?'}</AppText>
              </View>
              <AppText variant="footnote" weight="400" tone="secondary">
                Teams paying your entry fee, and players booking your ground, pay here.
              </AppText>
            </View>
            <TextField label="Full name" required value={form.name} onChangeText={set('name')} error={errs.name}
              autoCapitalize="words" textContentType="name" autoComplete="name"
              helper="As on your bank account — Razorpay checks it against the UPI ID" />
            <TextField label="Mobile (+91)" required value={form.phone} onChangeText={set('phone')} error={errs.phone}
              keyboardType="phone-pad" maxLength={13} textContentType="telephoneNumber" autoComplete="tel" placeholder="98xxxxxxxx" />
            <TextField label="Email" required value={form.email} onChangeText={set('email')} error={errs.email}
              keyboardType="email-address" autoCapitalize="none" textContentType="emailAddress" autoComplete="email" />
            <TextField label="UPI ID" required value={form.vpa} onChangeText={set('vpa')} error={errs.vpa}
              autoCapitalize="none" autoCorrect={false} placeholder="name@okhdfcbank"
              helper="Like name@okhdfcbank or 98xxxxxx@ybl. We keep only a masked label." />
            <Button label={account ? 'Save new UPI ID' : 'Start receiving payments'} icon="check" fullWidth
              onPress={save} loading={busy} />
            {/* A real button: it was bare Text with onPress — no role, and a
                tap target the height of one line. */}
            {account && (
              <Button label={`Keep ${account.label}`} variant="ghost" fullWidth onPress={() => setEditing(false)} />
            )}
          </Card>
        ) : (
          <Button label="Change UPI ID" icon="pencil-outline" variant="secondary" fullWidth onPress={() => setEditing(true)} />
        )}

        <View style={s.notes}>
          <Note icon="shield-check-outline" text="Payments run through Razorpay. Local Legends never holds your money — Razorpay transfers your share to you." s={s} DS={DS} />
          <Note icon="cash-check" text={splitNote(state?.feePercent)} s={s} DS={DS} />
          <Note icon="clock-outline" text="Razorpay settles to your UPI ID on its usual schedule, normally the next working day." s={s} DS={DS} />
        </View>
      </ScrollView>
    </KeyboardSafe>
  );
}

function Note({ icon, text, s, DS }) {
  return (
    <View style={s.note}>
      <Icon name={icon} size={16} color={DS.textSecondary} />
      <AppText variant="footnote" weight="400" tone="secondary" style={{ flex: 1 }}>{text}</AppText>
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  body: { padding: space.lg, paddingBottom: space['5xl'], gap: space.lg },
  accountCard: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  accountIcon: {
    width: 38, height: 38, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.tintAccent,
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  notes: { gap: space.sm + 2, paddingHorizontal: space.xs },
  note: { flexDirection: 'row', gap: space.sm + 2, alignItems: 'flex-start' },
});
