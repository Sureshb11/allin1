// My bookings — the player's side of ground booking.
//
// Every ground you've booked and where it stands: waiting on the ground,
// waiting on your payment (Pay now → Razorpay, back here when you return),
// confirmed, paid, declined or cancelled. You can cancel anything not yet paid
// online; a paid booking is cancelled by calling the ground, because the
// refund goes through Razorpay. The owner's side is OwnerBookingsScreen.
import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity, RefreshControl, Linking, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import EmptyState from '../components/EmptyState';
import { showToast } from '../components/Toast';
import legendsApi from '../services/LegendsApi';
import { payThroughLink, announceBookingPayment } from '../utils/payments';
import { fmtDate, fmtPrice, localISODate } from '../utils/format';
import { useTabBarClearance } from '../components/AutoHideTabBar';
import { AppText, Button, StatusPill, Skeleton, Tabs } from '../components/ui';
import { radius, space } from '../theme/tokens';

const FILTERS = [{ key: 'upcoming', label: 'Upcoming' }, { key: 'past', label: 'Past' }];
const slotLabel = (s) => String(s || '').replace(/^\w/, (c) => c.toUpperCase());
const dayKey = (d) => localISODate(new Date(d));

function statusOf(b, today) {
  // `pill` is the StatusPill kind that colours it; `label` is this screen's wording.
  if (b.payment) return { key: 'paid', label: `PAID ${fmtPrice(b.payment.amount / 100)}`, pill: 'confirmed' };
  if (b.status === 'confirmed') return { key: 'confirmed', label: 'CONFIRMED', pill: 'confirmed' };
  if (b.status === 'declined') return { key: 'declined', label: 'DECLINED', pill: 'declined' };
  if (b.status === 'cancelled') return { key: 'cancelled', label: 'CANCELLED', pill: 'cancelled' };
  if (dayKey(b.date) < today) return { key: 'lapsed', label: 'NOT CONFIRMED', pill: 'abandoned' };
  if (b.status === 'pending_payment') return { key: 'unpaid', label: 'PAYMENT DUE', pill: 'pending_payment' };
  return { key: 'requested', label: 'WAITING FOR GROUND', pill: 'requested' };
}

