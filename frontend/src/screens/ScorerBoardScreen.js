// Scorer board — the people who keep the book.
//
// Every scorecard, career stat and leaderboard in this app exists because
// someone stood at the boundary entering every ball. This ranks them by matches
// scored, and shows how much detail they put in — fielders named on catches and
// run-outs, shots mapped where they switched shot capture on — as plain
// percentages, not a score with invisible weights. See backend lib/scorerBoard.js.
import React, { useCallback, useLayoutEffect, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import HexAvatar from '../components/HexAvatar';
import EmptyState from '../components/EmptyState';
import { Skeleton } from '../components/ui';
import legendsApi from '../services/LegendsApi';
import { getSelectedSport } from '../utils/selectedSport';
import { useCurrentUser } from '../utils/currentUser';
import { fmtNumber, plural } from '../utils/format';
import { useTabBarClearance } from '../components/AutoHideTabBar';

const initials = (n) => String(n || '?').split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase();

export default function ScorerBoardScreen({ navigation }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const tabClear = useTabBarClearance();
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

  if (loading) return <View style={{ flex: 1, backgroundColor: DS.bg }}><Skeleton.List rows={8} /></View>;

  if (error && !rows.length) {
    return <EmptyState icon="cloud-off-outline" title="Couldn’t load the scorer board" subtitle={error}
      action={{ label: 'Try again', onPress: () => { setLoading(true); load().finally(() => setLoading(false)); } }} />;
  }

  const Stat = ({ icon, label, value }) => (
    <View style={s.stat}>
      <Icon name={icon} size={13} color={DS.textMuted} />
      <Text style={s.statTxt}>{label} <Text style={s.statVal}>{value == null ? '—' : `${value}%`}</Text></Text>
    </View>
  );

  const renderItem = ({ item }) => {
    const mine = !!me?.id && item.userId === me.id;
    return (
      <TouchableOpacity activeOpacity={0.8} disabled={!item.playerId}
        onPress={() => navigation.navigate('PlayerProfile', { playerId: item.playerId })}
        style={[s.row, mine && s.rowMine]}>
        <Text style={[s.rank, item.rank <= 3 && s.rankTop]}>{item.rank}</Text>
        <HexAvatar round size={42} color={DS.surfaceHigh} uri={item.avatarUrl}>
          {!item.avatarUrl && <Text style={s.init}>{initials(item.name)}</Text>}
        </HexAvatar>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={s.name} numberOfLines={1}>{item.name}{mine ? '  ·  You' : ''}</Text>
          <Text style={s.meta}>{plural(item.matches, 'match', 'matches')} · {fmtNumber(item.balls)} balls</Text>
          <View style={s.stats}>
            <Stat icon="hand-back-right-outline" label="Fielders named" value={item.fielderPct} />
            <Stat icon="target" label="Shots mapped" value={item.shotPct} />
          </View>
        </View>
        <View style={s.big}>
          <Text style={s.bigNum}>{item.matches}</Text>
          <Text style={s.bigLbl}>SCORED</Text>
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
      contentContainerStyle={[s.list, { paddingBottom: tabClear + 24 }]}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
      ListHeaderComponent={
        <Text style={s.lead}>The people who keep the book. Ranked by matches scored to a finish.</Text>
      }
      ListEmptyComponent={
        <EmptyState icon="clipboard-text-outline" title="No scored matches yet"
          subtitle="Finish scoring a match and you’ll appear here." />
      }
      ListFooterComponent={rows.length ? (
        <View style={s.note}>
          <Text style={s.noteTxt}>
            <Text style={s.noteB}>Fielders named</Text> — of the catches, stumpings and run-outs, how many say who took them.{'\n'}
            <Text style={s.noteB}>Shots mapped</Text> — of the balls in matches with shot capture on, how many record the shot. A dash means they haven’t used it.{'\n'}
            A match handed over mid-way counts for whoever finished it.
          </Text>
        </View>
      ) : null}
    />
  );
}

const makeStyles = (DS) => StyleSheet.create({
  list: { padding: 16, gap: 10 },
  lead: { color: DS.textMuted, fontSize: 14, marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 16, backgroundColor: DS.surface, borderWidth: 1, borderColor: DS.border },
  rowMine: { borderColor: DS.lime },
  rank: { width: 22, textAlign: 'center', fontSize: 16, fontWeight: '900', color: DS.textMuted },
  rankTop: { color: DS.lime },
  init: { fontSize: 14, fontWeight: '800', color: DS.textPrimary },
  name: { fontSize: 15, fontWeight: '800', color: DS.textPrimary },
  meta: { fontSize: 12, color: DS.textMuted },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  statTxt: { fontSize: 12, color: DS.textMuted },
  statVal: { fontWeight: '800', color: DS.textPrimary },
  big: { alignItems: 'center', minWidth: 52 },
  bigNum: { fontSize: 24, fontWeight: '900', color: DS.lime },
  bigLbl: { fontSize: 10, fontWeight: '800', letterSpacing: 1, color: DS.textMuted },
  note: { marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: DS.surfaceHigh },
  noteTxt: { fontSize: 12, lineHeight: 18, color: DS.textMuted },
  noteB: { fontWeight: '800', color: DS.textPrimary },
});
