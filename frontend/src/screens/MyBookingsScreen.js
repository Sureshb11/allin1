// My bookings — the player's side of ground booking.
//
// Every ground you've booked and where it stands: waiting on the ground,
// waiting on your payment (Pay now → Razorpay, back here when you return),
// confirmed, paid, declined or cancelled. You can cancel anything not yet paid
// online; a paid booking is cancelled by calling the ground, because the
// refund goes through Razorpay. The owner's side is OwnerBookingsScreen.
import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, Linking, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import EmptyState, { LoadingState } from '../components/EmptyState';
import SegmentedControl from '../components/SegmentedControl';
import { showToast } from '../components/Toast';
import legendsApi from '../services/LegendsApi';
import { payThroughLink, announceBookingPayment } from '../utils/payments';
import { fmtDate, fmtNumber, localISODate } from '../utils/format';
import { useTabBarClearance } from '../components/AutoHideTabBar';

const FILTERS = [{ id: 'upcoming', label: 'Upcoming' }, { id: 'past', label: 'Past' }];
const slotLabel = (s) => String(s || '').replace(/^\w/, (c) => c.toUpperCase());
const dayKey = (d) => localISODate(new Date(d));

function statusOf(b, today) {
  if (b.payment) return { key: 'paid', label: `PAID ₹${fmtNumber(Math.round(b.payment.amount / 100))}`, tone: 'lime' };
  if (b.status === 'confirmed') return { key: 'confirmed', label: 'CONFIRMED', tone: 'lime' };
  if (b.status === 'declined') return { key: 'declined', label: 'DECLINED', tone: 'muted' };
  if (b.status === 'cancelled') return { key: 'cancelled', label: 'CANCELLED', tone: 'muted' };
  if (dayKey(b.date) < today) return { key: 'lapsed', label: 'NOT CONFIRMED', tone: 'muted' };
  if (b.status === 'pending_payment') return { key: 'unpaid', label: 'PAYMENT DUE', tone: 'amber' };
  return { key: 'requested', label: 'WAITING FOR GROUND', tone: 'blue' };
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

  if (loading) return <LoadingState label="Fetching your bookings…" />;

  if (error && !rows.length) {
    return <EmptyState icon="cloud-off-outline" title="Couldn’t load your bookings" subtitle={error}
                       action={{ label: 'Try again', onPress: () => { setLoading(true); load().finally(() => setLoading(false)); } }} />;
  }

  if (!rows.length) {
    return <EmptyState icon="calendar-blank-outline" title="No bookings yet"
                       subtitle="Book a ground and it shows up here, with its status and how to pay."
                       action={{ label: 'Find a ground', onPress: () => navigation.navigate('GroundBooking') }} />;
  }

  return (
    <View style={s.container}>
      <View style={s.top}>
        <SegmentedControl options={FILTERS} value={filter} onChange={setFilter} />
      </View>
      <FlatList
        data={list}
        keyExtractor={(b) => b.id}
        contentContainerStyle={{ padding: 16, paddingBottom: tabClear + 24, gap: 12, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
        ListEmptyComponent={
          <EmptyState compact icon="calendar-blank-outline"
            title={filter === 'upcoming' ? 'Nothing coming up' : 'No past bookings'}
            action={filter === 'upcoming' ? { label: 'Book a ground', onPress: () => navigation.navigate('GroundBooking') } : undefined} />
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
                  <Text style={s.dateDay}>{new Date(b.date).getDate()}</Text>
                  <Text style={s.dateMon}>{new Date(b.date).toLocaleDateString('en-IN', { month: 'short' }).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.title} numberOfLines={1}>{b.ground?.name || 'Ground'}</Text>
                  <Text style={s.sub} numberOfLines={2}>{slotLabel(b.slot)} · {fmtDate(b.date, { weekday: true })}</Text>
                  {!!(b.ground?.city || b.ground?.address) && (
                    <Text style={s.sub} numberOfLines={1}>{b.ground.city || b.ground.address}</Text>
                  )}
                </View>
                <View style={[s.pill, s[`pill_${b.st.tone}`]]}>
                  <Text style={[s.pillText, s[`pillText_${b.st.tone}`]]}>{b.st.label}</Text>
                </View>
              </TouchableOpacity>

              {b.st.key === 'requested' && <Text style={s.hint}>The ground will confirm or decline — you’ll get a notification.</Text>}
              {b.st.key === 'unpaid' && <Text style={s.hint}>Pay now to lock the slot. It’s confirmed the moment the payment goes through.</Text>}
              {b.st.key === 'declined' && <Text style={s.hint}>The ground couldn’t take this one. Try another slot.</Text>}
              {b.payment && upcoming && <Text style={s.hint}>Paid online. To cancel, call the ground — they’ll arrange the refund.</Text>}

              {(b.st.key === 'unpaid' || canCancel || b.ground?.phone) && (
                <View style={s.actions}>
                  {!!b.ground?.phone && (
                    <TouchableOpacity style={s.ghost} onPress={() => Linking.openURL(`tel:${String(b.ground.phone).replace(/\s/g, '')}`).catch(() => {})}
                      accessibilityRole="button" accessibilityLabel={`Call ${b.ground.name}`}>
                      <Icon name="phone-outline" size={16} color={DS.textPrimary} />
                      <Text style={s.ghostText}>Call</Text>
                    </TouchableOpacity>
                  )}
                  <View style={{ flex: 1 }} />
                  {canCancel && (
                    <TouchableOpacity style={s.cancel} onPress={() => cancel(b)} disabled={isBusy}>
                      <Text style={s.cancelText}>{isBusy && busy.what === 'cancel' ? 'Cancelling…' : 'Cancel'}</Text>
                    </TouchableOpacity>
                  )}
                  {b.st.key === 'unpaid' && (
                    <TouchableOpacity style={[s.payBtn, isBusy && { opacity: 0.6 }]} onPress={() => pay(b)} disabled={isBusy}>
                      <Icon name="credit-card-outline" size={16} color={DS.onLime} />
                      <Text style={s.payText}>
                        {isBusy && busy.what === 'pay' ? 'Opening…' : `Pay ₹${fmtNumber(b.amount || 0)}`}
                      </Text>
                    </TouchableOpacity>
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

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  top: { paddingHorizontal: 16, paddingTop: 12, flexGrow: 0, flexShrink: 0 },
  card: { backgroundColor: DS.surface, borderRadius: 16, borderWidth: 1, borderColor: DS.border, padding: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dateBox: { width: 48, height: 52, borderRadius: 12, backgroundColor: DS.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  dateDay: { color: DS.textPrimary, fontSize: 20, fontWeight: '900' },
  dateMon: { color: DS.textSecondary, fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  title: { color: DS.textPrimary, fontSize: 15, fontWeight: '800' },
  sub: { color: DS.textSecondary, fontSize: 12, marginTop: 2 },
  pill: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, maxWidth: 120 },
  pillText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6, textAlign: 'center' },
  pill_lime: { backgroundColor: DS.lime + '22' }, pillText_lime: { color: DS.lime },
  pill_blue: { backgroundColor: '#3B82F622' }, pillText_blue: { color: '#3B82F6' },
  pill_amber: { backgroundColor: '#F59E0B22' }, pillText_amber: { color: '#F59E0B' },
  pill_muted: { backgroundColor: DS.surfaceHigh }, pillText_muted: { color: DS.textMuted },
  hint: { color: DS.textSecondary, fontSize: 12, marginTop: 10, lineHeight: 17 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  ghost: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: DS.border },
  ghostText: { color: DS.textPrimary, fontSize: 13, fontWeight: '700' },
  cancel: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: DS.border },
  cancelText: { color: DS.coral, fontSize: 13, fontWeight: '800' },
  payBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: DS.lime, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  payText: { color: DS.onLime, fontSize: 13, fontWeight: '800' },
});
