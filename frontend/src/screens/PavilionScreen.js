import React, { useLayoutEffect, useState, useRef, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, useWindowDimensions, ScrollView, Animated as RNAnimated } from 'react-native';
import { space, type, radius as radiusScale, fixed } from '../theme/tokens';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { useSharedValue, useAnimatedStyle, withTiming } from 'react-native-reanimated';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { makeControls, controlColors } from '../theme/controls';

import MyPerformanceScreen from './MyPerformanceScreen';
import StatisticsScreen from './StatisticsScreen';
import LookingForScreen from './LookingForScreen';
import GroundsScreen, { groundTypesFor } from './GroundsScreen';
import { useCurrentUser } from '../utils/currentUser';
import { useTabBarClearance, useDockTranslate } from '../components/AutoHideTabBar';
import { haptic } from '../utils/haptics';
import { pav } from '../theme/pavilion';
import AppHeader from '../components/AppHeader';
import { getSelectedSport } from '../utils/selectedSport';
const PAVILION_TAB_KEY = '@ll_pavilion_tab';

// `filterProp` is how a pane receives the filter for its page. Every filter row
// in the Pavilion is a row of PAGES in the one horizontal pager, so a drag
// tracks the finger and carries straight on into the next tab — instead of the
// old discrete "swipe, then the list swaps" step. A pane hides its own filter
// row (and stands its own gesture down) when it is driven from here.
const L1_TABS = [
  { label: 'My Stats', icon: 'chart-line', component: MyPerformanceScreen, id: 'mystats', filterProp: 'ballTypeOverride' },
  // Players/Teams is the L2 view-mode toggle, which theme/controls.js draws as
  // a `segment` — chips, not an underline. Rankings is the one pane with an L3
  // row of its own (the boards), and two stacked underlines read as two tab
  // rows rather than a control and its subdivision.
  { label: 'Rankings', icon: 'podium', component: StatisticsScreen, id: 'rankings', filterProp: 'mode', l2Style: 'segment' },
  { label: 'Scout',    icon: 'telescope', component: LookingForScreen, id: 'scout', filterProp: 'role' },
  { label: 'Grounds',  icon: 'earth', component: GroundsScreen, id: 'grounds', filterProp: 'typeOverride' },
];

// Scout's board categories, in the order its own row drew them.
const SCOUT_FILTERS = [
  ['all', 'All'], ['player', 'Player'], ['team', 'Team'], ['opponent', 'Opponent'],
  ['ground', 'Ground'], ['teamtourn', 'Team for tournament'], ['tournament', 'Tournament'],
  ['umpire', 'Umpire'], ['scorer', 'Scorer'], ['coach', 'Coach'], ['commentator', 'Commentator'],
];

const RANKING_FILTERS = [['Players', 'Players'], ['Teams', 'Teams']];

const titleCase = (t) => t.replace('_', ' ').replace(/\b\w/g, (l) => l.toUpperCase());

// `label` is no longer drawn — the button is a circular icon now — but it is
// still the button's ACCESSIBLE NAME. An icon-only control with no label is
// announced as just "button", so this is load-bearing, not leftover.
const FAB_FOR = (P) => ({
  'My Stats': { icon: 'share-variant', label: 'Share Card', accent: P.accent },
  'Rankings': null,
  'Scout': { icon: 'plus', label: 'Post Listing', accent: P.accent },
  'Grounds': { icon: 'plus', label: 'Add Ground', accent: P.accent }
});

