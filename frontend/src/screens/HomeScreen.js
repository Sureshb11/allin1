// The Cricket / My-Sport tab (the `Home` route — MyCricketStack opens on it).
//
// Three sections behind the Pavilion-style pills: Matches (this screen's own
// list, live first, with All / Live / Upcoming / Completed filters), Teams and
// Tournaments (those screens rendered inline). A swipe off either end of a
// section's filter row steps to the next section.
//
// This file used to carry ~350 lines nothing rendered: a match "hub", a live
// match card, a share helper, a guest-scorer modal with a hard-coded fake QR
// code, and a players list + profile fetched on every focus and never read.
// All gone; what's here is what's on screen.
import { useState, useRef, useCallback, useMemo } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View, Text, StyleSheet, TouchableOpacity, RefreshControl, StatusBar, Animated, FlatList, Easing,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { GestureDetector } from 'react-native-gesture-handler';
import Reanimated, { LayoutAnimationConfig } from 'react-native-reanimated';
import { useFilterSwipe } from '../utils/useFilterSwipe';
import legendsApi from '../services/LegendsApi';
import { getSelectedSport } from '../utils/selectedSport';
import { SPORTS, getDashboard } from '../sports/dashboard';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { useHideTabBarOnScroll, useTabBarClearance } from '../components/AutoHideTabBar';
import { MatchCard, FILTERS, FILTER_STATUS_MAP, MatchSkeleton } from './MyMatchesScreen';
import { liveFirst } from '../utils/liveFirst';
import EmptyState from '../components/EmptyState';
import TeamManagementScreen from './TeamManagementScreen';
import TournamentsScreen from './TournamentsScreen';
import AppHeader from '../components/AppHeader';
import { makeControls, controlColors } from '../theme/controls';
import { space } from '../theme/tokens';
import useReducedMotion from '../utils/useReducedMotion';
import { haptic } from '../utils/haptics';

const nameOf = (t) => (typeof t === 'object' ? (t?.name || 'Team') : String(t || 'Team'));

