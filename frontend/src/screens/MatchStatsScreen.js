import { useTheme, useThemedStyles, useArenaColors } from "../theme/ThemeContext"; // MatchStatsScreen — match view for event-based sports (football, basketball, …).
// Shows the live/final score, per-period breakdown, and sport aggregates
// (football: cards & corners) from GET /matches/:id/sport-stats.
import { useState, useCallback, useLayoutEffect, useRef, useEffect } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { View, StyleSheet, ScrollView, StatusBar, RefreshControl } from 'react-native';
import { showToast } from '../components/Toast';
import legendsApi from '../services/LegendsApi';
import EmptyState, { LoadingState } from '../components/EmptyState';
import { AppText, Avatar, StatusPill } from '../components/ui';
import { radius, space } from '../theme/tokens';
import { teamCode } from '../utils/names';







import ScreenHeader from '../components/ScreenHeader';
const teamName = (t) => (typeof t === 'string' ? t : t?.name) || 'Team';

// team1 vs team2 comparison row
// One screen-reader element per row ("Corners, Chennai 3, Mumbai 5"); it read
// as three loose numbers. The team names come from context.
const StatRow = ({ label, a, b, aColor, bColor, names }) => {
  const A = useArenaColors();
  const s = useThemedStyles(makeS);
  return (
    <View style={s.statRow} accessible accessibilityLabel={`${label}, ${names?.[0] || 'home'} ${a ?? 0}, ${names?.[1] || 'away'} ${b ?? 0}`}>
      <AppText variant="headline" tabular color={aColor || A.ink} style={{ flex: 1 }}>{a}</AppText>
      <AppText variant="footnote" tone="muted" align="center" style={{ flex: 2 }}>{label}</AppText>
      <AppText variant="headline" tabular color={bColor || A.ink} align="right" style={{ flex: 1 }}>{b}</AppText>
    </View>
  );
};


// Humanised labels for the per-player stat fields the backend returns.
const PLAYER_STAT_LABELS = {
  goals: 'goals', assists: 'assists', yellowCards: 'YC', redCards: 'RC',
  points: 'pts', twoPointers: '2pt', threePointers: '3pt', freeThrows: 'FT', fouls: 'fouls',
  penaltyCorners: 'PC', touchPoints: 'touch', tacklePoints: 'tackle', bonusPoints: 'bonus',
  allOuts: 'all-out', punchesLanded: 'punches', knockdowns: 'KD', roundsWon: 'rounds',
  aces: 'aces', gamesWon: 'games', setsWon: 'sets', doubleFaults: 'DF', blocks: 'blocks',
  faults: 'faults', strokes: 'strokes', sevenMeters: '7m', outs: 'outs',
  takedowns: 'TD', pins: 'pins', ippons: 'ippon', wazaAri: 'waza', penalties: 'pen',
  bestRun: 'best run', runsLanded: 'runs', crashes: 'crashes',
  totalPoints: 'pts',
};
const SKIP_PLAYER_KEYS = new Set(['playerId', 'teamId', 'side', 'name', 'totalEvents']);
// Build a compact "2 goals · 1 YC" summary from a player's numeric stat fields.
const summarizePlayer = (p) =>
  Object.entries(p)
    .filter(([k, v]) => !SKIP_PLAYER_KEYS.has(k) && typeof v === 'number' && v > 0)
    .map(([k, v]) => `${v} ${PLAYER_STAT_LABELS[k] || k}`)
    .join(' · ');

