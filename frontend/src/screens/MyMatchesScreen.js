import React, { useEffect, useMemo, useState, useLayoutEffect, useRef, useCallback } from 'react';
import { View, StyleSheet, Pressable, FlatList, RefreshControl } from 'react-native';
import Reanimated from 'react-native-reanimated';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { GestureDetector } from 'react-native-gesture-handler';
import { useFocusEffect } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { radius, space, radius as radiusScale } from '../theme/tokens';
import { makeControls } from '../theme/controls';
import { liveFirst } from '../utils/liveFirst';
import legendsApi from '../services/LegendsApi';
import { getSelectedSport } from '../utils/selectedSport';
import { getSport } from '../sports';
import { useHideTabBarOnScroll, useTabBarClearance } from '../components/AutoHideTabBar';
import { useFilterSwipe, filterEntering } from '../utils/useFilterSwipe';
import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import { useTransferScorer } from '../components/TransferScorerSheet';
import { AppText, Avatar, Button, SearchBar, Skeleton, StatusPill } from '../components/ui';
import { fmtDate } from '../utils/format';

// Split a score into its runs part and an overs part so the overs can render
// smaller: "217/4 (11.0)" + total 20 → { main: '217/4', ov: '(11.0/20)' }.
export const splitScore = (score, overs) => {
  if (!score || score === '-') return { main: score || '-', ov: '' };
  const m = score.match(/^(.*?)\s*\(([\d.]+)\)\s*$/);
  if (!m) return { main: score, ov: '' };
  return { main: m[1].trim(), ov: `(${overs ? `${m[2]}/${overs}` : m[2]})` };
};

/** A list of match cards loading: placeholder cards shaped like the compact card. */
export function MatchSkeleton() {
  return <Skeleton.List card rows={5} avatar={0} />;
}

// One way to read a side's display name off a match. The API returns team1/team2
// sometimes as a Team OBJECT and sometimes as a plain string, and individual
// sports carry player1/player2 instead. Rendering the object straight into a
// <Text> throws "Objects are not valid as a React child" and blanks the screen,
// so every place that shows a side name goes through this.
export const sideName = (m, n) => (
  m?.participantType === 'PLAYER'
    ? (m[`player${n}`]?.name || m[`player${n}`]?.username || 'TBD')
    : (m?.[`team${n}`]?.name || (typeof m?.[`team${n}`] === 'string' ? m[`team${n}`] : 'TBD'))
);

const isLiveMatch = (m) => m?.status === 'live' || m?.status === 'break';

/* ─── MatchCard — the compact two-row card ────────────────────
   The old card was ~280pt: hexagon avatars, scores stacked under the names,
   a breathing border. Three fitted on a screen. This is the scorecard-list
   shape — a meta line, then one row per side with its score right-aligned in
   tabular figures — so five or six fit, and the eye runs down one column of
   scores. Shared by My Matches and the Cricket tab. */
