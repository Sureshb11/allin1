import React, { useEffect, useState, useLayoutEffect, useRef, useCallback } from 'react';
// My stats — the player's own career board and shot profile. Inline it's the
// Pavilion's first section; standalone (from Video Analysis) it's a pushed
// screen with the standard header.
import { useTheme, useThemedStyles } from "../theme/ThemeContext";
import { useHideTabBarOnScroll, useTabBarClearance } from "../components/AutoHideTabBar";
import { View, StyleSheet, ScrollView, RefreshControl, Share } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import RNShare from 'react-native-share';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import { getSelectedSport } from '../utils/selectedSport';
import { getSport } from '../sports';
import CareerBoard, { hasCareer } from '../components/CareerBoard';
import ShotBoard from '../components/ShotBoard';
import { useCurrentUser } from '../utils/currentUser';
import EmptyState from '../components/EmptyState';
import ScreenHeader from '../components/ScreenHeader';
import { AppText, Skeleton } from '../components/ui';
import { radius, space } from '../theme/tokens';
// Shape-matching placeholder: the career line, then the stat table, so the
// screen doesn't jump when the numbers arrive. Built from the shared Skeleton
// (one shimmer, and still under Reduce Motion).
function StatsSkeleton({ styles }) {
  return (
    <View style={{ gap: space.sm + 2 }} accessibilityLabel="Loading your stats">
      <View style={[styles.skelCard, { gap: space.md }]}>
        <Skeleton width="45%" height={10} />
        <View style={{ flexDirection: 'row', gap: space.sm + 2 }}>
          {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} circle size={28} />)}
        </View>
      </View>
      <View style={styles.skelCard}>
        {[0, 1, 2].map((r) => (
          <View key={r} style={{ flexDirection: 'row', paddingVertical: space.sm + 1 }}>
            {[0, 1, 2].map((c) => (
              <View key={c} style={{ flex: 1, gap: space.xs + 2 }}>
                <Skeleton width="55%" height={16} />
                <Skeleton width="72%" height={8} />
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

// Words for the ball-type pages' empty state and shot-profile subtitle.
const BALL_LABEL = { leather: 'leather-ball', tennis: 'tennis-ball', indoor: 'box cricket' };

export default function MyPerformanceScreen({ navigation, inline, onRegisterFab, ballTypeOverride }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const hideTabBar = useHideTabBarOnScroll();
  const tabClear = useTabBarClearance();
  const meUser = useCurrentUser();
  const [stats, setStats] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [shotData, setShotData] = useState(null);
  const sportId = getSelectedSport().sport?.id || 'cricket';
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [ballType, setBallType] = useState('overall'); // fallback for standalone use
  const activeBallType = ballTypeOverride || ballType;
  const shotRef = useRef(null);

  useLayoutEffect(() => {
    if (!inline) {
      // <ScreenHeader/> is drawn above the scroll instead, so the back arrow
      // and title stay put while the board scrolls.
      navigation.setOptions({ headerShown: false });
    }
  }, [navigation, inline]);

  // Each ball type is its own career from the server (only matches played with that
  // ball, plus that ball's uploaded stats), so every Pavilion page fetches its own.
  const fetchStats = useCallback(() => Promise.all([
    legendsApi.getUserStats(getSelectedSport().sport?.id, activeBallType),
    // Kept a SEPARATE fetch from the career, exactly as the tapped-player
    // profile does: shot data covers only the deliveries somebody chose to
    // capture, so folding it into career figures would make those change
    // meaning depending on whether a scorer switched the feature on that day.
    legendsApi.getMyShots(getSelectedSport().sport?.id, activeBallType),
  ]).then(([res, sh]) => {
    // A failed load used to read as "No stats available yet". Stats already on
    // screen stay when a refresh fails.
    setLoadError(!res.success);
    // A typed page only shows a career the server confirms is for that ball;
    // an older API answers with the overall one, which would be wrong here.
    const wanted = activeBallType || 'overall';
    if (res.success) setStats(res.ballType === wanted || wanted === 'overall' ? res.data : {});
    if (sh.success) setShotData((sh.data?.ballType || 'overall') === wanted ? sh.data : null);
  }), [activeBallType]);

  const retry = () => { setLoading(true); fetchStats().finally(() => setLoading(false)); };

  useEffect(() => { fetchStats().finally(() => setLoading(false)); }, [fetchStats]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchStats().finally(() => setRefreshing(false));
  }, [fetchStats]);

  // Capture the stat card as an image and share it (falls back to plain text if
  // the capture fails). Registered as the Pavilion "Share Card" FAB action.
  const shareCard = useCallback(async () => {
    const sportName = getSport(sportId)?.name || 'Cricket';
    const caption = `📊 ${meUser?.name || 'My'} ${sportName} stats\nvia Local Legends`;
    try {
      const uri = await captureRef(shotRef, { format: 'png', quality: 0.95, result: 'tmpfile' });
      await RNShare.open({ url: uri, type: 'image/png', message: caption, failOnCancel: false });
    } catch (e) {
      try { await Share.share({ message: caption }); } catch {}
    }
  }, [sportId, meUser]);

  // Used to pick stats[ballType] out of the overall response, which never had those
  // keys, so Leather / Tennis / Box always showed an empty career.
  const statsToPass = stats;
  const mine = hasCareer(statsToPass, sportId);

  useEffect(() => {
    // Only offer the share action once there is a card to share — with no
    // career the capture target isn't even mounted.
    if (inline && mine) onRegisterFab?.(shareCard);
  }, [inline, mine, onRegisterFab, shareCard]);

  return (
    <View style={styles.container}>
    {!inline && <ScreenHeader title="My Performance" />}
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false} {...hideTabBar} contentContainerStyle={{ paddingBottom: tabClear }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}>
      <View style={styles.body}>

        {loading ? (
          <StatsSkeleton styles={styles} />
        ) : loadError && !stats ? (
          <EmptyState icon="cloud-off-outline" title="Couldn’t load your stats"
            subtitle="Check your connection and try again." action={{ label: 'Try again', icon: 'refresh', onPress: retry }} />
        ) : mine ? (
          <CareerBoard stats={statsToPass} sportId={sportId} ballType={activeBallType} navigation={navigation} captureRef={shotRef}>
            {/* Branding footer — only meaningful once the card is shared out,
                but harmless (and a subtle attribution) in-app. The icon follows
                the sport; it was a cricket bat on a footballer's card. */}
            <View style={styles.shareBrand}>
              <Icon name={getSport(sportId)?.icon || 'cricket'} size={13} color={DS.textMuted} />
              <AppText variant="micro" weight="700" tone="muted">{meUser?.name ? `${meUser.name} · ` : ''}Local Legends</AppText>
            </View>
          </CareerBoard>
        ) : (
          <EmptyState icon="chart-line"
            title={BALL_LABEL[activeBallType] ? `No ${BALL_LABEL[activeBallType]} stats yet` : 'No stats yet'}
            subtitle={BALL_LABEL[activeBallType]
              ? `Play a ${BALL_LABEL[activeBallType]} match, or upload past ${BALL_LABEL[activeBallType]} stats, and they show up here.`
              : 'Play or score a match and your career stats show up here.'}
            action={{ label: 'Start a match', icon: 'plus', onPress: () => navigation.navigate('StartMatch') }} />
        )}

        {/* Your shot profile — the wagon wheel, scoring areas, phase and
            pace/spin splits, and what they suggest. Outside the career
            conditional on purpose: a player can have shots recorded before the
            career board has anything to show, and this was already on a tapped
            player's profile while being missing from your own. */}
        {!loading && !!shotData?.shots?.length && (
          <ShotBoard
            shots={shotData.shots}
            summary={{
              topZones: shotData.analytics?.byZone?.slice(0, 5) || [],
              topShots: shotData.analytics?.byShot?.slice(0, 5) || [],
            }}
            insights={shotData.insights}
            dna={shotData.dna}
            hand={shotData.hand || 'right'}
            showHand
            title="SHOT PROFILE"
            subtitle={BALL_LABEL[activeBallType] ? `Across your tracked ${BALL_LABEL[activeBallType]} innings` : 'Across every tracked innings'}
            style={{ marginTop: space.lg }}
          />
        )}
      </View>
    </ScrollView>
    </View>);
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  body: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.xxl },
  skelCard: { backgroundColor: DS.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: DS.border, padding: space.md },
  shareBrand: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.xs + 2, paddingTop: space.xs },
});