export default function HomeScreen({ navigation }) {
  const { colors: DS, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  // The shared Pavilion control language — tabs, filters, buttons, cards.
  const C = useThemedStyles(makeControls);
  const CONTROL = controlColors(DS);
  const hideTabBar = useHideTabBarOnScroll();
  const tabClear = useTabBarClearance();
  const reduceMotion = useReducedMotion();
  const [matches, setMatches] = useState([]);
  const [matchesError, setMatchesError] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeNavTab, setActiveNavTab] = useState(0);
  const [currentSport, setCurrentSport] = useState(SPORTS[0]);
  const [status, setStatus] = useState('all');

  // Re-read the sport from the singleton every time this screen gains focus,
  // so picking a new sport in SportPickerScreen always updates the UI.
  useFocusEffect(useCallback(() => {
    const { sport: sel } = getSelectedSport();
    if (sel) setCurrentSport(SPORTS.find((s) => s.id === sel.id) || SPORTS[0]);
  }, []));

  const cfg = getDashboard(currentSport.id);

  const load = useCallback(async () => {
    try {
      const sportId = getSelectedSport().sport?.id || 'cricket';
      const lm = await legendsApi.getCircleMatches({ sport: sportId });
      // A failed load used to land on "No matches yet · Start scoring your first
      // match" — wrong advice to someone who has matches and just lost signal.
      // Matches already on screen stay when a refresh fails.
      setMatchesError(!lm?.success);
      if (lm?.success) {
        setMatches((lm.data || []).map((m) => ({
          ...m,
          team1: nameOf(m.team1 ?? 'Team 1'),
          team2: nameOf(m.team2 ?? 'Team 2'),
          score1: String(m.score1 || '—'), score2: String(m.score2 || '—'),
          status: String(m.status || 'scheduled'), matchType: String(m.matchType || 'T20'),
        })));
      }
    } catch { setMatchesError(true); }
    finally { setLoading(false); }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const retry = () => { setLoading(true); load(); };

  // Entry edge for the section being shown: 'first' when you arrived going
  // forward, 'last' when you came back. The panes are conditionally rendered, so
  // each remount reads this once to place its own filter row — which is what
  // makes the two rows read as ONE continuous strip.
  const [entryEdge, setEntryEdge] = useState('first');

  // Slide-fade out, swap, slide-fade in — directional, so Matches → Teams moves
  // left like a filter step does. Under Reduce Motion it just swaps.
  const contentAnim = useRef(new Animated.Value(1)).current;
  const sectionShift = useRef(new Animated.Value(0)).current;
  const swapSection = useCallback((next, edge) => {
    setEntryEdge(edge);
    if (reduceMotion) { setActiveNavTab(next); return; }
    const dir = edge === 'first' ? 1 : -1;            // 'first' = moving forward
    sectionShift.setValue(-dir * 24);                 // leave against the travel
    Animated.timing(contentAnim, {
      toValue: 0, duration: 120, easing: Easing.in(Easing.cubic), useNativeDriver: true,
    }).start(() => {
      sectionShift.setValue(dir * 32);                // arrive from the travel side
      setActiveNavTab(next);
      Animated.timing(contentAnim, {
        toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true,
      }).start();
    });
  }, [contentAnim, sectionShift, reduceMotion]);

  const handleNavTab = (i) => {
    const tab = cfg.navTabs[i];
    if (tab.screen) { navigation.navigate(tab.screen, undefined, { pop: true }); return; }
    if (i === activeNavTab) return;
    haptic.tick();
    swapSection(i, i > activeNavTab ? 'first' : 'last');
  };

  // A swipe off either end of a pane's filter row steps the SECTION instead of
  // dying there. Clamped at both outer edges, same reasoning as the filter row.
  const stepSection = useCallback((dir) => {
    const next = Math.max(0, Math.min(cfg.navTabs.length - 1, activeNavTab + dir));
    if (next === activeNavTab) return;
    // The matches pane owns its filter (it lives in this screen's state, so it
    // survives the swap); the child panes place their own on mount.
    if (next === 0) setStatus(dir > 0 ? FILTERS[0] : FILTERS[FILTERS.length - 1]);
    swapSection(next, dir > 0 ? 'first' : 'last');
  }, [activeNavTab, cfg.navTabs.length, swapSection]);
  // Tell every pane's swipe which section moves exist, so the first and last
  // sections rubber-band at their outer edge instead of gliding out to nothing.
  stepSection.can = { back: activeNavTab > 0, fwd: activeNavTab < cfg.navTabs.length - 1 };

  // Swipe left/right across the list steps the match filter.
  const filterSwipe = useFilterSwipe(FILTERS, status, setStatus, stepSection);

  const startMatch = async (m) => {
    const t1 = typeof m.team1 === 'object' && m.team1 ? m.team1 : { id: m.team1Id, name: m.team1 };
    const t2 = typeof m.team2 === 'object' && m.team2 ? m.team2 : { id: m.team2Id, name: m.team2 };
    let firstInningId;
    const innRes = await legendsApi.getMatchInnings(m.id);
    if (innRes.success && innRes.data?.length) firstInningId = innRes.data[0].id;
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

  // Live first, then today's — the app-wide match order (utils/liveFirst).
  const filteredMatches = useMemo(() => {
    const mapped = FILTER_STATUS_MAP[status];
    return liveFirst(matches).filter((m) => mapped === 'all' || m.status === mapped);
  }, [matches, status]);

  // Per-filter counts, shown as a badge on the active filter.
  const filterCounts = useMemo(() => {
    const counts = {};
    FILTERS.forEach((f) => {
      const mapped = FILTER_STATUS_MAP[f];
      counts[f] = matches.filter((m) => mapped === 'all' || m.status === mapped).length;
    });
    return counts;
  }, [matches]);

  const openMatch = (m) => (currentSport.id === 'cricket'
    ? navigation.navigate('Scorecard', { matchId: m.id })
    : navigation.navigate('MatchStats', { matchId: m.id, sportName: currentSport.name }));

  const emptyList = loading ? <MatchSkeleton DS={DS} />
    : matchesError && !matches.length ? (
      <EmptyState icon="cloud-off-outline" title="Couldn't load matches" subtitle="Check your connection and try again."
        action={{ label: 'Try again', icon: 'refresh', onPress: retry }} />
    ) : status !== 'all' && matches.length ? (
      // Matches exist, just none in this filter — "No matches yet" was wrong here.
      <EmptyState compact icon="filter-off-outline" title={`No ${status.toLowerCase()} matches`}
        action={{ label: 'Show all', onPress: () => setStatus('all') }} />
    ) : (
      <EmptyState icon={currentSport.icon || 'cricket'} title="No matches yet"
        subtitle="Start scoring your first match, or join a team to see theirs here."
        action={{ label: 'Start a match', icon: 'plus', onPress: () => navigation.navigate('StartMatch', { sport: currentSport }) }} />
    );

  return (
    <View style={styles.root}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />

      <View style={styles.topBar}>
        <AppHeader />

        {/* The Pavilion's L1 pills (theme/controls.js) — the same control doing
            the same job, so it looks the same. */}
        <View style={C.navRow} accessibilityRole="tablist">
          {cfg.navTabs.map((tab, i) => {
            const on = activeNavTab === i;
            return (
              <TouchableOpacity
                key={tab.label}
                style={[C.navPillTight, on ? C.navPillActive : C.navPillInactive]}
                onPress={() => handleNavTab(i)}
                activeOpacity={0.85}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={tab.label}
              >
                {/* Every pill carries its icon, not just the active one — an icon
                    that appears on selection steals room from the label. */}
                <Icon name={tab.icon} size={14} color={on ? CONTROL.onGreen : CONTROL.slate} />
                <Text
                  style={[C.navPillTextTight, { color: on ? CONTROL.onGreen : CONTROL.slate }]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.7}
                >{tab.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Section swap slides as well as fades, in the direction you moved —
          the same language as a filter step, one level up. */}
      <Animated.View style={[{ flex: 1 }, {
        opacity: contentAnim,
        transform: [{ translateX: Animated.multiply(Animated.subtract(1, contentAnim), sectionShift) }],
      }]}>
        {/* skipEntering: when a pane MOUNTS (section change) the section slide
            above is the entrance — its own filter entrance would run against it.
            Filter steps inside an already-mounted pane still animate. */}
        {activeNavTab === 0 && (
          <LayoutAnimationConfig skipEntering>
          <GestureDetector gesture={filterSwipe}>
          <Reanimated.View style={[{ flex: 1 }, filterSwipe.contentStyle]}>
          {/* Keyed on the filter so a step (tap or swipe) eases the new list in
              from the side it came from, instead of the rows just swapping. */}
          <Reanimated.View key={status} style={{ flex: 1 }} entering={filterSwipe.entering}>
          <FlatList
            style={styles.feed}
            contentContainerStyle={[styles.feedContent, { paddingBottom: space.lg + tabClear }]}
            data={filteredMatches}
            keyExtractor={(item, i) => item.id || String(i)}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}
            showsVerticalScrollIndicator={false}
            {...hideTabBar}
            ListHeaderComponent={
              <View style={[C.filterBar, { flexDirection: 'row', marginBottom: space.md }]} accessibilityRole="tablist">
                {FILTERS.map((f) => {
                  const active = status === f;
                  const n = filterCounts[f];
                  return (
                    <TouchableOpacity
                      key={f}
                      style={[C.filterChip, active && C.filterChipActive]}
                      onPress={() => { haptic.tick(); setStatus(f); }}
                      activeOpacity={0.8}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${f}${active && n ? `, ${n}` : ''}`}
                    >
                      <Text style={[C.filterText, active && C.filterTextActive]}>{f.toUpperCase()}</Text>
                      {active && n > 0 && (
                        <View style={[C.segCount, C.segCountOn]}>
                          <Text style={[C.segCountText, C.segCountTextOn]} allowFontScaling={false}>{n}</Text>
                        </View>
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            }
            renderItem={({ item }) => (
              <MatchCard
                m={item}
                isScorer={!!item.isScorer}
                onPress={() => openMatch(item)}
                onStart={startMatch}
                onResume={(m) => navigation.navigate('Scoring', { resume: true, matchId: m.id })}
              />
            )}
            ListEmptyComponent={emptyList}
            ItemSeparatorComponent={Separator}
          />
          </Reanimated.View>
          </Reanimated.View>
          </GestureDetector>
          </LayoutAnimationConfig>
        )}
        {activeNavTab === 1 && <LayoutAnimationConfig skipEntering><View style={{ flex: 1 }}><TeamManagementScreen navigation={navigation} inline={true} onFilterOverflow={stepSection} entryEdge={entryEdge} /></View></LayoutAnimationConfig>}
        {activeNavTab === 2 && <LayoutAnimationConfig skipEntering><View style={{ flex: 1 }}><TournamentsScreen navigation={navigation} inline={true} onFilterOverflow={stepSection} entryEdge={entryEdge} /></View></LayoutAnimationConfig>}
      </Animated.View>

      {/* No floating "+" here: the dock's centre button opens Create (CreateSheet). */}
    </View>
  );
}

// Module scope, so FlatList gets the same component every render.
const Separator = () => <View style={{ height: space.md + 2 }} />;

const makeStyles = (DS) => StyleSheet.create({
  root: { flex: 1, backgroundColor: DS.bg },
  topBar: { backgroundColor: DS.surfaceLow },
  feed: { flex: 1 },
  feedContent: { paddingHorizontal: space.lg },
});
