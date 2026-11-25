// Bookings received — the ground owner's side of ground booking.
//
// Every booking on the grounds you own (owner = whoever listed the ground; see
// backend lib/groundOwner.js): who booked, when, and whether it was paid
// online. Requests that weren't paid online wait for your Confirm / Decline —
// the booker is notified either way. Paid bookings are confirmed already.
import React, { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { View, StyleSheet, FlatList, RefreshControl, Linking, Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import EmptyState from '../components/EmptyState';
import { AppText, Button, StatusPill, Skeleton, Tabs } from '../components/ui';
import { showToast } from '../components/Toast';
import legendsApi from '../services/LegendsApi';
import { fmtDate, fmtPrice, localISODate } from '../utils/format';
import { useTabBarClearance } from '../components/AutoHideTabBar';
import { radius, space } from '../theme/tokens';

const FILTERS = [
  { key: 'todo', label: 'To answer' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'past', label: 'Past' },
];

const slotLabel = (s) => String(s || '').replace(/^\w/, (c) => c.toUpperCase());
const dayKey = (d) => localISODate(new Date(d));

// What the owner needs to know about a booking, in a few words. `pill` is the
// StatusPill kind that colours it (the same kinds My bookings uses); `label` is
// the owner's wording. These were hand-made pills with a raw amber.
function statusOf(b, today) {
  if (b.payment) return { key: 'paid', label: `PAID ${fmtPrice(b.payment.amount / 100)}`, pill: 'confirmed' };
  if (b.status === 'confirmed') return { key: 'confirmed', label: 'CONFIRMED', pill: 'confirmed' };
  if (b.status === 'declined') return { key: 'declined', label: 'DECLINED', pill: 'declined' };
  if (b.status === 'cancelled') return { key: 'cancelled', label: 'CANCELLED', pill: 'cancelled' };
  if (dayKey(b.date) < today) return { key: 'lapsed', label: 'NOT ANSWERED', pill: 'abandoned' };
  if (b.status === 'pending_payment') return { key: 'awaiting', label: 'AWAITING PAYMENT', pill: 'pending_payment' };
  return { key: 'requested', label: 'NEEDS YOUR OK', pill: 'requested' };
}
const needsAnswer = (b) => b.st.key === 'requested' || b.st.key === 'awaiting';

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
  const todoCount = withStatus.filter(needsAnswer).length;

  const rows = useMemo(() => {
    const list = withStatus.filter((b) => {
      if (filter === 'todo') return needsAnswer(b);
      const off = b.st.key === 'declined' || b.st.key === 'cancelled';
      if (filter === 'upcoming') return dayKey(b.date) >= today && !off;
      return dayKey(b.date) < today || off;
    });
    // Soonest first for what's coming; most recent first (server order) for history.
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
    return <EmptyState icon="cloud-off-outline" title="Couldn’t load your bookings" subtitle="Check your connection and try again."
                       action={{ label: 'Try again', onPress: () => { setLoading(true); load().finally(() => setLoading(false)); } }} />;
  }

  if (!data.grounds.length) {
    return <EmptyState icon="stadium" title="You haven’t listed a ground"
                       subtitle="Add your ground from the Grounds map. Once it’s verified and bookable, every booking on it shows up here." />;
  }

  const noneBookable = !data.grounds.some((g) => g.bookingEnabled);
  const tabs = FILTERS.map((f) => (f.key === 'todo' && todoCount ? { ...f, label: `To answer · ${todoCount}` } : f));

  return (
    <View style={s.container}>
      <View style={s.top}>
        <Tabs variant="segmented" items={tabs} value={filter} onChange={setFilter} />
        {noneBookable && (
          <AppText variant="caption" weight="400" tone="secondary" style={{ marginTop: space.sm + 2 }}>
            Bookings aren’t switched on for your ground yet — an admin turns them on once it’s verified.
          </AppText>
        )}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(b) => b.id}
        contentContainerStyle={{ padding: space.lg, paddingBottom: tabClear + space.xxl, gap: space.md, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
        ListEmptyComponent={
          <EmptyState compact icon={filter === 'todo' ? 'calendar-check-outline' : 'calendar-remove-outline'}
            title={filter === 'todo' ? 'Nothing waiting on you' : filter === 'upcoming' ? 'No upcoming bookings' : 'No past bookings'}
            subtitle={filter === 'todo' ? 'New requests show up here, and you get a notification.' : undefined} />
        }
        renderItem={({ item: b }) => {
          const who = b.booker?.name || 'a player';
          const when = `${slotLabel(b.slot)}, ${fmtDate(b.date, { weekday: true })}`;
          const isBusy = busy?.id === b.id;
          return (
            <View style={s.card}>
              <View style={s.row}>
                <View style={s.dateBox}>
                  <AppText variant="title3" weight="900" tabular>{new Date(b.date).getDate()}</AppText>
                  <AppText variant="micro" tone="secondary" upper>{new Date(b.date).toLocaleDateString('en-IN', { month: 'short' })}</AppText>
                </View>
                <View style={{ flex: 1 }}>
                  {/* Above the title, as on My bookings: beside it, the longer
                      labels wrapped into three lines and squeezed the slot. */}
                  <StatusPill status={b.st.pill} label={b.st.label} size="sm" style={s.pill} />
                  <AppText variant="subhead" weight="800" numberOfLines={2}>{slotLabel(b.slot)}</AppText>
                  <AppText variant="caption" weight="400" tone="secondary" numberOfLines={1} style={s.sub}>
                    {data.grounds.length > 1 ? `${b.ground?.name} · ` : ''}{fmtDate(b.date, { weekday: true })}
                  </AppText>
                  <AppText variant="caption" weight="400" tone="secondary" numberOfLines={1} style={s.sub}>Booked by {who}</AppText>
                </View>
              </View>
              {b.payment && (
                <AppText variant="caption" weight="400" tone="secondary" style={s.hint}>
                  You receive {fmtPrice(b.payment.transferAmount / 100)} after Razorpay’s fee
                </AppText>
              )}
              {b.st.key === 'awaiting' && (
                <AppText variant="caption" weight="400" tone="secondary" style={s.hint}>
                  They chose to pay online and haven’t paid yet. Paid in person instead? Confirm it.
                </AppText>
              )}
              {(needsAnswer(b) || b.booker?.phone) && (
                <View style={s.actions}>
                  {!!b.booker?.phone && (
                    <Button label="Call" icon="phone-outline" variant="secondary" size="sm"
                      onPress={() => Linking.openURL(`tel:${String(b.booker.phone).replace(/\s/g, '')}`).catch(() => {})}
                      accessibilityLabel={`Call ${who}`} />
                  )}
                  <View style={{ flex: 1 }} />
                  {needsAnswer(b) && (
                    <>
                      <Button label="Decline" variant="secondary" tone="danger" size="sm"
                        loading={isBusy && busy.status === 'declined'} disabled={isBusy}
                        onPress={() => answer(b, 'declined')} accessibilityLabel={`Decline ${who}, ${when}`} />
                      <Button label="Confirm" icon="check" size="sm"
                        loading={isBusy && busy.status === 'confirmed'} disabled={isBusy}
                        onPress={() => answer(b, 'confirmed')} accessibilityLabel={`Confirm ${who}, ${when}`} />
                    </>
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
  top: { paddingHorizontal: space.lg, paddingTop: space.md, flexGrow: 0, flexShrink: 0 },
  card: { backgroundColor: DS.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: DS.border, padding: space.lg },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  dateBox: { width: 48, height: 52, borderRadius: radius.md, backgroundColor: DS.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  sub: { marginTop: space.xxs },
  pill: { marginBottom: space.xs + 2 },
  hint: { marginTop: space.sm + 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginTop: space.md },
});
