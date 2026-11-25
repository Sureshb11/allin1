// My Sports — the sports you follow (UserSport). The active one is highlighted;
// tapping another makes it active (the app reloads into it), and "Add or switch
// sport" opens the Arena picker. Reached from Scout and Find players when your
// profile has no sport for what you're looking for.
import { useState, useCallback, useLayoutEffect } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { View, StyleSheet, TouchableOpacity, ScrollView, StatusBar, Alert, RefreshControl } from 'react-native';
import legendsApi from '../services/LegendsApi';
import { setSelectedSport } from '../utils/selectedSport';
import { sportMeta } from '../sports';
import { roleLabel } from '../utils/squadOrder';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import SportIcon from '../components/SportIcon';
import { AppText, Button, Skeleton } from '../components/ui';
import { radius, space } from '../theme/tokens';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

export default function MySportsScreen({ navigation }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeS);
  const [sports, setSports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // This screen draws its own <ScreenHeader/>.
  useLayoutEffect(() => { navigation.setOptions({ headerShown: false }); }, [navigation]);

  // A failed load used to read as "No sports yet". Rows on screen stay.
  const load = useCallback(async () => {
    setLoading(true);
    const res = await legendsApi.getMe();
    setFailed(!res?.success);
    if (res?.success) setSports(res.data?.sports || []);
    setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  // The picker lives on the root stack, beside MainApp.
  const openPicker = () => (navigation.getParent('RootStack') || navigation).navigate('SportPicker');

  const switchTo = (sportId) => {
    const m = sportMeta(sportId);
    // A real choice: the whole app reloads into the other sport.
    Alert.alert(`Switch to ${m.name}?`, `Local Legends will reload for ${m.name}.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Switch',
        onPress: async () => {
          setSwitching(true);
          const sport = { id: sportId, name: m.name, icon: m.icon };
          setSelectedSport(sport, null);
          try { await legendsApi.selectPrimarySport(sportId); } catch {}
          const root = navigation.getParent('RootStack');
          if (root) root.reset({ index: 0, routes: [{ name: 'MainApp', params: { sport } }] });
        },
      },
    ]);
  };

  const body = () => {
    if (loading && !sports.length) return <Skeleton.List rows={3} card avatar={46} />;
    if (failed && !sports.length) {
      return <EmptyState icon="cloud-off-outline" title="Couldn't load your sports" subtitle="Check your connection and try again."
        action={{ label: 'Try again', icon: 'refresh', onPress: load }} />;
    }
    if (!sports.length) {
      return <EmptyState icon="trophy-outline" title="No sports yet" subtitle="Pick the sport you play to get started."
        action={{ label: 'Choose a sport', onPress: openPicker }} />;
    }
    return (
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.body}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}>
        <AppText variant="footnote" weight="400" tone="muted">Sports you follow · tap one to make it your active sport</AppText>
        {sports.map((us) => {
          const m = sportMeta(us.sport);
          const role = roleLabel(us.role, us.sport);
          const active = !!us.isPrimary;
          return (
            <TouchableOpacity key={us.sport} style={[s.card, active && s.cardActive]} activeOpacity={0.85}
              disabled={active || switching} onPress={() => switchTo(us.sport)}
              accessibilityRole="button" accessibilityState={{ selected: active, disabled: active || switching }}
              accessibilityLabel={`${m.name}${role ? `, ${role}` : ''}${active ? ', active sport' : ''}`}
              accessibilityHint={active ? undefined : `Switches the app to ${m.name}`}>
              <View style={[s.iconWrap, active && { backgroundColor: DS.lime }]}>
                <SportIcon id={us.sport} size={24} color={active ? DS.onLime : DS.lime} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="subhead" weight="800" numberOfLines={1}>{m.name}</AppText>
                {!!role && <AppText variant="caption" weight="400" tone="muted">{role}</AppText>}
              </View>
              {active
                ? <View style={s.badge}><AppText variant="micro" weight="900" color={DS.onLime} upper allowFontScaling={false}>Active</AppText></View>
                : <Icon name="swap-horizontal" size={20} color={DS.textMuted} />}
            </TouchableOpacity>
          );
        })}
        {/* Straight to the picker; it went to Profile first, to find its Sport row. */}
        <Button label="Add or switch sport" icon="plus" variant="secondary" fullWidth onPress={openPicker} />
      </ScrollView>
    );
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle={DS.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />
      <ScreenHeader title="My sports" />
      {body()}
    </View>
  );
}

const makeS = (DS) => StyleSheet.create({
  root: { flex: 1, backgroundColor: DS.bg },
  body: { padding: space.lg, paddingBottom: space['3xl'], gap: space.sm + 2 },
  card: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: DS.surface, borderRadius: radius.lg,
    padding: space.md + 2, borderWidth: 1, borderColor: DS.border,
  },
  cardActive: { borderColor: DS.lime, backgroundColor: DS.tintAccent },
  iconWrap: { width: 46, height: 46, borderRadius: radius.md, backgroundColor: DS.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  badge: { backgroundColor: DS.lime, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: space.xxs },
});