export default function PavilionScreen({ navigation, route }) {
  const { width: SCREEN_W } = useWindowDimensions();
  const { colors: DS, isDark } = useTheme();
  const styles = useThemedStyles(makeStyles);
  const C = useThemedStyles(makeControls);
  const CONTROL = controlColors(DS);
  const P = pav(DS);
  const meUser = useCurrentUser();
  const tabClear = useTabBarClearance();
  const insets = useSafeAreaInsets();
  
  const sportId = getSelectedSport().sport?.id || 'cricket';

  const PAGES = React.useMemo(() => {
    const pages = [];
    const add = (tab, pairs) => pairs.forEach(([v, label]) =>
      pages.push({ ...tab, l2: v, l2Label: label, key: `${tab.id}-${v}` }));
    L1_TABS.forEach(tab => {
      if (tab.id === 'mystats' && sportId === 'cricket') {
        pages.push({ ...tab, l2: 'overall', l2Label: 'Overall', key: 'mystats-overall' });
        pages.push({ ...tab, l2: 'leather', l2Label: 'Leather', key: 'mystats-leather' });
        pages.push({ ...tab, l2: 'tennis', l2Label: 'Tennis', key: 'mystats-tennis' });
        pages.push({ ...tab, l2: 'indoor', l2Label: 'Box Cricket', key: 'mystats-indoor' });
      } else if (tab.id === 'rankings') {
        add(tab, RANKING_FILTERS);
      } else if (tab.id === 'scout') {
        add(tab, SCOUT_FILTERS);
      } else if (tab.id === 'grounds') {
        add(tab, groundTypesFor(sportId).map((t) => [t, t === 'All' ? 'Distance' : titleCase(t)]));
      } else {
        pages.push({ ...tab, l2: null, l2Label: null, key: tab.id });
      }
    });
    return pages;
  }, [sportId]);

  const [activeIdx, setActiveIdx] = useState(0);
  const activePage = PAGES[activeIdx] || PAGES[0];
  const activeL1 = activePage.label;

  const fabActions = useRef({}).current;
  const fabRegisterers = useRef({});
  const registerFab = (id) => {
    if (!fabRegisterers.current[id]) {
      fabRegisterers.current[id] = (fn) => {
        fabActions[id] = fn;
        setFabOff((o) => (!!o[id] === !fn ? o : { ...o, [id]: !fn }));
      };
    }
    return fabRegisterers.current[id];
  };
  const FABS = FAB_FOR(P);
  const [fabOff, setFabOff] = useState({});
  const fab = fabOff[activePage.id] ? null : FABS[activeL1];

  const dockY = useDockTranslate();

  const fabPop = useSharedValue(1);
  useEffect(() => {
    fabPop.value = 0;
    fabPop.value = withTiming(1, { duration: 280 });
  }, [activeL1, fabPop]);
  
  const fabContentStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + fabPop.value * 0.65,
    transform: [{ translateY: (1 - fabPop.value) * 7 }, { scale: 0.9 + fabPop.value * 0.1 }],
  }));

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false, headerTitle: 'Pavilion' });
  }, [navigation]);

  const scrollViewRef = useRef(null);

  const handleIndexChange = useCallback((idx) => {
    if (idx !== activeIdx && idx >= 0 && idx < PAGES.length) {
      haptic.tick();
      setActiveIdx(idx);
      AsyncStorage.setItem(PAVILION_TAB_KEY, String(idx)).catch(() => {});
    }
  }, [activeIdx, PAGES.length]);

  // The header pills used to wait for the page to SETTLE (momentum end), so
  // they lagged the content by the whole snap. iOS reports where a drag will
  // land the moment the finger lifts (targetContentOffset) — switch the pills
  // then, so header and page move together. Momentum end still confirms it
  // (and is the only signal on Android); handleIndexChange ignores repeats.
  const handleScrollEndDrag = (e) => {
    const t = e.nativeEvent.targetContentOffset;
    if (!t || typeof t.x !== "number") return;
    const idx = Math.round(t.x / SCREEN_W);
    if (idx >= 0 && idx < PAGES.length) handleIndexChange(idx);
  };

  const handleMomentumScrollEnd = (e) => {
    const x = e.nativeEvent.contentOffset.x;
    const idx = Math.round(x / SCREEN_W);
    if (idx >= 0 && idx < PAGES.length) {
      handleIndexChange(idx);
    }
  };

  // Every page — tab AND filter — lives in the one native pager, so one drag
  // tracks the finger across the whole Pavilion and snaps with real momentum.
  const goToIndex = useCallback((idx) => {
    if (idx < 0 || idx >= PAGES.length || idx === activeIdx) return;
    handleIndexChange(idx);
    scrollViewRef.current?.scrollTo({ x: idx * SCREEN_W, animated: true });
  }, [activeIdx, PAGES.length, handleIndexChange, SCREEN_W]);


  const goToL1 = (label) => {
    const idx = PAGES.findIndex(t => t.label === label);
    if (idx >= 0) {
      handleIndexChange(idx);
      scrollViewRef.current?.scrollTo({ x: idx * SCREEN_W, animated: true });
    }
  };

  const goToL2 = (l2) => {
    const idx = PAGES.findIndex(t => t.label === activeL1 && t.l2 === l2);
    if (idx >= 0) {
      handleIndexChange(idx);
      scrollViewRef.current?.scrollTo({ x: idx * SCREEN_W, animated: true });
    }
  };

  // A link can name the tab to open: navigate('Pavilion', { tab: 'Grounds' }).
  // Profile's My Stats link and the old Explore tiles' links rely on this.
  // It wins over the remembered tab.
  const wantTab = route?.params?.tab;
  const wantIdx = wantTab ? PAGES.findIndex((t) => t.label === wantTab) : -1;
  useEffect(() => {
    if (wantIdx < 0) return;
    setActiveIdx(wantIdx);
    AsyncStorage.setItem(PAVILION_TAB_KEY, String(wantIdx)).catch(() => {});
    const t = setTimeout(() => {
      scrollViewRef.current?.scrollTo({ x: wantIdx * SCREEN_W, animated: false });
    }, 100);
    return () => clearTimeout(t);
  }, [wantIdx, SCREEN_W]);

  useEffect(() => {
    if (wantIdx >= 0) return;
    AsyncStorage.getItem(PAVILION_TAB_KEY).then((v) => {
      const n = Number(v);
      if (Number.isInteger(n) && n >= 0 && n < PAGES.length) {
        // Restore BOTH halves of the position. This used to move the pager only,
        // leaving activeIdx at 0: the header then said "My Stats / Overall" while
        // the pager sat on page n, and page n's slot was outside the lazy-render
        // window (|idx - activeIdx| <= 1) so it rendered null. That is the blank
        // Pavilion on first open — and why it fixed itself the moment you changed
        // tab, since that syncs state and scroll again.
        setActiveIdx(n);
        setTimeout(() => {
          scrollViewRef.current?.scrollTo({ x: n * SCREEN_W, animated: false });
        }, 100);
      }
    }).catch(() => {});
    // Only on first open: a later tab param is handled above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [SCREEN_W, PAGES.length]);



  const l2ScrollRef = useRef(null);
  const l2TabX = useRef({});

  useEffect(() => {
    if (activePage.l2 && l2ScrollRef.current && l2TabX.current[activePage.l2] != null) {
      const target = Math.max(0, l2TabX.current[activePage.l2] - 48);
      l2ScrollRef.current.scrollTo({ x: target, animated: true });
    }
  }, [activePage.l2]);

  return (
    <View style={styles.container}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor="transparent" translucent />
      
      <View style={{ flex: 1 }}>
        <ScrollView
          ref={scrollViewRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onScrollEndDrag={handleScrollEndDrag}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          decelerationRate="fast"
          scrollEventThrottle={16}
        >
          {PAGES.map((page, idx) => {
            const Comp = page.component;
            // Lazy load: only render the active tab and its immediate neighbors
            const isVisible = Math.abs(idx - activeIdx) <= 1;

            return (
              <View key={page.key} style={{ width: SCREEN_W, flex: 1, paddingTop: (page.l2 ? 175 : 130) + insets.top }}>
                {isVisible ? (
                  <Comp navigation={navigation} route={route} inline={true} onRegisterFab={registerFab(page.id)}
                        {...(page.filterProp && page.l2 ? { [page.filterProp]: page.l2 } : {})} />
                ) : null}
              </View>
            );
          })}
        </ScrollView>

        {/* Floating Header & Tabs */}
        {/* No paddingTop here any more — AppHeader clears the status bar itself
            now, and this screen padding for it too would push the header down
            by the inset twice. This was the only screen of the four that
            compensated, which is why Pavilion looked right and Profile, Home
            and the feed did not. */}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: DS.bg + 'E6' }}> 
          <AppHeader transparent />
          <View style={{ borderBottomWidth: 1, borderBottomColor: DS.border }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[C.navRow, { paddingHorizontal: space.lg, borderBottomWidth: 0, paddingBottom: space.sm + 2 }]}
              accessibilityRole="tablist">
              {L1_TABS.map((tab) => {
                const isActive = activeL1 === tab.label;
                return (
                  <TouchableOpacity
                    key={tab.label}
                    style={[C.navPillTight, isActive ? C.navPillActive : C.navPillInactive]}
                    onPress={() => goToL1(tab.label)}
                    activeOpacity={0.85}
                    accessibilityRole="tab" accessibilityState={{ selected: isActive }} accessibilityLabel={tab.label}
                  >
                    <Icon name={tab.icon} size={14} color={isActive ? CONTROL.onGreen : CONTROL.slate} />
                    <Text
                      style={[C.navPillTextTight, { color: isActive ? CONTROL.onGreen : CONTROL.slate }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                    >{tab.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            
            {/* Level 2 Tabs */}
            {PAGES.filter(p => p.label === activeL1 && p.l2).length > 0 && (
              activePage.l2Style === 'segment' ? (
              <View style={[C.segment, { paddingHorizontal: space.lg, paddingBottom: space.sm + 2 }]} accessibilityRole="tablist">
                {PAGES.filter(p => p.label === activeL1 && p.l2).map((p) => {
                  const isActive = activePage.l2 === p.l2;
                  return (
                    <TouchableOpacity
                      key={p.l2}
                      style={[C.segBtn, isActive && C.segBtnOn]}
                      onPress={() => goToL2(p.l2)}
                      activeOpacity={0.85}
                      accessibilityRole="tab" accessibilityState={{ selected: isActive }}
                    >
                      <Text style={[C.segText, isActive && C.segTextOn]}>{p.l2Label}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              ) : (
              <ScrollView ref={l2ScrollRef} horizontal showsHorizontalScrollIndicator={false} accessibilityRole="tablist"
                contentContainerStyle={{ flexDirection: 'row', gap: 24, paddingHorizontal: 16, paddingBottom: 0 }}>
                {PAGES.filter(p => p.label === activeL1 && p.l2).map((p) => {
                  const isActive = activePage.l2 === p.l2;
                  return (
                    <TouchableOpacity
                      key={p.l2}
                      onLayout={(e) => {
                        const x = e.nativeEvent.layout.x;
                        l2TabX.current[p.l2] = x;
                        if (isActive) {
                          l2ScrollRef.current?.scrollTo({ x: Math.max(0, x - 48), animated: true });
                        }
                      }}
                      style={{ paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: isActive ? CONTROL.green : 'transparent' }}
                      onPress={() => goToL2(p.l2)}
                      activeOpacity={0.85}
                      accessibilityRole="tab" accessibilityState={{ selected: isActive }}
                    >
                      <Text style={{ fontSize: type.caption.fontSize, letterSpacing: 0.5, color: isActive ? CONTROL.green : DS.textMuted, fontWeight: isActive ? '800' : '600' }}>
                        {p.l2Label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
              )
            )}
          </View>
        </View>
      </View>


      {fab && (
        <RNAnimated.View
          pointerEvents="box-none"
          style={[styles.fabWrap, { bottom: tabClear + 16 },
                  dockY ? { transform: [{ translateY: dockY }] } : null]}>
          <TouchableOpacity
            style={[styles.fab, { backgroundColor: CONTROL.green }]}
            accessibilityRole="button"
            accessibilityLabel={fab.label}
            onPress={() => {
              haptic.impact();
              fabActions[activePage.id]?.();
            }}
            activeOpacity={0.85}
          >
            <Animated.View style={[styles.fabContent, fabContentStyle]}>
              <Icon name={fab.icon} size={26} color={CONTROL.onGreen} />
            </Animated.View>
          </TouchableOpacity>
        </RNAnimated.View>
      )}
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  fabWrap: { position: 'absolute', right: 20 },
  fab: {
    width: 56,
    height: 56,
    borderRadius: radiusScale.full,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: fixed.shadow,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 14,
    elevation: 8,
  },
  fabContent: { alignItems: 'center', justifyContent: 'center' },
});
