// Find a coach (Explore → Coaching): coaches by speciality, and a sheet to
// request a session with one.
import { useState, useEffect, useLayoutEffect } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity, Modal, ScrollView, RefreshControl } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import KeyboardSafe from '../components/KeyboardSafe';
import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import { AppText, Avatar, Button, Chip, IconButton, Skeleton, TextField } from '../components/ui';
import { DateField } from '../components/FormKit';
import { showToast } from '../components/Toast';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { radius, space } from '../theme/tokens';
import { fmtPrice } from '../utils/format';

// Combine a picked date (or time) with the other half of an existing ISO value.
function mergeDateTime(pickedIso, prevIso, part) {
  const picked = new Date(pickedIso);
  const out = prevIso ? new Date(prevIso) : new Date(picked);
  if (part === 'date') out.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
  else out.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
  if (!prevIso && part === 'date') out.setHours(10, 0, 0, 0);  // sensible default time
  return out.toISOString();
}
// 'All-round' is a speciality coaches have but wasn't a filter, so they could
// only be found under All.
const SPECIALITIES = ['All', 'All-round', 'Batting', 'Bowling', 'Wicketkeeping', 'Fielding', 'Fitness', 'Mental'];
const SPEC_ICONS = {
  Batting: 'cricket', Bowling: 'weather-windy', Wicketkeeping: 'shield-outline',
  Fielding: 'run-fast', Fitness: 'dumbbell', Mental: 'brain', All: 'account-group', 'All-round': 'human-male-board',
};

