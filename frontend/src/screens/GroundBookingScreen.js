import { useTheme, useThemedStyles } from "../theme/ThemeContext";import React, { useState, useEffect, useLayoutEffect } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity,
  FlatList, Alert, RefreshControl, ScrollView } from
'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';















import { payThroughLink, announceBookingPayment } from '../utils/payments';
import { showToast } from '../components/Toast';
import { HeaderAction } from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import { Chip, Skeleton } from '../components/ui';
import { space, type, radius as radiusScale } from '../theme/tokens';
import { localISODate, fmtDate, fmtPrice, fmtWeekday, plural } from '../utils/format';

// The next seven days, as the strip shows them.
const nextDays = () => Array.from({ length: 7 }, (_, i) => {
  const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + i);
  return { iso: localISODate(d), date: d, label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : `${fmtWeekday(d)} ${d.getDate()}` };
});
const SLOT_ICONS = { Morning: 'weather-sunny', Afternoon: 'white-balance-sunny', Evening: 'weather-sunset' };

function GroundCard({ item, onBook }) {const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.cardHeader}>
        <View style={styles.groundIconWrap}>
          <Icon name="stadium" size={20} color={DS.lime} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.groundName}>{item.name}</Text>
          <View style={styles.locationRow}>
            <Icon name="map-marker-outline" size={12} color={DS.textMuted} />
            <Text style={styles.locationText} numberOfLines={1}>{item.location}</Text>
          </View>
        </View>
        <View style={[styles.availPill, { backgroundColor: item.available ? DS.tintAccentStrong : DS.tintDanger }]}>
          <View style={[styles.availDot, { backgroundColor: item.available ? DS.lime : DS.live }]} />
          <Text style={[styles.availText, { color: item.available ? DS.lime : DS.live }]}>
            {item.available ? 'Available' : 'Booked'}
          </Text>
        </View>
      </View>

      {/* Price — only when the ground has one; "₹0 per session" read as free. */}
      {item.price > 0 && (
      <View style={styles.priceRow}>
        <Text style={styles.priceValue}>{fmtPrice(item.price)}</Text>
        {/* Per hour: the form stores pricePerHour, and the ground's own page
            says "/ hr". This said "per session". */}
        <Text style={styles.priceSub}> per hour</Text>
      </View>
      )}

      {/* Facilities */}
      {item.facilities.length > 0 &&
      <View style={styles.facilitiesWrap}>
          {item.facilities.map((f, i) =>
        <View key={i} style={styles.facilityChip}>
              <Icon name="check-circle-outline" size={10} color={DS.lime} />
              <Text style={styles.facilityText}>{f}</Text>
            </View>
        )}
        </View>
      }

      {/* Slots */}
      {item.available &&
      <View style={styles.slotsBlock}>
          <Text style={styles.slotsLabel}>Book a Slot</Text>
          <View style={styles.slotsRow}>
            {item.availability.map((slot, i) =>
          <TouchableOpacity key={i} style={styles.slotBtn} onPress={() => onBook(item, slot)}
            accessibilityRole="button" accessibilityLabel={`Book ${slot} at ${item.name}`}>
                <Icon name={SLOT_ICONS[slot] || 'clock-outline'} size={14} color={DS.bg} />
                <Text style={styles.slotText}>{slot}</Text>
              </TouchableOpacity>
          )}
          </View>
        </View>
      }
    </View>);

}

