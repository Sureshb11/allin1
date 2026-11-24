// Bookings received — the ground owner's side of ground booking.
//
// Every booking on the grounds you own (owner = whoever listed the ground; see
// backend lib/groundOwner.js): who booked, when, and whether it was paid
// online. Requests that weren't paid online wait for your Confirm / Decline —
// the booker is notified either way. Paid bookings are confirmed already.
import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, Linking, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import EmptyState from '../components/EmptyState';
import { Skeleton } from '../components/ui';
import SegmentedControl from '../components/SegmentedControl';
import { showToast } from '../components/Toast';
import legendsApi from '../services/LegendsApi';
import { fmtDate, fmtNumber, localISODate } from '../utils/format';
import { useTabBarClearance } from '../components/AutoHideTabBar';

const FILTERS = [
  { id: 'todo', label: 'To answer' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'past', label: 'Past' },
];

const slotLabel = (s) => String(s || '').replace(/^\w/, (c) => c.toUpperCase());
const dayKey = (d) => localISODate(new Date(d));

// What the owner needs to know about a booking, in one word.
function statusOf(b, today) {
  if (b.payment) return { key: 'paid', label: `PAID ₹${fmtNumber(Math.round(b.payment.amount / 100))}`, tone: 'lime' };
  if (b.status === 'confirmed') return { key: 'confirmed', label: 'CONFIRMED', tone: 'lime' };
  if (b.status === 'declined') return { key: 'declined', label: 'DECLINED', tone: 'muted' };
  if (b.status === 'cancelled') return { key: 'cancelled', label: 'CANCELLED', tone: 'muted' };
  if (dayKey(b.date) < today) return { key: 'lapsed', label: 'NOT ANSWERED', tone: 'muted' };
  if (b.status === 'pending_payment') return { key: 'awaiting', label: 'AWAITING PAYMENT', tone: 'amber' };
  return { key: 'requested', label: 'NEEDS YOUR OK', tone: 'coral' };
}