export default function CoachingScreen({ navigation }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const [coaches, setCoaches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [activeSpec, setActiveSpec] = useState('All');
  const [selectedCoach, setSelectedCoach] = useState(null);
  const [bookDate, setBookDate] = useState('');
  const [bookNotes, setBookNotes] = useState('');
  const [dateError, setDateError] = useState('');
  const [bookingCoach, setBookingCoach] = useState(false);

  // This screen draws its own <ScreenHeader/>; the navigator's would stack a
  // second bar above it.
  useLayoutEffect(() => { navigation.setOptions({ headerShown: false }); }, [navigation]);

  const load = async (spec) => {
    const filters = {};
    if (spec && spec !== 'All') filters.speciality = spec;
    const res = await legendsApi.getCoaches(filters);
    setLoadError(!res.success);   // keep rows already on screen
    if (res.success) setCoaches(res.data);
  };

  useEffect(() => {
    setLoading(true);
    load(activeSpec).finally(() => setLoading(false));
  }, [activeSpec]);

  const onRefresh = async () => { setRefreshing(true); await load(activeSpec); setRefreshing(false); };

  const closeSheet = () => { setSelectedCoach(null); setBookDate(''); setBookNotes(''); setDateError(''); };

  const handleBook = async () => {
    // The error goes under the field, not in a toast.
    if (!bookDate) { setDateError('Pick a date and time for the session.'); return; }
    setBookingCoach(true);
    try {
      const res = await legendsApi.bookCoach(selectedCoach.id, bookDate, 1, bookNotes);
      if (res && res.success === false) { showToast(res.error || 'Couldn’t book the session. Please try again.', 'error'); return; }
      showToast(`Session requested with ${selectedCoach?.name || 'the coach'}.`, 'success');
      closeSheet();
    } catch (e) {
      showToast('Couldn’t book the session. Please try again.', 'error');
    } finally {
      setBookingCoach(false);
    }
  };

  // One touchable per card: it had a Book button nested inside a card that did
  // the same thing, which a screen reader heard as two controls.
  const renderCoach = ({ item }) => {
    const bits = [
      item.speciality ? `${item.speciality} coach` : null,
      item.experience ? `${item.experience} years` : null,
      item.location || null,
      item.pricePerHour ? `${fmtPrice(item.pricePerHour)} an hour` : null,
      item.available ? 'available' : null,
    ].filter(Boolean).join(', ');
    return (
      <TouchableOpacity style={styles.card} onPress={() => setSelectedCoach(item)} activeOpacity={0.85}
        accessibilityRole="button" accessibilityLabel={`${item.name}. ${bits}`} accessibilityHint="Opens booking">
        <View>
          <Avatar name={item.name} uri={item.avatarUrl} size={52} />
          {item.available && <View style={styles.availDot} />}
        </View>
        <View style={{ flex: 1, gap: space.xs }}>
          <AppText variant="subhead" weight="800" numberOfLines={2}>{item.name}</AppText>
          {!!item.speciality && (
            <View style={styles.inline}>
              <Icon name={SPEC_ICONS[item.speciality] || 'human-male-board'} size={13} color={DS.lime} />
              <AppText variant="caption" tone="accent">{item.speciality} coach</AppText>
            </View>
          )}
          <View style={styles.metaRow}>
            {!!item.experience && <Meta icon="trophy-outline" text={`${item.experience} yr exp`} />}
            {!!item.location && <Meta icon="map-marker-outline" text={item.location} />}
            {!!item.pricePerHour && <Meta icon="cash" text={`${fmtPrice(item.pricePerHour)}/hr`} accent />}
          </View>
        </View>
        <View style={styles.bookPill}>
          <AppText variant="footnote" weight="800" color={DS.onLime}>Book</AppText>
        </View>
      </TouchableOpacity>
    );
  };

  const Meta = ({ icon, text, accent }) => (
    <View style={styles.metaChip}>
      <Icon name={icon} size={12} color={accent ? DS.lime : DS.textMuted} />
      <AppText variant="caption" weight="400" tone={accent ? 'accent' : 'muted'}>{text}</AppText>
    </View>
  );

  return (
    <View style={styles.container}>
      <ScreenHeader title="Find a coach" />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
        {SPECIALITIES.map((s) => (
          <Chip key={s} label={s} icon={SPEC_ICONS[s]} selected={activeSpec === s} onPress={() => setActiveSpec(s)} />
        ))}
      </ScrollView>

      {loading ? <Skeleton.List card rows={4} avatar={52} /> : (
        <FlatList
          data={coaches}
          keyExtractor={(i) => i.id}
          renderItem={renderCoach}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
          ListEmptyComponent={loadError
            ? <EmptyState icon="cloud-off-outline" title="Couldn't load coaches" subtitle="Check your connection and try again."
                action={{ label: 'Try again', icon: 'refresh', onPress: onRefresh }} />
            : <EmptyState icon="human-male-board" title={activeSpec === 'All' ? 'No coaches listed yet' : `No ${activeSpec.toLowerCase()} coaches yet`}
                action={activeSpec !== 'All' ? { label: 'Show all', onPress: () => setActiveSpec('All') } : undefined} />}
        />
      )}

      <Modal visible={!!selectedCoach} animationType="slide" transparent onRequestClose={closeSheet}><KeyboardSafe>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <AppText variant="title3" numberOfLines={2} style={{ flex: 1 }}>Book {selectedCoach?.name}</AppText>
              <IconButton icon="close" label="Close" onPress={closeSheet} />
            </View>
            <View style={styles.modalBody}>
              {!!selectedCoach?.bio && <AppText variant="footnote" weight="400" tone="secondary">{selectedCoach.bio}</AppText>}
              {/* Native pickers instead of typing an ISO timestamp by hand. Date and
                  time are separate because Android's picker can't do both at once;
                  each keeps the other's half of bookDate. */}
              <View style={{ flexDirection: 'row', gap: space.sm + 2 }}>
                <DateField label="Session date" required mode="date" error={dateError || undefined}
                  value={bookDate || null} minimumDate={new Date().toISOString()}
                  onChange={(iso) => { setDateError(''); setBookDate(mergeDateTime(iso, bookDate, 'date')); }} />
                <DateField label="Time" required mode="time" value={bookDate || null}
                  onChange={(iso) => { setDateError(''); setBookDate(mergeDateTime(iso, bookDate, 'time')); }} />
              </View>
              <TextField label="Notes" value={bookNotes} onChangeText={setBookNotes} multiline maxLength={500}
                placeholder="What do you want to work on?" />
              {!!selectedCoach?.pricePerHour && (
                <AppText variant="subhead" weight="800" tone="accent">{fmtPrice(selectedCoach.pricePerHour)} an hour</AppText>
              )}
              <Button label="Request session" fullWidth loading={bookingCoach} onPress={handleBook} />
            </View>
          </View>
        </View>
      </KeyboardSafe></Modal>
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  // Natural height only: next to the flex:1 list below, the row was squeezed and
  // the chips' descenders clipped ("Battina", "Bowlina").
  tabs: { backgroundColor: DS.surfaceLow, flexGrow: 0, flexShrink: 0 },
  tabsContent: { paddingHorizontal: space.lg, paddingVertical: space.sm + 2, gap: space.sm },
  list: { padding: space.lg, gap: space.sm + 2, flexGrow: 1 },
  card: {
    backgroundColor: DS.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: DS.border,
    padding: space.lg, flexDirection: 'row', alignItems: 'center', gap: space.md,
  },
  availDot: {
    position: 'absolute', bottom: 2, right: 2, width: 12, height: 12, borderRadius: radius.full,
    backgroundColor: DS.lime, borderWidth: 2, borderColor: DS.surface,
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs + 2 },
  metaChip: {
    flexDirection: 'row', alignItems: 'center', gap: space.xxs + 1, backgroundColor: DS.surfaceHigh,
    paddingHorizontal: space.xs + 2, paddingVertical: space.xxs, borderRadius: radius.xs + 2,
  },
  bookPill: { backgroundColor: DS.lime, paddingHorizontal: space.md + 2, paddingVertical: space.sm, borderRadius: radius.full },
  modalOverlay: { flex: 1, backgroundColor: DS.overlay, justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: DS.surfaceLow, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.lg, paddingBottom: space.sm },
  modalBody: { padding: space.lg, paddingTop: 0, paddingBottom: space.xxl, gap: space.md },
});
