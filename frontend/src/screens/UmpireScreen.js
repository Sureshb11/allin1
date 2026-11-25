// Find an umpire (Explore → Umpires): umpires by level, and a sheet to list
// yourself as one.
import { useState, useEffect, useLayoutEffect } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity, Modal, ScrollView, RefreshControl, Linking } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import KeyboardSafe from '../components/KeyboardSafe';
import ScreenHeader, { HeaderAction } from '../components/ScreenHeader';
import { useFocusOrder } from '../utils/keyboard';
import EmptyState from '../components/EmptyState';
import { AppText, Avatar, Button, Chip, IconButton, Skeleton, StatusPill, TextField } from '../components/ui';
import { showToast } from '../components/Toast';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { radius, space } from '../theme/tokens';
import { plural } from '../utils/format';
import { haptic } from '../utils/haptics';

// Levels are stored lowercase ('local', 'district', 'state'), and the server
// filters on the exact string. The app sent 'District', so EVERY level filter
// came back empty, and registering saved 'Club' — a second spelling. Labels are
// capitalised for display; the value sent and saved is lowercase. 'Local' is in
// the data but wasn't a filter at all.
const LEVELS = ['All', 'Local', 'Club', 'District', 'State', 'National'];
const levelKey = (l) => String(l || '').toLowerCase();
const INITIAL_FORM = { name: '', level: 'club', experience: '', location: '', bio: '', contactInfo: '' };
// A phone number in the contact field can be called; anything else (an email,
// a handle) is shown as text.
const phoneOf = (s) => { const d = String(s || '').replace(/[^\d+]/g, ''); return d.replace(/\D/g, '').length >= 8 ? d : null; };