export default function OwnerBookingsScreen({ navigation }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const tabClear = useTabBarClearance();
  const [data, setData] = useState({ grounds: [], bookings: [] });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('todo');
  const [busy, setBusy] = useState(null);       // { id, status } while saving
  const today = localISODate();

  const load = useCallback(async () => {
    const res = await legendsApi.getOwnerBookings();
    if (res.success) { setData(res.data); setError(null); }
    else setError(res.error || 'Couldn’t load your bookings.');   // keep what's on screen
  }, []);

  useFocusEffect(useCallback(() => {
    let alive = true;
    load().finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [load]));

  const withStatus = useMemo(
    () => data.bookings.map((b) => ({ ...b, st: statusOf(b, today) })),
    [data.bookings, today],
  );
  const todoCount = withStatus.filter((b) => ['requested', 'awaiting'].includes(b.st.key)).length;

  const rows = useMemo(() => {
    const list = withStatus.filter((b) => {
      if (filter === 'todo') return ['requested', 'awaiting'].includes(b.st.key);
      const off = b.st.key === 'declined' || b.st.key === 'cancelled';
      if (filter === 'upcoming') return dayKey(b.date) >= today && !off;
      return dayKey(b.date) < today || off;
    });
    // Soonest first for what's coming; most recent first for history.
    return filter === 'past' ? list : [...list].sort((a, b) => new Date(a.date) - new Date(b.date));
  }, [withStatus, filter, today]);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerTitle: 'Bookings received',
      headerSubtitle: data.grounds.length
        ? (data.grounds.length === 1 ? data.grounds[0].name : `${data.grounds.length} grounds`)
        : undefined,
    });
  }, [navigation, data.grounds]);

  const answer = (b, status) => {
    const go = async () => {
      setBusy({ id: b.id, status });
      const res = await legendsApi.setBookingStatus(b.id, status);
      setBusy(null);
      if (!res.success) { showToast(res.error || 'Couldn’t update the booking', 'error'); return; }
      setData((d) => ({ ...d, bookings: d.bookings.map((x) => (x.id === b.id ? { ...x, status } : x)) }));
      showToast(status === 'confirmed' ? `${b.booker?.name || 'They'} will be told it’s confirmed.` : 'Declined — they’ve been told.', 'success');
    };
    if (status === 'declined') {
      Alert.alert('Decline this booking?', `${b.booker?.name || 'The player'} — ${slotLabel(b.slot)}, ${fmtDate(b.date, { weekday: true })}`, [
        { text: 'Keep it', style: 'cancel' },
        { text: 'Decline', style: 'destructive', onPress: go },
      ]);
    } else go();
  };

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  if (loading) return <View style={{ flex: 1, backgroundColor: DS.bg }}><Skeleton.List card rows={4} avatar={48} /></View>;

  if (error && !data.bookings.length && !data.grounds.length) {
    return <EmptyState icon="cloud-off-outline" title="Couldn’t load your bookings" subtitle={error}
                       action={{ label: 'Try again', onPress: () => { setLoading(true); load().finally(() => setLoading(false)); } }} />;
  }

  if (!data.grounds.length) {
    return <EmptyState icon="stadium" title="You haven’t listed a ground"
                       subtitle="Add your ground from the Grounds map. Once it’s verified and bookable, every booking on it shows up here." />;
  }

  const noneBookable = !data.grounds.some((g) => g.bookingEnabled);

  return (
    <View style={s.container}>
      <View style={s.top}>
        <SegmentedControl
          options={FILTERS.map((f) => (f.id === 'todo' && todoCount ? { ...f, label: `To answer · ${todoCount}` } : f))}
          value={filter} onChange={setFilter} />
        {noneBookable && (
          <Text style={s.note}>Bookings aren’t switched on for your ground yet — an admin turns them on once it’s verified.</Text>
        )}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(b) => b.id}
        contentContainerStyle={{ padding: 16, paddingBottom: tabClear + 24, gap: 12, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
        ListEmptyComponent={
          <EmptyState compact icon={filter === 'todo' ? 'calendar-check-outline' : 'calendar-remove-outline'}
            title={filter === 'todo' ? 'Nothing waiting on you' : filter === 'upcoming' ? 'No upcoming bookings' : 'No past bookings'}
            subtitle={filter === 'todo' ? 'New requests show up here, and you get a notification.' : undefined} />
        }
        renderItem={({ item: b }) => (
          <View style={s.card}>
            <View style={s.row}>
              <View style={s.dateBox}>
                <Text style={s.dateDay}>{new Date(b.date).getDate()}</Text>
                <Text style={s.dateMon}>{new Date(b.date).toLocaleDateString('en-IN', { month: 'short' }).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.title} numberOfLines={2}>{slotLabel(b.slot)}</Text>
                <Text style={s.sub} numberOfLines={1}>
                  {data.grounds.length > 1 ? `${b.ground?.name} · ` : ''}{fmtDate(b.date, { weekday: true })}
                </Text>
                <Text style={s.sub} numberOfLines={1}>Booked by {b.booker?.name || 'a player'}</Text>
              </View>
              <View style={[s.pill, s[`pill_${b.st.tone}`]]}>
                <Text style={[s.pillText, s[`pillText_${b.st.tone}`]]}>{b.st.label}</Text>
              </View>
            </View>
            {b.payment && (
              <Text style={s.money}>
                You receive ₹{fmtNumber(Math.round(b.payment.transferAmount / 100))} after Razorpay’s fee
              </Text>
            )}
            {b.st.key === 'awaiting' && (
              <Text style={s.hint}>They chose to pay online and haven’t paid yet. Paid in person instead? Confirm it.</Text>
            )}
            {(b.st.key === 'requested' || b.st.key === 'awaiting' || b.booker?.phone) && (
              <View style={s.actions}>
                {!!b.booker?.phone && (
                  <TouchableOpacity style={s.ghost} onPress={() => Linking.openURL(`tel:${b.booker.phone}`).catch(() => {})}
                    accessibilityRole="button" accessibilityLabel={`Call ${b.booker.name}`}>
                    <Icon name="phone-outline" size={16} color={DS.textPrimary} />
                    <Text style={s.ghostText}>Call</Text>
                  </TouchableOpacity>
                )}
                <View style={{ flex: 1 }} />
                {(b.st.key === 'requested' || b.st.key === 'awaiting') && (
                  <>
                    <TouchableOpacity style={s.decline} onPress={() => answer(b, 'declined')} disabled={busy?.id === b.id}>
                      <Text style={s.declineText}>{busy?.id === b.id && busy.status === 'declined' ? 'Declining…' : 'Decline'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[s.confirm, busy?.id === b.id && { opacity: 0.6 }]} onPress={() => answer(b, 'confirmed')} disabled={busy?.id === b.id}>
                      <Icon name="check" size={16} color={DS.onLime} />
                      <Text style={s.confirmText}>{busy?.id === b.id && busy.status === 'confirmed' ? 'Saving…' : 'Confirm'}</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            )}
          </View>
        )}
      />
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  top: { paddingHorizontal: 16, paddingTop: 12, flexGrow: 0, flexShrink: 0 },
  note: { color: DS.textSecondary, fontSize: 12, marginTop: 10, lineHeight: 17 },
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
  pill_coral: { backgroundColor: DS.coral + '22' }, pillText_coral: { color: DS.coral },
  pill_amber: { backgroundColor: '#F59E0B22' }, pillText_amber: { color: '#F59E0B' },
  pill_muted: { backgroundColor: DS.surfaceHigh }, pillText_muted: { color: DS.textMuted },
  money: { color: DS.textSecondary, fontSize: 12, marginTop: 10 },
  hint: { color: DS.textSecondary, fontSize: 12, marginTop: 10, lineHeight: 17 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  ghost: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: DS.border },
  ghostText: { color: DS.textPrimary, fontSize: 13, fontWeight: '700' },
  decline: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: DS.border },
  declineText: { color: DS.coral, fontSize: 13, fontWeight: '800' },
  confirm: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: DS.lime, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10 },
  confirmText: { color: DS.onLime, fontSize: 13, fontWeight: '800' },
});
