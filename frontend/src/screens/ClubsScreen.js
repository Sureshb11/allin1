// Clubs (Explore → Clubs): the active sport's clubs, searchable by name or city.
// Clubs you belong to are marked. A new club is made from the Create sheet
// ("Club"); this list only finds and opens them. docs/CLUBS.md.
import { useState, useLayoutEffect, useCallback, useRef } from 'react';
import { View, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import legendsApi from '../services/LegendsApi';
import EmptyState from '../components/EmptyState';
import { AppText, Card, Avatar, SearchBar, Skeleton } from '../components/ui';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { radius, space } from '../theme/tokens';
import { plural } from '../utils/format';
import { getSelectedSport } from '../utils/selectedSport';
import { sportMeta } from '../sports';

// "Chennai · 24 members · 3 teams"
export const clubLine = (c) => [
  c.city || null,
  plural(c.memberCount || 0, 'member'),
  c.teamCount ? plural(c.teamCount, 'team') : null,
].filter(Boolean).join(' · ');

export default function ClubsScreen({ navigation }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const sport = getSelectedSport().sport?.id;
  const sportName = sport ? sportMeta(sport).name : null;
  const [clubs, setClubs] = useState([]);
  const [mine, setMine] = useState({});          // clubId → role ('owner' | 'admin' | 'member')
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const queryRef = useRef('');
  const seq = useRef(0);   // a slow, older search must not overwrite a newer one

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerTitle: 'Clubs',
      headerSubtitle: sportName ? `${sportName} clubs near you and beyond` : undefined,
    });
  }, [navigation, sportName]);

  const load = useCallback(async (q = queryRef.current) => {
    const n = ++seq.current;
    const [res, my] = await Promise.all([
      legendsApi.getClubs(sport, q),
      legendsApi.token ? legendsApi.getMyClubs(sport) : Promise.resolve({ success: false, data: [] }),
    ]);
    if (n !== seq.current) return;
    setLoadError(!res.success);   // keep rows already on screen
    if (res.success) setClubs(res.data);
    if (my.success) {
      setMine(Object.fromEntries(my.data.map((c) => [c.id, c.myRole || 'member'])));
    }
  }, [sport]);

  // First load, and again whenever you come back (you may have joined, left or
  // edited one on its page).
  const first = useRef(true);
  useFocusEffect(useCallback(() => {
    if (first.current) {
      first.current = false;
      setLoading(true);
      load().finally(() => setLoading(false));
    } else {
      load();
    }
  }, [load]));

  const onSearch = (q) => {
    queryRef.current = q;
    setLoading(true);
    load(q).finally(() => setLoading(false));
  };

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const open = (club) => navigation.navigate('ClubDetail', { clubId: club.id, name: club.name });

  const renderClub = ({ item }) => {
    const role = mine[item.id];
    return (
      <Card level={1} onPress={() => open(item)}
        accessibilityLabel={`${item.name}. ${clubLine(item)}${role ? '. You’re a member' : ''}`}>
        <View style={styles.row}>
          <Avatar name={item.name} uri={item.logoUrl} size={48} shape="rounded" />
          <View style={{ flex: 1, minWidth: 0, gap: space.xxs }}>
            <AppText variant="subhead" weight="800" numberOfLines={2}>{item.name}</AppText>
            <AppText variant="footnote" tone="muted" numberOfLines={1}>{clubLine(item)}</AppText>
          </View>
          {!!role && (
            <View style={styles.pill}>
              <AppText variant="micro" tone="accent" upper allowFontScaling={false}>{role === 'owner' ? 'Yours' : 'Joined'}</AppText>
            </View>
          )}
        </View>
      </Card>
    );
  };

  const searching = !!queryRef.current.trim();

  return (
    <View style={styles.container}>
      <View style={styles.searchWrap}>
        <SearchBar value={query} onChangeText={setQuery} onSearch={onSearch} debounce={350}
          placeholder="Search clubs by name or city" accessibilityLabel="Search clubs" />
      </View>
      {loading ? <Skeleton.List card rows={5} avatar={48} /> : (
        <FlatList
          data={clubs}
          keyExtractor={(c) => c.id}
          renderItem={renderClub}
          contentContainerStyle={styles.list}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
          ListEmptyComponent={loadError
            ? <EmptyState icon="cloud-off-outline" title="Couldn't load clubs" subtitle="Check your connection and try again."
                action={{ label: 'Try again', icon: 'refresh', onPress: onRefresh }} />
            : searching
              ? <EmptyState icon="magnify" title="No clubs match that" subtitle="Try a shorter name or another city." />
              : <EmptyState icon="shield-home-outline" title="No clubs yet"
                  subtitle={`Run a club? List it so ${sportName ? sportName.toLowerCase() + ' ' : ''}players can find and join it.`}
                  action={{ label: 'Create a club', onPress: () => navigation.navigate('ClubProfile', { sport }) }} />}
        />
      )}
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  searchWrap: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.sm, flexGrow: 0, flexShrink: 0 },
  list: { padding: space.lg, paddingTop: space.xs, gap: space.sm + 2, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  pill: { paddingHorizontal: space.sm, paddingVertical: space.xxs, borderRadius: radius.full, backgroundColor: DS.tintAccent },
});