export function MatchCard({ m, onPress, onStart, onResume, isScorer }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  // Once handed over you're no longer the scorer: drop the Resume/Transfer row
  // straight away rather than leaving buttons that would now be refused.
  const [handedOver, setHandedOver] = useState(false);
  const transfer = useTransferScorer(() => setHandedOver(true));

  const live = isLiveMatch(m);
  // An abandoned match is stored as completed with "abandoned" in its result.
  const pill = m.status === 'completed' && /abandon/i.test(m.result || '') ? 'abandoned' : (m.status || 'scheduled');
  const when = m.date || m.createdAt;
  const meta = [when ? fmtDate(when) : null, m.venue, m.matchType || 'T20'].filter(Boolean).join(' · ');
  const sides = [1, 2].map((n) => {
    const raw = m.participantType === 'PLAYER' ? m[`player${n}`] : m[`team${n}`];
    const obj = raw && typeof raw === 'object' ? raw : null;
    const sc = splitScore(m[`score${n}`], m.overs);
    const has = !!sc.main && sc.main !== '-';
    return { n, name: sideName(m, n), logo: obj?.logoUrl || obj?.avatarUrl, main: has ? sc.main : '—', ov: has ? sc.ov : '', has };
  });
  // Both rows keep the overs column when either side has overs, so the scores line up.
  const anyOv = sides.some((s) => s.ov);
  // The result names the winner first ("X won by…", "X won the Super Over…").
  const winner = m.status === 'completed' && m.result
    ? sides.find((s) => m.result.toLowerCase().startsWith(String(s.name).toLowerCase()))?.n
    : null;
  const showActions = isScorer && !handedOver && (m.status === 'scheduled' || m.status === 'live');
  const a11y = [
    `${sides[0].name} ${sides[0].has ? sides[0].main : 'no score'}`,
    `${sides[1].name} ${sides[1].has ? sides[1].main : 'no score'}`,
    pill, meta, m.result,
  ].filter(Boolean).join('. ');

  return (
    <>
      <View style={[styles.card, live && styles.cardLive]}>
        {/* The card opens the match. Resume and Transfer sit beside this, not
            inside it: a touchable is one screen-reader element, so buttons
            nested in it can't be reached with VoiceOver. */}
        <Pressable onPress={() => onPress(m)} accessibilityRole="button" accessibilityLabel={a11y}
          style={({ pressed }) => [styles.cardMain, pressed && { opacity: 0.8 }]}>
          <View style={styles.cardTop}>
            <StatusPill size="sm" status={pill} />
            <AppText variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>{meta}</AppText>
            <Icon name="chevron-right" size={18} color={DS.textMuted} />
          </View>
          {sides.map((s) => (
            <View key={s.n} style={styles.sideRow}>
              <Avatar name={s.name} uri={s.logo} size={24} shape={m.participantType === 'PLAYER' ? 'circle' : 'rounded'} />
              <AppText variant="subhead" numberOfLines={2} style={{ flex: 1 }}
                weight={winner === s.n ? '800' : '600'} tone={winner && winner !== s.n ? 'secondary' : 'primary'}>
                {s.name}
              </AppText>
              <AppText variant="subhead" weight="800" tabular tone={s.has ? 'primary' : 'muted'}>{s.main}</AppText>
              {anyOv && <AppText variant="caption" tone="muted" tabular style={styles.ov}>{s.ov}</AppText>}
            </View>
          ))}
          {!!m.result && (
            <AppText variant="footnote" weight="700" tone="accent" numberOfLines={2} style={styles.result}>{m.result}</AppText>
          )}
        </Pressable>
        {showActions && (
          <View style={styles.actions}>
            <Button size="sm" style={{ flex: 1 }}
              label={m.status === 'live' ? 'Resume scoring' : 'Start match'}
              icon={m.status === 'live' ? 'play' : 'play-circle-outline'}
              variant={m.status === 'live' ? 'primary' : 'secondary'}
              onPress={() => (m.status === 'live' ? onResume(m) : onStart(m))} />
            {m.status === 'live' && (
              <Button size="sm" variant="secondary" label="Transfer" icon="swap-horizontal"
                accessibilityLabel="Transfer scoring to another player"
                disabled={transfer.busy} onPress={() => transfer.open(m.id)} />
            )}
          </View>
        )}
      </View>
      {transfer.sheet}
    </>
  );
}

export const FILTERS = ['all', 'live', 'upcoming', 'completed'];
const FILTER_ICONS = { all: 'view-grid', live: 'circle-slice-8', upcoming: 'calendar-clock', completed: 'check-circle' };
export const FILTER_STATUS_MAP = { all: 'all', live: 'live', upcoming: 'scheduled', completed: 'completed' };

const nameOf = (t) => (typeof t === 'object' ? t?.name : t);
const matchesQuery = (m, q) => !q || [nameOf(m.team1), nameOf(m.team2), m.venue, m.matchType].join(' ').toLowerCase().includes(q);