export default function MatchStatsScreen({ navigation, route }) {
const A = useArenaColors();const s = useThemedStyles(makeS);
  const { matchId, sportName = 'Match' } = route.params || {};
  const [stats, setStats] = useState(null);
  const statusRef = useRef(null);   // latest match status, so the poll can stop once done
  useEffect(() => { statusRef.current = stats?.status || null; }, [stats]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  // Pull to refresh: a finished match stops polling, so this is the way to check
  // for a late correction. A failed pull keeps the score on screen.
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    const res = await legendsApi.getSportStats(matchId);
    if (res?.success) setStats(res.data);
    else showToast(res?.error || "Couldn't refresh the match.", 'error');
    setRefreshing(false);
  }, [matchId]);

  useLayoutEffect(() => {
    // The route already sets headerShown:false, and this screen draws its own
    // header below — back chevron, "<sport> · Match Stats". Turning the
    // navigator's back on stacked a second bar above it, in the light system
    // styling every other screen in this stack opts out of. Same mistake
    // PlayerProfileScreen records fixing; this one kept it.
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  // Live-watch like the cricket scorecard: poll the sport stats on a short cadence
  // while focused so a spectator sees the score climb without a manual refresh.
  // (The API is on Vercel serverless — polling is the reliable transport.) Stop
  // once the match is no longer live.
  useFocusEffect(useCallback(() => {
    let alive = true;
    const load = (spin) => {
      if (spin) setLoading(true);
      return legendsApi.getSportStats(matchId).then((res) => {
        if (!alive) return;
        // A failed poll keeps the score already on screen; only a failed first
        // load shows the failed state (it was a bare line with no retry).
        if (res?.success) { setStats(res.data); setFailed(false); }
        else if (spin) setFailed(true);
        setLoading(false);
      });
    };
    load(true);
    const poll = setInterval(() => {
      if (statusRef.current && statusRef.current !== 'live') { clearInterval(poll); return; }
      load(false);
    }, 6000);
    return () => { alive = false; clearInterval(poll); };
  }, [matchId, reload]));

  const t1 = teamName(stats?.team1);
  const t2 = teamName(stats?.team2);
  const sc1 = stats?.score?.score1 ?? '—';
  const sc2 = stats?.score?.score2 ?? '—';
  const cards = stats?.cards;
  const corners = stats?.corners;
  const games = stats?.games; // badminton / table tennis
  const points = stats?.points;
  const aces = stats?.aces;
  const doubleFaults = stats?.doubleFaults; // tennis
  const strokes = stats?.strokes; // squash
  const fouls = stats?.fouls; // basketball
  const timeouts = stats?.timeouts; // basketball
  const touchPoints = stats?.touchPoints; // kabaddi
  const tacklePoints = stats?.tacklePoints; // kabaddi
  const bonusPoints = stats?.bonusPoints; // kabaddi
  const allOuts = stats?.allOuts; // kabaddi
  const penaltyCorners = stats?.penaltyCorners; // hockey
  const blocks = stats?.blocks; // volleyball
  const sevenMeters = stats?.sevenMeters; // handball
  const outs = stats?.outs; // kho-kho
  const bonuses = stats?.bonuses; // kho-kho
  const knockdowns = stats?.knockdowns; // boxing
  const punches = stats?.punches; // boxing
  const roundsWon = stats?.roundsWon; // boxing
  const takedowns = stats?.takedowns; // wrestling
  const pins = stats?.pins; // wrestling
  const ippons = stats?.ippons; // judo / karate
  const wazaAri = stats?.wazaAri; // judo / karate
  const runsLanded = stats?.runsLanded; // skateboard
  const crashes = stats?.crashes; // skateboard
  const periods = stats?.periodBreakdown || [];
  const playerStats = (stats?.playerStats || []).filter((p) => summarizePlayer(p));
  const hasStats = cards || corners || games || points || aces || doubleFaults || strokes ||
  fouls || timeouts || touchPoints || tacklePoints || bonusPoints || allOuts ||
  penaltyCorners || blocks || sevenMeters || outs || bonuses ||
  knockdowns || punches || roundsWon || takedowns || pins || ippons || wazaAri ||
  runsLanded || crashes;

  const names = [t1, t2];
  const nothingYet = stats && !periods.length && !hasStats && !playerStats.length;

  return (
    <View style={s.root}>
      <StatusBar barStyle={A.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={A.bg} />
      <ScreenHeader title={`${sportName} · Match stats`} />

      {loading && !stats ? <LoadingState label="Loading the match…" /> :
      failed && !stats ?
      <EmptyState icon="cloud-off-outline" title="Couldn't load this match" subtitle="Check your connection and try again."
        action={{ label: 'Try again', icon: 'refresh', onPress: () => setReload((n) => n + 1) }} /> :

      <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: space['3xl'] }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={A.lime} colors={[A.lime]} />}>
          {/* Scoreboard */}
          <View style={s.scoreCard} accessible
            accessibilityLabel={`${t1} ${sc1}, ${t2} ${sc2}${stats?.status ? `, ${stats.status === 'live' ? 'live' : stats.status === 'completed' ? 'full time' : stats.status}` : ''}`}>
            {!!stats?.status && <StatusPill status={stats.status} size="sm" style={{ alignSelf: 'center', marginBottom: space.md }} />}
            <View style={s.scoreRow}>
              <View style={s.teamCol}>
                <Avatar name={teamCode({ name: t1 })} size={48} />
                {/* Two lines rather than shrinking or cutting a long name. */}
                <AppText variant="footnote" weight="700" align="center" numberOfLines={2}>{t1}</AppText>
              </View>
              <AppText variant="largeTitle" weight="900" tone="accent" tabular style={{ paddingHorizontal: space.sm }}>
                {sc1} <AppText variant="largeTitle" tone="muted">–</AppText> {sc2}
              </AppText>
              <View style={s.teamCol}>
                <Avatar name={teamCode({ name: t2 })} size={48} />
                <AppText variant="footnote" weight="700" align="center" numberOfLines={2}>{t2}</AppText>
              </View>
            </View>
          </View>

          {nothingYet && (
            <EmptyState compact icon="chart-box-outline" title="No stats yet"
              subtitle={stats?.status === 'scheduled' ? 'They appear here once the match starts.' : 'Nothing has been recorded for this match.'} />
          )}

          {/* Period breakdown */}
          {periods.length > 0 &&
        <View style={s.section}>
              <AppText variant="subhead" weight="800" accessibilityRole="header" style={{ marginBottom: space.sm }}>By period</AppText>
              {periods.map((p) =>
          <StatRow key={p.period} names={names} label={`Period ${p.period}`} a={p.score1} b={p.score2} />
          )}
            </View>
        }

          {/* Sport aggregates */}
          {hasStats &&
        <View style={s.section}>
              <AppText variant="subhead" weight="800" accessibilityRole="header" style={{ marginBottom: space.sm }}>Match stats</AppText>
              {/* football / hockey */}
              {corners && <StatRow names={names} label="Corners" a={corners.team1} b={corners.team2} />}
              {penaltyCorners && <StatRow names={names} label="Penalty corners" a={penaltyCorners.team1} b={penaltyCorners.team2} />}
              {cards &&
          <>
                  <StatRow names={names} label="Yellow cards" a={cards.team1.yellow} b={cards.team2.yellow} aColor={A.yellow} bColor={A.yellow} />
                  <StatRow names={names} label="Red cards" a={cards.team1.red} b={cards.team2.red} aColor={A.red} bColor={A.red} />
                </>
          }
              {/* badminton / table tennis */}
              {games && <StatRow names={names} label="Games won" a={games.team1} b={games.team2} aColor={A.lime} bColor={A.lime} />}
              {points && <StatRow names={names} label="Points" a={points.team1} b={points.team2} />}
              {aces && <StatRow names={names} label="Aces" a={aces.team1} b={aces.team2} />}
              {blocks && <StatRow names={names} label="Blocks" a={blocks.team1} b={blocks.team2} />}
              {doubleFaults && <StatRow names={names} label="Double faults" a={doubleFaults.team1} b={doubleFaults.team2} aColor={A.red} bColor={A.red} />}
              {strokes && <StatRow names={names} label="Strokes" a={strokes.team1} b={strokes.team2} />}
              {/* team sports */}
              {fouls && <StatRow names={names} label="Fouls" a={fouls.team1} b={fouls.team2} />}
              {timeouts && <StatRow names={names} label="Timeouts" a={timeouts.team1} b={timeouts.team2} />}
              {touchPoints && <StatRow names={names} label="Touch points" a={touchPoints.team1} b={touchPoints.team2} />}
              {tacklePoints && <StatRow names={names} label="Tackle points" a={tacklePoints.team1} b={tacklePoints.team2} />}
              {bonusPoints && <StatRow names={names} label="Bonus points" a={bonusPoints.team1} b={bonusPoints.team2} aColor={A.lime} bColor={A.lime} />}
              {allOuts && <StatRow names={names} label="All-outs" a={allOuts.team1} b={allOuts.team2} aColor={A.lime} bColor={A.lime} />}
              {sevenMeters && <StatRow names={names} label="7m goals" a={sevenMeters.team1} b={sevenMeters.team2} />}
              {/* kho-kho */}
              {outs && <StatRow names={names} label="Outs" a={outs.team1} b={outs.team2} />}
              {bonuses && <StatRow names={names} label="Bonus points" a={bonuses.team1} b={bonuses.team2} aColor={A.lime} bColor={A.lime} />}
              {/* combat — special moves */}
              {roundsWon && <StatRow names={names} label="Rounds won" a={roundsWon.team1} b={roundsWon.team2} />}
              {knockdowns && <StatRow names={names} label="Knockdowns" a={knockdowns.team1} b={knockdowns.team2} aColor={A.red} bColor={A.red} />}
              {punches && <StatRow names={names} label="Punches landed" a={punches.team1} b={punches.team2} />}
              {takedowns && <StatRow names={names} label="Takedowns" a={takedowns.team1} b={takedowns.team2} />}
              {pins && <StatRow names={names} label="Pins" a={pins.team1} b={pins.team2} aColor={A.lime} bColor={A.lime} />}
              {ippons && <StatRow names={names} label="Ippon" a={ippons.team1} b={ippons.team2} aColor={A.lime} bColor={A.lime} />}
              {wazaAri && <StatRow names={names} label="Waza-ari" a={wazaAri.team1} b={wazaAri.team2} />}
              {/* skateboard */}
              {runsLanded && <StatRow names={names} label="Runs landed" a={runsLanded.team1} b={runsLanded.team2} />}
              {crashes && <StatRow names={names} label="Crashes" a={crashes.team1} b={crashes.team2} aColor={A.red} bColor={A.red} />}
            </View>
        }

          {/* Per-player scorecard — grouped by team */}
          {playerStats.length > 0 &&
        <View style={s.section}>
              <AppText variant="subhead" weight="800" accessibilityRole="header" style={{ marginBottom: space.sm }}>Player scorecard</AppText>
              {[['team1', t1], ['team2', t2]].map(([side, tname]) => {
                const ps = playerStats.filter((p) => p.side === side);
                if (!ps.length) return null;
                return (
                  <View key={side} style={s.playerGroup}>
                    <AppText variant="micro" tone="accent" upper style={{ marginTop: space.sm, marginBottom: 2 }}>{tname}</AppText>
                    {ps.map((p) => (
                      <View key={p.playerId} style={s.playerRow} accessible accessibilityLabel={`${p.name}, ${summarizePlayer(p)}`}>
                        <AppText variant="callout" weight="700" numberOfLines={1} style={{ flex: 1 }}>{p.name}</AppText>
                        <AppText variant="caption" tone="muted" numberOfLines={1}>{summarizePlayer(p)}</AppText>
                      </View>
                    ))}
                  </View>);

              })}
            </View>
        }
        </ScrollView>
      }
    </View>);

}

const makeS = (A) => StyleSheet.create({
  root: { flex: 1, backgroundColor: A.bg },  // ScreenHeader clears the status bar
  scoreCard: { backgroundColor: A.surfaceLow, borderRadius: radius.lg, padding: space.lg + 2, borderWidth: 1, borderColor: A.line },
  scoreRow: { flexDirection: 'row', alignItems: 'center' },
  teamCol: { flex: 1, alignItems: 'center', gap: space.sm },
  section: { backgroundColor: A.surfaceLow, borderRadius: radius.lg, padding: space.md + 2, marginTop: space.md + 2, borderWidth: 1, borderColor: A.line },
  statRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: A.line },
  playerGroup: { marginTop: space.xs + 2 },
  playerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm + 2, paddingVertical: space.xs + 3, borderTopWidth: 1, borderTopColor: A.line },
});
