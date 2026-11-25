// Badges — what you've earned, what there is to earn, and who has the most.
//
// It used to show every badge in the database under "My badges" with a tick
// and "Earned: undefined" (the API call fetched ALL badges), an "Available" tab
// with a 0/100 progress bar computed from nothing, and a leaderboard of
// "undefined" names. Now: My badges = GET /badges/mine, Available = every badge
// with what it's worth (no invented progress), Leaderboard = named rows.
import { useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { View, StyleSheet, FlatList, RefreshControl } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import EmptyState from '../components/EmptyState';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { AppText, Avatar, Skeleton, Tabs } from '../components/ui';
import { radius, space } from '../theme/tokens';
import { fmtDate, fmtNumber } from '../utils/format';

const TABS = [
  { key: 'earned', label: 'My badges' },
  { key: 'available', label: 'Available' },
  { key: 'leaderboard', label: 'Leaderboard' },
];

export default function BadgeDetailScreen({ navigation }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const MEDAL = [DS.medalGold, DS.medalSilver, DS.medalBronze];
  const [data, setData] = useState({ earned: [], available: [], leaderboard: [] });
  const [failed, setFailed] = useState({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [tab, setTab] = useState('earned');

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: true, headerBackVisible: true, headerTitle: 'Badges' });
  }, [navigation]);

  // All three at once (they were fetched one after another). Each tab keeps
  // what it had if its own refresh fails.
  const load = useCallback(async () => {
    const [mine, all, board] = await Promise.all([
      legendsApi.getUserBadges(), legendsApi.getAvailableBadges(), legendsApi.getBadgeLeaderboard(),
    ]);
    setFailed({ earned: !mine.success, available: !all.success, leaderboard: !board.success });
    setData((d) => ({
      earned: mine.success ? mine.data : d.earned,
      available: all.success ? all.data : d.available,
      leaderboard: board.success ? board.data : d.leaderboard,
    }));
  }, []);

  useEffect(() => { load().finally(() => setLoading(false)); }, [load]);
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const retry = () => { setLoading(true); load().finally(() => setLoading(false)); };

  const earnedIds = new Set(data.earned.map((b) => b.id));
  const totalPoints = data.earned.reduce((n, b) => n + (b.points || 0), 0);

  const BadgeCard = ({ item, earned }) => (
    <View style={styles.badgeCard} accessible
      accessibilityLabel={`${item.title}, ${item.points || 0} points. ${item.description}${earned
        ? `. Earned ${item.earnedAt ? fmtDate(item.earnedAt) : ''}` : earnedIds.has(item.id) ? '. Earned' : ''}`}>
      <View style={[styles.badgeIcon, (earned || earnedIds.has(item.id)) && { backgroundColor: DS.tintAccent }]}>
        <Icon name="shield-star-outline" size={30} color={earned || earnedIds.has(item.id) ? DS.lime : DS.textMuted} />
      </View>
      <AppText variant="footnote" weight="800" align="center" numberOfLines={2}>{item.title}</AppText>
      <AppText variant="caption" weight="400" tone="secondary" align="center" numberOfLines={3}>{item.description}</AppText>
      <AppText variant="caption" weight="800" tone="accent" align="center" tabular>
        {earned && item.earnedAt ? `${fmtDate(item.earnedAt)} · ` : ''}{fmtNumber(item.points || 0)} pts
      </AppText>
    </View>
  );

  const failedState = (
    <EmptyState icon="cloud-off-outline" title="Couldn't load badges" subtitle="Check your connection and try again."
      action={{ label: 'Try again', icon: 'refresh', onPress: retry }} />
  );

  const listProps = {
    showsVerticalScrollIndicator: false,
    contentContainerStyle: styles.list,
    refreshControl: <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />,
  };

  const body = () => {
    if (loading) return <Skeleton.List rows={5} card avatar={48} />;
    if (failed[tab] && !data[tab].length) return failedState;
    if (tab === 'leaderboard') {
      return (
        <FlatList {...listProps} data={data.leaderboard} keyExtractor={(i) => i.id}
          ListEmptyComponent={<EmptyState icon="podium" title="No one has earned a badge yet"
            subtitle="The first players to earn one top this board." />}
          renderItem={({ item, index }) => (
            <View style={styles.row} accessible
              accessibilityLabel={`Rank ${index + 1}, ${item.name}, ${item.badges} badges, ${item.points} points`}>
              <View style={[styles.rank, index < 3 && { backgroundColor: MEDAL[index] }]}>
                <AppText variant="footnote" weight="900" tabular color={index < 3 ? DS.onLime : DS.textMuted}>{index + 1}</AppText>
              </View>
              <Avatar name={item.name} uri={item.avatarUrl} size={40} />
              <AppText variant="subhead" weight="800" numberOfLines={1} style={{ flex: 1 }}>{item.name}</AppText>
              <View style={{ alignItems: 'flex-end' }}>
                <AppText variant="footnote" weight="800" tone="accent" tabular>{item.badges} badges</AppText>
                <AppText variant="caption" tone="muted" tabular>{fmtNumber(item.points)} pts</AppText>
              </View>
            </View>
          )} />
      );
    }
    const earned = tab === 'earned';
    return (
      <FlatList {...listProps} data={data[tab]} keyExtractor={(i) => i.id} numColumns={2}
        columnWrapperStyle={{ gap: space.md }}
        ListHeaderComponent={earned && data.earned.length ? (
          <AppText variant="footnote" tone="secondary" style={{ marginBottom: space.md }}>
            {data.earned.length} earned · {fmtNumber(totalPoints)} points
          </AppText>
        ) : null}
        ListEmptyComponent={earned
          ? <EmptyState icon="shield-outline" title="No badges yet"
              subtitle="Badges are earned in matches. See what there is to earn under Available."
              action={{ label: 'See available badges', onPress: () => setTab('available') }} />
          : <EmptyState icon="shield-search" title="No badges to earn yet" />}
        renderItem={({ item }) => <BadgeCard item={item} earned={earned} />} />
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabs}>
        <Tabs variant="segmented" items={TABS} value={tab} onChange={setTab} />
      </View>
      <View style={{ flex: 1 }}>{body()}</View>
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  tabs: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.sm, flexGrow: 0, flexShrink: 0 },
  list: { padding: space.lg, paddingBottom: space.xxl, gap: space.md, flexGrow: 1 },
  badgeCard: {
    flex: 1, backgroundColor: DS.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: DS.border,
    padding: space.lg, alignItems: 'center', gap: space.xs + 2,
  },
  badgeIcon: {
    width: 60, height: 60, borderRadius: radius.full, backgroundColor: DS.surfaceHigh,
    alignItems: 'center', justifyContent: 'center', marginBottom: space.xs,
  },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: DS.surface,
    borderRadius: radius.lg, borderWidth: 1, borderColor: DS.border, padding: space.md,
  },
  rank: {
    width: 28, height: 28, borderRadius: radius.sm, backgroundColor: DS.surfaceHigh,
    alignItems: 'center', justifyContent: 'center',
  },
});
