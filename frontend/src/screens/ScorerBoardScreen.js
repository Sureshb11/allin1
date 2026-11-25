// Scorer board — the people who keep the book.
//
// Every scorecard, career stat and leaderboard in this app exists because
// someone stood at the boundary entering every ball. This ranks them by matches
// scored, and shows how much detail they put in — fielders named on catches and
// run-outs, shots mapped where they switched shot capture on — as plain
// percentages, not a score with invisible weights. See backend lib/scorerBoard.js.
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { View, StyleSheet, FlatList, TouchableOpacity, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import EmptyState from '../components/EmptyState';
import { AppText, Avatar, Skeleton } from '../components/ui';
import { radius, space } from '../theme/tokens';
import legendsApi from '../services/LegendsApi';
import { getSelectedSport } from '../utils/selectedSport';
import { useCurrentUser } from '../utils/currentUser';
import { fmtNumber, plural } from '../utils/format';
import { useTabBarClearance } from '../components/AutoHideTabBar';

export default function ScorerBoardScreen({ navigation }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const tabClear = useTabBarClearance();
  const MEDAL = [DS.medalGold, DS.medalSilver, DS.medalBronze];
  const me = useCurrentUser();
  const sport = getSelectedSport().sport?.id || 'cricket';
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerTitle: 'Scorer board',
      headerSubtitle: rows.length ? plural(rows.length, 'scorer') : undefined,
    });
  }, [navigation, rows.length]);

  const load = useCallback(async () => {
    const res = await legendsApi.getScorerBoard(sport);
    if (res.success) { setRows(res.data); setError(null); }
    // Keep whatever is already on screen when a refetch fails.
    else setError(res.error || 'Couldn’t load the scorer board.');
  }, [sport]);

  useFocusEffect(useCallback(() => {
    let alive = true;
    load().finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  if (loading) return <View style={{ flex: 1, backgroundColor: DS.bg }}><Skeleton.List rows={8} card avatar={42} /></View>;

  if (error && !rows.length) {
    return <EmptyState icon="cloud-off-outline" title="Couldn’t load the scorer board" subtitle="Check your connection and try again"
      action={{ label: 'Try again', onPress: () => { setLoading(true); load().finally(() => setLoading(false)); } }} />;
  }

  const pct = (v) => (v == null ? '—' : `${v}%`);
  const Stat = ({ icon, label, value }) => (
    <View style={s.stat}>
      <Icon name={icon} size={13} color={DS.textMuted} />
      <AppText variant="caption" weight="400" tone="muted">
        {label} <AppText variant="caption" weight="800">{pct(value)}</AppText>
      </AppText>
    </View>
  );

  const renderItem = ({ item }) => {
    const mine = !!me?.id && item.userId === me.id;
    const top = item.rank <= 3;
    // One screen-reader element per row: it read as six loose fragments.
    const label = `Rank ${item.rank}, ${item.name}${mine ? ', you' : ''}. ${plural(item.matches, 'match', 'matches')} scored, `
      + `${fmtNumber(item.balls)} balls. Fielders named ${item.fielderPct == null ? 'not recorded' : `${item.fielderPct}%`}, `
      + `shots mapped ${item.shotPct == null ? 'not used' : `${item.shotPct}%`}.`;
    return (
      <TouchableOpacity activeOpacity={0.8} disabled={!item.playerId}
        onPress={() => navigation.navigate('PlayerProfile', { playerId: item.playerId })}
        accessibilityRole={item.playerId ? 'button' : undefined} accessibilityLabel={label}
        style={[s.row, mine && s.rowMine]}>
        <View style={[s.rank, top && { backgroundColor: MEDAL[item.rank - 1] }]}>
          <AppText variant="footnote" weight="900" tabular color={top ? DS.onLime : DS.textMuted}>{item.rank}</AppText>
        </View>
        <Avatar name={item.name} uri={item.avatarUrl} size={42} />
        <View style={{ flex: 1, gap: space.xs }}>
          <AppText variant="subhead" weight="800" numberOfLines={2}>{item.name}{mine ? '  ·  You' : ''}</AppText>
          <AppText variant="caption" weight="400" tone="muted" tabular>
            {plural(item.matches, 'match', 'matches')} · {fmtNumber(item.balls)} balls
          </AppText>
          <View style={s.stats}>
            <Stat icon="hand-back-right-outline" label="Fielders named" value={item.fielderPct} />
            <Stat icon="target" label="Shots mapped" value={item.shotPct} />
          </View>
        </View>
        <View style={s.big}>
          <AppText variant="title2" weight="900" tone="accent" tabular>{item.matches}</AppText>
          <AppText variant="micro" tone="muted" upper>Scored</AppText>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <FlatList
      style={{ flex: 1, backgroundColor: DS.bg }}
      data={rows}
      keyExtractor={(r) => r.userId}
      renderItem={renderItem}
      contentContainerStyle={[s.list, { paddingBottom: tabClear + space.xxl }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
      ListHeaderComponent={
        <AppText variant="callout" weight="400" tone="muted" style={{ marginBottom: space.xs + 2 }}>
          The people who keep the book. Ranked by matches scored to a finish.
        </AppText>
      }
      ListEmptyComponent={
        <EmptyState icon="clipboard-text-outline" title="No scored matches yet"
          subtitle="Finish scoring a match and you’ll appear here." />
      }
      ListFooterComponent={rows.length ? (
        <View style={s.note}>
          <AppText variant="caption" weight="400" tone="muted">
            <AppText variant="caption" weight="800">Fielders named</AppText> — of the catches, stumpings and run-outs, how many say who took them.{'\n'}
            <AppText variant="caption" weight="800">Shots mapped</AppText> — of the balls in matches with shot capture on, how many record the shot. A dash means they haven’t used it.{'\n'}
            A match handed over mid-way counts for whoever finished it.
          </AppText>
        </View>
      ) : null}
    />
  );
}

const makeStyles = (DS) => StyleSheet.create({
  list: { padding: space.lg, gap: space.sm + 2, flexGrow: 1 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg,
    backgroundColor: DS.surface, borderWidth: 1, borderColor: DS.border,
  },
  rowMine: { borderColor: DS.lime },
  rank: { width: 28, height: 28, borderRadius: radius.sm, backgroundColor: DS.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm + 2 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  big: { alignItems: 'center', minWidth: 52 },
  note: { marginTop: space.sm + 2, padding: space.md, borderRadius: radius.md, backgroundColor: DS.surfaceHigh },
});