export default function MyBookingsScreen({ navigation }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const tabClear = useTabBarClearance();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('upcoming');
  const [busy, setBusy] = useState(null);         // { id, what } while paying / cancelling
  const today = localISODate();

  const load = useCallback(async () => {
    const res = await legendsApi.getMyBookings();
    if (res.success) { setRows(res.data); setError(null); }
    else setError(res.error || 'Couldn’t load your bookings.');   // keep what's on screen
  }, []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    load().finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [load]));

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: true, headerTitle: 'My bookings' });
  }, [navigation]);

  const list = useMemo(() => {
    const all = rows.map((b) => ({ ...b, st: statusOf(b, today) }));
    const off = (b) => ['declined', 'cancelled'].includes(b.st.key);
    if (filter === 'upcoming') {
      return all.filter((b) => dayKey(b.date) >= today && !off(b)).sort((a, b) => new Date(a.date) - new Date(b.date));
    }
    return all.filter((b) => dayKey(b.date) < today || off(b));
  }, [rows, filter, today]);

  const pay = async (b) => {
    setBusy({ id: b.id, what: 'pay' });
    const r = await payThroughLink(() => legendsApi.payGroundBooking(b.id));
    setBusy(null);
    announceBookingPayment(r);
    load();
  };

  const cancel = (b) => {
    Alert.alert('Cancel this booking?', `${b.ground?.name} — ${slotLabel(b.slot)}, ${fmtDate(b.date, { weekday: true })}`, [
      { text: 'Keep it', style: 'cancel' },
      {
        text: 'Cancel booking', style: 'destructive', onPress: async () => {
          setBusy({ id: b.id, what: 'cancel' });
          const res = await legendsApi.cancelBooking(b.id);
          setBusy(null);
          if (!res.success) { showToast(res.error || 'Couldn’t cancel the booking', 'error'); return; }
          setRows((all) => all.map((x) => (x.id === b.id ? { ...x, status: 'cancelled' } : x)));
          showToast('Cancelled — the ground has been told.', 'success');
        },
      },
    ]);
  };

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  if (loading) return <View style={{ flex: 1, backgroundColor: DS.bg }}><Skeleton.List card rows={4} avatar={48} /></View>;

  if (error && !rows.length) {
    return <EmptyState icon="cloud-off-outline" title="Couldn’t load your bookings" subtitle="Check your connection and try again."
                       action={{ label: 'Try again', onPress: () => { setLoading(true); load().finally(() => setLoading(false)); } }} />;
  }

  if (!rows.length) {
    return <EmptyState icon="calendar-blank-outline" title="No bookings yet"
                       subtitle="Book a ground and it shows up here, with its status and how to pay."
                       action={{ label: 'Find a ground', onPress: () => navigation.navigate('Pavilion', { tab: 'Grounds' }, { pop: true }) }} />;
  }

  return (
    <View style={s.container}>
      <View style={s.top}>
        <Tabs variant="segmented" items={FILTERS} value={filter} onChange={setFilter} />
      </View>
      <FlatList
        data={list}
        keyExtractor={(b) => b.id}
        contentContainerStyle={{ padding: space.lg, paddingBottom: tabClear + space.xxl, gap: space.md, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
        ListEmptyComponent={
          <EmptyState compact icon="calendar-blank-outline"
            title={filter === 'upcoming' ? 'Nothing coming up' : 'No past bookings'}
            action={filter === 'upcoming' ? { label: 'Book a ground', onPress: () => navigation.navigate('Pavilion', { tab: 'Grounds' }, { pop: true }) } : undefined} />
        }
        renderItem={({ item: b }) => {
          const upcoming = dayKey(b.date) >= today;
          const canCancel = upcoming && !b.payment && ['requested', 'unpaid', 'confirmed'].includes(b.st.key);
          const isBusy = busy?.id === b.id;
          return (
            <View style={s.card}>
              <TouchableOpacity style={s.row} activeOpacity={0.8}
                onPress={() => b.ground?.id && navigation.navigate('GroundDetail', { id: b.ground.id })}
                accessibilityRole="button" accessibilityLabel={`Open ${b.ground?.name}`}>
                <View style={s.dateBox}>
                  <AppText variant="title3" weight="900" tabular>{new Date(b.date).getDate()}</AppText>
                  <AppText variant="micro" tone="secondary" upper>{new Date(b.date).toLocaleDateString('en-IN', { month: 'short' })}</AppText>
                </View>
                <View style={{ flex: 1 }}>
                  <StatusPill status={b.st.pill} label={b.st.label} size="sm" style={s.pill} />
                  <AppText variant="subhead" weight="800" numberOfLines={1}>{b.ground?.name || 'Ground'}</AppText>
                  <AppText variant="caption" weight="400" tone="secondary" numberOfLines={2} style={s.sub}>
                    {slotLabel(b.slot)} · {fmtDate(b.date, { weekday: true })}
                  </AppText>
                  {!!(b.ground?.city || b.ground?.address) && (
                    <AppText variant="caption" weight="400" tone="secondary" numberOfLines={1} style={s.sub}>{b.ground.city || b.ground.address}</AppText>
                  )}
                </View>
              </TouchableOpacity>

              {b.st.key === 'requested' && <Hint>The ground will confirm or decline — you’ll get a notification.</Hint>}
              {b.st.key === 'unpaid' && <Hint>Pay now to lock the slot. It’s confirmed the moment the payment goes through.</Hint>}
              {b.st.key === 'declined' && <Hint>The ground couldn’t take this one. Try another slot.</Hint>}
              {b.payment && upcoming && <Hint>Paid online. To cancel, call the ground — they’ll arrange the refund.</Hint>}

              {(b.st.key === 'unpaid' || canCancel || b.ground?.phone) && (
                <View style={s.actions}>
                  {!!b.ground?.phone && (
                    <Button label="Call" icon="phone-outline" variant="secondary" size="sm"
                      onPress={() => Linking.openURL(`tel:${String(b.ground.phone).replace(/\s/g, '')}`).catch(() => {})}
                      accessibilityLabel={`Call ${b.ground.name}`} />
                  )}
                  <View style={{ flex: 1 }} />
                  {canCancel && (
                    <Button label="Cancel" loading={isBusy && busy.what === 'cancel'} variant="secondary" tone="danger" size="sm"
                      onPress={() => cancel(b)} disabled={isBusy} accessibilityLabel={`Cancel booking at ${b.ground?.name}`} />
                  )}
                  {b.st.key === 'unpaid' && (
                    <Button label={`Pay ${fmtPrice(b.amount || 0)}`} icon="credit-card-outline" size="sm"
                      loading={isBusy && busy.what === 'pay'} onPress={() => pay(b)} disabled={isBusy}
                      accessibilityLabel={`Pay ${fmtPrice(b.amount || 0)} for ${b.ground?.name || 'this booking'}`} />
                  )}
                </View>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

// The explanation under a booking — one style, so every state reads the same.
const Hint = ({ children }) => (
  <AppText variant="caption" weight="400" tone="secondary" style={{ marginTop: space.sm + 2 }}>{children}</AppText>
);

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  top: { paddingHorizontal: space.lg, paddingTop: space.md, flexGrow: 0, flexShrink: 0 },
  card: { backgroundColor: DS.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: DS.border, padding: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dateBox: { width: 48, height: 52, borderRadius: radius.md, backgroundColor: DS.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  sub: { marginTop: space.xxs },
  pill: { marginBottom: space.xs + 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
});