export default function UmpireScreen({ navigation }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const [umpires, setUmpires] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [activeLevel, setActiveLevel] = useState('All');
  const [showRegister, setShowRegister] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);
  const [nameError, setNameError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // This screen draws its own <ScreenHeader/>; the navigator's would stack a
  // second bar above it.
  useLayoutEffect(() => { navigation.setOptions({ headerShown: false }); }, [navigation]);

  const load = async (level) => {
    const filters = {};
    if (level && level !== 'All') filters.level = levelKey(level);
    const res = await legendsApi.getUmpires(filters);
    setLoadError(!res.success);   // keep rows already on screen
    if (res.success) setUmpires(res.data);
  };

  useEffect(() => {
    setLoading(true);
    load(activeLevel).finally(() => setLoading(false));
  }, [activeLevel]);

  const onRefresh = async () => { setRefreshing(true); await load(activeLevel); setRefreshing(false); };

  // Keyboard Next walks name → experience → city → bio → contact; Done on the
  // last field submits. (Bio is multiline, so Return there adds a line.)
  const field = useFocusOrder(['name', 'experience', 'location', 'bio', 'contactInfo']);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const closeSheet = () => { setShowRegister(false); setForm(INITIAL_FORM); setNameError(''); };

  // It returned silently on an empty name, never checked the result (a failure
  // closed the sheet as if it had worked), and said nothing either way.
  const handleRegister = async () => {
    if (!form.name.trim()) { setNameError('Your name is how organisers find you.'); haptic.warn(); return; }
    setSubmitting(true);
    const res = await legendsApi.registerUmpire({
      ...form,
      name: form.name.trim(),
      experience: form.experience ? parseInt(form.experience, 10) : undefined,
    });
    setSubmitting(false);
    if (!res.success) { showToast(res.error || 'Couldn’t list you as an umpire. Please try again.', 'error'); return; }
    showToast('You’re listed — organisers can find you here.', 'success');
    closeSheet();
    load(activeLevel);
  };

  const renderUmpire = ({ item }) => {
    const phone = phoneOf(item.contactInfo);
    const meta = [
      item.experience ? `${item.experience} yr exp` : null,
      item.location || null,
      item.matchesUmpired ? plural(item.matchesUmpired, 'match', 'matches') : null,
    ].filter(Boolean);
    return (
      <View style={styles.card} accessible={!phone}
        accessibilityLabel={!phone ? `${item.name}, ${item.level || ''} umpire, ${item.available ? 'available' : 'busy'}. ${meta.join(', ')}` : undefined}>
        <Avatar name={item.name} uri={item.avatarUrl} size={48} />
        <View style={{ flex: 1, gap: space.xs }}>
          <View style={styles.nameRow}>
            <AppText variant="subhead" weight="800" numberOfLines={2} style={{ flexShrink: 1 }}>{item.name}</AppText>
            {!!item.level && (
              <View style={styles.levelPill}><AppText variant="micro" tone="accent" upper>{item.level}</AppText></View>
            )}
          </View>
          {!!meta.length && (
            <AppText variant="caption" weight="400" tone="muted" numberOfLines={2}>{meta.join(' · ')}</AppText>
          )}
          {!!item.contactInfo && (phone ? (
            <TouchableOpacity style={styles.contactRow} hitSlop={8}
              onPress={() => Linking.openURL(`tel:${phone}`).catch(() => {})}
              accessibilityRole="button" accessibilityLabel={`Call ${item.name}, ${item.contactInfo}`}>
              <Icon name="phone-outline" size={14} color={DS.lime} />
              <AppText variant="caption" weight="700" tone="accent">{item.contactInfo}</AppText>
            </TouchableOpacity>
          ) : (
            <AppText variant="caption" tone="secondary" selectable>{item.contactInfo}</AppText>
          ))}
        </View>
        <StatusPill status={item.available ? 'confirmed' : 'cancelled'} label={item.available ? 'Available' : 'Busy'} size="sm" />
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="Find an umpire"
        right={<HeaderAction icon="plus" label="Register" accessibilityLabel="Register as an umpire" onPress={() => setShowRegister(true)} />} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs} contentContainerStyle={styles.tabsContent}>
        {LEVELS.map((l) => <Chip key={l} label={l} selected={activeLevel === l} onPress={() => setActiveLevel(l)} />)}
      </ScrollView>

      {loading ? <Skeleton.List card rows={4} avatar={48} /> : (
        <FlatList
          data={umpires}
          keyExtractor={(i) => i.id}
          renderItem={renderUmpire}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
          ListEmptyComponent={loadError
            ? <EmptyState icon="cloud-off-outline" title="Couldn't load umpires" subtitle="Check your connection and try again."
                action={{ label: 'Try again', icon: 'refresh', onPress: onRefresh }} />
            : <EmptyState icon="whistle" title={activeLevel === 'All' ? 'No umpires listed yet' : `No ${activeLevel.toLowerCase()} umpires yet`}
                subtitle="Umpire matches? List yourself so organisers can find you."
                action={{ label: 'Register as an umpire', onPress: () => setShowRegister(true) }} />}
        />
      )}

      <Modal visible={showRegister} animationType="slide" transparent onRequestClose={closeSheet}><KeyboardSafe>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <AppText variant="title3" style={{ flex: 1 }}>Register as an umpire</AppText>
              <IconButton icon="close" label="Close" onPress={closeSheet} />
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.modalBody}>
              <TextField {...field('name')} label="Full name" required autoCapitalize="words" placeholder="Your name"
                value={form.name} onChangeText={(v) => { setNameError(''); set('name')(v); }} error={nameError || undefined} />
              <View style={{ gap: space.xs + 2 }}>
                <AppText variant="footnote" weight="700" tone="secondary">Level</AppText>
                <View style={styles.levelRow} accessibilityRole="radiogroup">
                  {LEVELS.filter((l) => l !== 'All').map((l) => (
                    <Chip key={l} label={l} selected={form.level === levelKey(l)} onPress={() => set('level')(levelKey(l))} />
                  ))}
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: space.md }}>
                <TextField {...field('experience')} label="Experience (years)" placeholder="e.g. 5" keyboardType="number-pad"
                  value={form.experience} onChangeText={set('experience')} style={{ flex: 1 }} />
                <TextField {...field('location')} label="Location" autoCapitalize="words" placeholder="City"
                  value={form.location} onChangeText={set('location')} style={{ flex: 1 }} />
              </View>
              <TextField ref={field('bio').ref} label="Bio" placeholder="Brief introduction" multiline maxLength={300}
                value={form.bio} onChangeText={set('bio')} />
              <TextField {...field('contactInfo', handleRegister, 'done')} label="Contact" autoCapitalize="none" autoCorrect={false}
                placeholder="Phone or email" helper="Shown on your listing so organisers can reach you"
                value={form.contactInfo} onChangeText={set('contactInfo')} />
            </ScrollView>
            <View style={styles.footer}>
              <Button label="Register" fullWidth loading={submitting} onPress={handleRegister} />
            </View>
          </View>
        </View>
      </KeyboardSafe></Modal>
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  // Natural height only — squeezed by the flex:1 list below, the chips clipped.
  tabs: { backgroundColor: DS.surfaceLow, flexGrow: 0, flexShrink: 0 },
  tabsContent: { paddingHorizontal: space.lg, paddingVertical: space.sm + 2, gap: space.sm },
  list: { padding: space.lg, gap: space.sm + 2, flexGrow: 1 },
  card: {
    backgroundColor: DS.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: DS.border,
    padding: space.lg, flexDirection: 'row', alignItems: 'flex-start', gap: space.md,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  levelPill: { paddingHorizontal: space.sm, paddingVertical: space.xxs, borderRadius: radius.full, backgroundColor: DS.tintAccent },
  contactRow: { flexDirection: 'row', alignItems: 'center', gap: space.xs, alignSelf: 'flex-start' },
  modalOverlay: { flex: 1, backgroundColor: DS.overlay, justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: DS.surfaceLow, borderTopLeftRadius: radius.xxl, borderTopRightRadius: radius.xxl, maxHeight: '90%' },
  modalHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.lg, paddingBottom: space.sm },
  modalBody: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md },
  levelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  footer: { padding: space.lg, paddingBottom: space.xxl },
});