export default function MyMatchesScreen({ navigation, route }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  // Filters come from the shared control language, so this screen, My Teams
  // and Tournaments switch their lists with the same control (theme/controls.js).
  const C = useThemedStyles(makeControls);
  const hideTabBar = useHideTabBarOnScroll();
  const tabClear = useTabBarClearance();
  const [query, setQuery]       = useState('');
  const [status, setStatus]     = useState('all');
  // Swipe steps All → Live → Upcoming → Completed.
  const swipeDir = useRef(1);
  const handleSetStatus = (s) => {
    swipeDir.current = FILTERS.indexOf(s) > FILTERS.indexOf(status) ? 1 : -1;
    setStatus(s);
  };
  const filterSwipe = useFilterSwipe(FILTERS, status, handleSetStatus);
  const [matches, setMatches]   = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading]   = useState(true);
  const [loadError, setLoadError] = useState(false);

  useLayoutEffect(() => {
    // The in-screen ScreenHeader carries the back button and title.
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const loadMatches = async () => {
    try {
      // "My Matches" = matches involving the user's own teams (owned / played /
      // followed), scoped to the active sport.
      const res = await legendsApi.getCircleMatches({ sport: getSelectedSport().sport?.id });
      // A failed load read as "No matches found" — tell the two apart.
      setLoadError(!res.success);
      if (res.success) setMatches(res.data || []);
    } catch (e) { setLoadError(true); }
    finally { setLoading(false); }
  };

  useFocusEffect(useCallback(() => {
    loadMatches();
  }, []));

  // Kick off a scheduled match → toss & lineup → ball-by-ball scoring.
  const startMatch = async (m) => {
    const t1 = typeof m.team1 === 'object' && m.team1 ? m.team1 : { id: m.team1Id, name: m.team1 };
    const t2 = typeof m.team2 === 'object' && m.team2 ? m.team2 : { id: m.team2Id, name: m.team2 };
    let firstInningId;
    const innRes = await legendsApi.getMatchInnings(m.id);
    if (innRes.success && innRes.data?.length) firstInningId = innRes.data[0].id;
    // Not via HomeTab. This screen and TossLineup are both in the stack this
    // screen is already in — routing through the tab meant coming back landed
    // on the feed instead of the match list you started from.
    navigation.navigate('TossLineup', {
      matchId: m.id,
      team1: t1.name, team2: t2.name,
      team1Id: t1.id, team2Id: t2.id,
      overs: String(m.overs || 20),
      venue: m.venue || '',
      matchType: m.matchType || 'T20',
      firstInningId,
      sport: m.sport || 'cricket',
    });
  };

  // Create Match with "Now" lands here asking to start straight away.
  // Consumed once, so coming back from the toss doesn't reopen it.
  useEffect(() => {
    const m = route?.params?.autoStart;
    if (!m) return;
    navigation.setParams({ autoStart: undefined });
    startMatch(m);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route?.params?.autoStart]);

  const onRefresh = async () => { setRefreshing(true); await loadMatches(); setRefreshing(false); };

  const q = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    const want = FILTER_STATUS_MAP[status];
    // Live first, then today's — the app-wide match order (utils/liveFirst).
    return liveFirst(matches)
      .filter((m) => want === 'all' || (m.status || '') === want)
      .filter((m) => matchesQuery(m, q));
  }, [matches, status, q]);

  // On "All", live matches get a section of their own at the top: the thing
  // you opened this list for, with its own heading rather than a black ticker
  // above the search that showed the same matches a second time.
  const rows = useMemo(() => {
    if (status !== 'all') return filtered;
    const liveRows = filtered.filter(isLiveMatch);
    if (!liveRows.length) return filtered;
    const rest = filtered.filter((m) => !isLiveMatch(m));
    return [
      { kind: 'head', id: 'h-live', label: 'Live now', count: liveRows.length, live: true },
      ...liveRows,
      ...(rest.length ? [{ kind: 'head', id: 'h-rest', label: 'All matches', count: rest.length }] : []),
      ...rest,
    ];
  }, [filtered, status]);

  // What each chip would show if you tapped it — counted after the search.
  const counts = useMemo(() => {
    const searched = matches.filter((m) => matchesQuery(m, q));
    return FILTERS.reduce((acc, f) => {
      const want = FILTER_STATUS_MAP[f];
      acc[f] = want === 'all' ? searched.length : searched.filter((m) => (m.status || '') === want).length;
      return acc;
    }, {});
  }, [matches, q]);

  const individual = getSport(getSelectedSport().sport?.id)?.individual;

  const renderItem = ({ item }) => (item.kind === 'head' ? (
    <View style={styles.sectionHead} accessibilityRole="header">
      {item.live && <View style={styles.liveDot} />}
      <AppText variant="micro" weight="800" upper tone={item.live ? 'live' : 'muted'}>{item.label}</AppText>
      <AppText variant="micro" tone="muted" tabular>{item.count}</AppText>
    </View>
  ) : (
    <MatchCard
      m={item}
      isScorer={!!item.isScorer}
      onPress={() => navigation.navigate('Scorecard', { matchId: item.id })}
      onStart={startMatch}
      onResume={(m) => navigation.navigate('Scoring', { resume: true, matchId: m.id })}
    />
  ));

  return (
    <View style={styles.container}>
      <ScreenHeader title="My Matches" subtitle="Matches your teams play" />

      <SearchBar value={query} onChangeText={setQuery} style={styles.search}
        placeholder={`Search ${individual ? 'players' : 'teams'}, venue, type`} />

      <View style={[C.filterBar, { flexDirection: 'row' }]}>
        {FILTERS.map((f) => {
          const on = status === f;
          return (
            <Pressable key={f} style={[C.filterChip, on && C.filterChipActive]} onPress={() => handleSetStatus(f)}
              accessibilityRole="tab" accessibilityState={{ selected: on }}
              accessibilityLabel={`${f[0].toUpperCase() + f.slice(1)}, ${counts[f]} matches`}>
              <Icon name={FILTER_ICONS[f]} size={13} color={on ? DS.lime : DS.textMuted} />
              <AppText style={[C.filterText, on && C.filterTextActive]}>{f[0].toUpperCase() + f.slice(1)}</AppText>
              <View style={[C.filterCount, on && C.filterCountOn]}>
                <AppText style={[C.filterCountText, on && C.filterCountTextOn]} tabular>{counts[f]}</AppText>
              </View>
            </Pressable>
          );
        })}
      </View>

      {/* Swipe left/right anywhere on the list steps the filter row, the same
          as Home, My Teams and Tournaments. */}
      <GestureDetector gesture={filterSwipe}>
        <Reanimated.View style={[{ flex: 1 }, filterSwipe.contentStyle]}>
          <Reanimated.View key={status} style={{ flex: 1 }} entering={filterEntering(swipeDir.current)}>
            <FlatList
              {...hideTabBar}
              data={loading ? [] : rows}
              keyExtractor={(item, i) => item.id || String(i)}
              contentContainerStyle={[styles.list, { paddingBottom: tabClear + space.lg }]}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
              renderItem={renderItem}
              ListEmptyComponent={
                loading ? <MatchSkeleton />
                  : loadError && matches.length === 0 ? (
                    <EmptyState icon="cloud-off-outline" title="Couldn't load matches" subtitle="Check your connection and try again."
                      action={{ label: 'Try again', icon: 'refresh', onPress: () => { setLoading(true); loadMatches(); } }} />
                  ) : (
                    <EmptyState icon="cricket" title={q ? 'No matches found' : 'No matches yet'}
                      subtitle={q ? 'Try a different search' : 'Matches your teams play will show up here'}
                      action={q ? undefined : { label: 'Start a match', onPress: () => navigation.navigate('StartMatch') }} />
                  )
              }
            />
          </Reanimated.View>
        </Reanimated.View>
      </GestureDetector>
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  search: { marginHorizontal: space.lg, marginTop: space.sm },
  list: { padding: space.md, paddingTop: space.xs, gap: space.sm },

  sectionHead: {
    flexDirection: 'row', alignItems: 'center', gap: space.xs + 2,
    paddingHorizontal: space.xs, paddingTop: space.sm,
  },
  liveDot: { width: 6, height: 6, borderRadius: radiusScale.full, backgroundColor: DS.live },

  /* Card */
  card: {
    backgroundColor: DS.surface, borderRadius: radius.lg,
    borderWidth: 1, borderColor: DS.border, overflow: 'hidden',
  },
  cardLive: { borderColor: DS.live, borderWidth: 1.5 },
  cardMain: { paddingHorizontal: space.md, paddingVertical: space.sm + 2, gap: space.xs },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.xxs },
  sideRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 26 },
  ov: { minWidth: 52, textAlign: 'right' },
  result: { marginTop: space.xxs },
  actions: {
    flexDirection: 'row', gap: space.sm, paddingHorizontal: space.md, paddingBottom: space.md,
  },
});