export default function GroundBookingScreen({ navigation }) {const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);
  const [grounds, setGrounds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  // Which day to book. It was always today, with no way to pick another; the
  // API and the ground's own booking sheet both take any date.
  const days = React.useMemo(nextDays, []);
  const [day, setDay] = useState(days[0]);
  const today = day.iso;   // local day — the UTC date is yesterday before 05:30 IST

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerBackVisible: true,
      headerTitle: 'Ground Booking',
      headerSubtitle: `${fmtDate(day.date, { weekday: true })} · ${plural(grounds.length, 'ground')}`,
      headerRight: () => <HeaderAction icon="calendar-clock" accessibilityLabel="My bookings" onPress={() => navigation.navigate('MyBookings')} />,
    });
  }, [navigation, day, grounds.length]);

  // One loader for first load and pull-to-refresh.
  const loadGrounds = () =>
    legendsApi.getAvailableGrounds().then((res) => {
      setLoadError(!res.success);   // keep grounds already on screen
      if (res.success) {
        setGrounds((res.data || []).map((g) => ({
          id: g.id,
          name: g.name,
          // location/price are the old columns. Grounds added through today's
          // form carry area/city/address, so fall back to those or the card
          // shows a blank location.
          location: g.location || [g.area, g.city].filter(Boolean).join(', ') || g.address || '',
          price: g.price || 0,
          facilities: Array.isArray(g.facilities) ? g.facilities : [],
          availability: ['Morning', 'Afternoon', 'Evening'],
          available: g.available !== false
        })));
      }
      setLoading(false);
    });

  useEffect(() => { loadGrounds(); }, []);

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    setRefreshing(true);
    try { await loadGrounds(); } finally { setRefreshing(false); }
  };

  const bookGround = (ground, slot) => {
    Alert.alert(
      'Confirm Booking',
      `Book ${ground.name}\n${slot} · ${fmtDate(day.date, { weekday: true })}`,
      [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Book Now', onPress: async () => {
          try {
            const res = await legendsApi.bookGround(ground.id, today, slot.toLowerCase());
            if (res.success && res.payOnline) {
              announceBookingPayment(await payThroughLink(() => legendsApi.payGroundBooking(res.data.id)));
            } else if (res.success) {
              // Not paid online: the owner confirms it themselves.
              showToast('Sent to the ground — tap to see your bookings.', 'success', 3400, { title: 'Booking requested', onPress: () => navigation.navigate('MyBookings') });
            } else showToast(res.error || 'Please try again', 'error');
          } catch {showToast('Could not complete booking', 'error');}
        }
      }]

    );
  };

  if (loading) {
    return <View style={{ flex: 1, backgroundColor: DS.bg }}><Skeleton.List card rows={4} avatar={0} /></View>;
  }

  return (
    <View style={styles.container}>

      <FlatList
        data={grounds}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        renderItem={({ item }) => <GroundCard item={item} onBook={bookGround} />}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          // The day you're booking for. Booking always meant today.
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}
            style={{ flexGrow: 0, marginBottom: space.md }}>
            {days.map((d) => (
              <Chip key={d.iso} label={d.label} selected={d.iso === day.iso} onPress={() => setDay(d)} />
            ))}
          </ScrollView>
        }
        ListEmptyComponent={loadError ? (
          <EmptyState icon="cloud-off-outline" title="Couldn't load grounds" subtitle="Check your connection and try again."
            action={{ label: 'Try again', onPress: () => { setLoading(true); loadGrounds(); } }} />
        ) : (
          <EmptyState icon="stadium" title="No grounds open for booking yet"
            subtitle="Grounds appear here once their owner turns booking on." />
        )} />
      
    </View>);

}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.bg },

  hero: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: DS.surfaceLow, paddingTop: 52, paddingBottom: 16, paddingHorizontal: 16
  },
  heroTitle: { fontSize: type.title3.fontSize, fontWeight: '800', color: DS.textPrimary },
  heroDate: { fontSize: type.caption.fontSize, color: DS.textMuted, marginTop: 1 },
  groundCountPill: {
    backgroundColor: DS.surfaceHighest, borderRadius: radiusScale.md,
    paddingHorizontal: 10, paddingVertical: 4
  },
  groundCountText: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.lime },

  list: { padding: 16, gap: 12 },
  days: { gap: space.sm },

  card: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, padding: 16 },
  cardHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 10 },
  groundIconWrap: {
    width: 40, height: 40, borderRadius: radiusScale.md,
    backgroundColor: DS.surfaceHighest, alignItems: 'center', justifyContent: 'center'
  },
  groundName: { fontSize: type.subhead.fontSize, fontWeight: '800', color: DS.textPrimary },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 3, marginTop: 2 },
  locationText: { fontSize: type.caption.fontSize, color: DS.textMuted, flex: 1 },
  availPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    borderRadius: radiusScale.xl, paddingHorizontal: 8, paddingVertical: 3
  },
  availDot: { width: 5, height: 5, borderRadius: radiusScale.full },
  availText: { fontSize: type.micro.fontSize, fontWeight: '800' },

  priceRow: {
    flexDirection: 'row', alignItems: 'center', gap: 2,
    marginBottom: 10, paddingBottom: 10
  },
  priceValue: { fontSize: type.title3.fontSize, fontWeight: '900', color: DS.lime },
  priceSub: { fontSize: type.caption.fontSize, color: DS.textMuted, alignSelf: 'flex-end', marginBottom: 2 },

  facilitiesWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  facilityChip: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: DS.surfaceHighest, borderRadius: radiusScale.xl,
    paddingHorizontal: 8, paddingVertical: 3
  },
  facilityText: { fontSize: type.micro.fontSize, color: DS.lime, fontWeight: '600' },

  slotsBlock: { paddingTop: 10, backgroundColor: DS.surfaceHigh },
  slotsLabel: { fontSize: type.caption.fontSize, fontWeight: '700', color: DS.textVariant, marginBottom: 8 },
  slotsRow: { flexDirection: 'row', gap: 8 },
  slotBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5,
    backgroundColor: DS.lime, borderRadius: radiusScale.md, paddingVertical: 10
  },
  slotText: { fontSize: type.caption.fontSize, fontWeight: '700', color: DS.bg },

  empty: { alignItems: 'center', paddingTop: 80, gap: 8 },
  emptyTitle: { fontSize: type.headline.fontSize, fontWeight: '700', color: DS.textVariant },
  emptySub: { fontSize: type.footnote.fontSize, color: DS.textMuted }
});