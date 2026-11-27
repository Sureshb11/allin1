import { useTheme, useThemedStyles } from "../theme/ThemeContext";import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { makeControls } from '../theme/controls';
import { sortSquad, roleLabel, roleRank, ROLE_RANK } from '../utils/squadOrder';
// Moved out of this file so the Live match screen can show the same cards —
// see utils/overSummary.js for why it is not simply copied there.
import { computeOverEndSummaries } from '../utils/overSummary';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, Share, Image, RefreshControl, Dimensions, Animated, Linking } from
'react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
import Reanimated, {
  useSharedValue, useAnimatedStyle, withSpring, withTiming, withSequence,
} from 'react-native-reanimated';
import { useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTabBarClearance } from "../components/AutoHideTabBar";
import Svg, { Path, Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { captureRef } from 'react-native-view-shot';
import RNShare from 'react-native-share';
import { matchLink } from '../utils/shareLinks';
import { streamKind, STREAM_ICON, STREAM_NAME } from '../utils/streamLinks';
import LiveVideoModal from '../components/LiveVideoModal';
import ScreenHeader from '../components/ScreenHeader';
import { showToast } from '../components/Toast';
import legendsApi from '../services/LegendsApi';
import { onForegroundMessage } from '../services/push';
import { haptic } from '../utils/haptics';
import BrandLogo from "../components/BrandLogo";
import PlayerAvatar from "../components/PlayerAvatar";
import HexAvatar from "../components/HexAvatar";
import ShotBoard from "../components/ShotBoard";
import { isBallFaced, offTheBat, isBoundary, isSix, isBowlerWicket, NON_BALL_EXTRAS } from "../utils/cricketRules";
import { cricketColors } from "../theme/cricketColors";
import LiveBall from "../components/CricketBall/LiveBall";
import EventSound from "../components/CricketBall/EventSound";
import Skeleton from "../components/ui/Skeleton";
import { fitTeamName, shortPersonName, teamCode } from "../utils/names";   // theme colours itself; `colors` below is ignored
import SegmentedControl from "../components/SegmentedControl";

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fmtDateTime } from '../utils/format';
import { space, type, type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';
import EmptyState from '../components/EmptyState';
// Latest COMPLETED over of the current (last) innings — used to pop an
// auto-dismissing banner the moment a live watcher's poll picks up a newly
// finished over.
function latestOverEnd(match) {
  const inns = match?.innings || [];
  const innings = inns[inns.length - 1];
  if (!innings) return null;
  return computeOverEndSummaries(innings)[0] || null;   // newest first
}

// Slide-down banner for a just-completed over: total + both batsmen + bowler
// figures. Springs in, holds a few seconds, fades out, then calls onDone.
function OverEndBanner({ data, onDone, DS }) {
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!data) return;
    anim.setValue(0);
    Animated.sequence([
      Animated.spring(anim, { toValue: 1, useNativeDriver: true, friction: 8, tension: 80 }),
      Animated.delay(3200),
      Animated.timing(anim, { toValue: 0, duration: 260, useNativeDriver: true }),
    ]).start(({ finished }) => { if (finished) onDone(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  if (!data) return null;
  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [-60, 0] });
  return (
    <Animated.View pointerEvents="none" style={[overEndBannerStyles.wrap, { opacity: anim, transform: [{ translateY }] }]}>
      <View style={[overEndBannerStyles.card, { backgroundColor: DS.surface, borderLeftColor: DS.lime }]}>
        <Text style={[overEndBannerStyles.title, { color: DS.textPrimary }]} numberOfLines={1}>
          END OF OVER {data.over}  ·  <Text style={{ color: DS.lime }}>{data.total}</Text>
        </Text>
        <Text style={[overEndBannerStyles.sub, { color: DS.textVariant }]} numberOfLines={1}>
          {data.bat.map((b) => `${b.name} ${b.runs}(${b.balls})`).join('   ')}
        </Text>
        <Text style={[overEndBannerStyles.sub, { color: DS.coral }]} numberOfLines={1}>{data.bowler.name} {data.bowler.fig}</Text>
      </View>
    </Animated.View>
  );
}

const overEndBannerStyles = StyleSheet.create({
  wrap: { position: 'absolute', top: 148, left: 16, right: 16, zIndex: 60, alignItems: 'center' },
  card: {
    width: '100%', borderRadius: radiusScale.lg, borderLeftWidth: 4, padding: 12, gap: 3,
    shadowColor: fixed.shadow, shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 10,
  },
  title: { fontSize: type.callout.fontSize, fontWeight: '900' },
  sub: { fontSize: typeScale.caption.fontSize, fontWeight: '700' },
});

// Cheap display-signature of a match — everything the screen actually renders
// off. Two snapshots with the same signature are visually identical, so we can
// skip re-rendering when a poll returns unchanged data.
/**
 * The same question matchSig answers — "has anything changed?" — asked of the
 * live-summary payload instead of the full scorecard.
 *
 * It has to cover everything matchSig does, or a change would be invisible to
 * the poll and the screen would sit stale until a manual pull. Ball count comes
 * from each innings' `legalBalls`, which misses illegal deliveries, so runs and
 * wickets carry those; the crease pair and the bowler catch a new batter or a
 * change of bowler before they have faced or bowled anything.
 */
function liveSig(d) {
  if (!d) return '';
  const inns = (d.innings || [])
    .map((i) => `${i.runs}/${i.wickets}@${i.legalBalls}`)
    .join(',');
  const l = d.live || {};
  return [
    d.status, d.result, d.score1, d.score2, inns,
    l.striker?.id || '', l.nonStriker?.id || '', l.bowler?.id || '',
    (l.thisOver || []).length,
  ].join('|');
}

function matchSig(m) {
  if (!m) return '';
  let balls = 0;
  let crease = '';
  const inns = m.innings || [];
  for (const inn of inns) {
    for (const o of (inn.oversData || [])) balls += (o.balls || []).length;
    // Include the crease pair so seating a new batter (a wicket replacement who
    // hasn't faced a ball yet — no change to score or ball count) still counts as
    // a change and re-renders the batting card. Without this the new batter only
    // appears after their first delivery.
    crease += `|${inn.strikerId || ''}/${inn.nonStrikerId || ''}`;
  }
  return `${m.status}|${m.result}|${m.score1}|${m.score2}|${m.currentInnings}|${inns.length}|${balls}${crease}`;
}

// The most-recent delivery across the whole match (last innings → last over →
// last ball) + its "big moment" kind, so a live watcher can be shown a FOUR!/
// SIX!/WICKET! flourish when a new one lands between polls.
function latestBall(match) {
  const inns = match?.innings || [];
  for (let i = inns.length - 1; i >= 0; i--) {
    const overs = inns[i].oversData || [];
    for (let o = overs.length - 1; o >= 0; o--) {
      const balls = overs[o].balls || [];
      if (balls.length) {
        const b = balls[balls.length - 1];
        let kind = null;
        if (b.isWicket) kind = 'wicket';
        else if (isSix(b)) kind = 'six';
        else if (offTheBat(b) && b.runs === 4) kind = 'four';
        return { id: b.id, kind, ball: b, over: overs[o], inning: inns[i] };
      }
    }
  }
  return null;
}

// Words for the ball dock's callout: who did it, and whether it brought up a
// fifty or a hundred. A milestone outranks the four/six that reached it — the
// clip still plays, but "FIFTY" is the news.
function describeBall(lb, nameById = {}) {
  const b = lb?.ball;
  if (!b) return {};
  const batter = b.batter?.name || nameById[b.batterId] || null;
  if (b.isWicket) {
    const out = b.dismissedPlayerId ? (nameById[b.dismissedPlayerId] || (b.dismissedPlayerId === b.batterId ? batter : null)) : batter;
    const how = formatDismissal(b.wicketType, b.wicketAssists, b.bowler?.name || lb.over?.bowler?.name, b.directHit);
    return { detail: [out, how].filter(Boolean).join(' ') || null };   // "Rahul c Dev b Arun"
  }
  if (b.batterId && offTheBat(b) && b.runs > 0) {
    // The batter's score up to and including this ball, not the innings total.
    let runs = 0; let balls = 0; let reached = false;
    (lb.inning?.oversData || []).forEach((ov) => (ov.balls || []).forEach((x) => {
      if (reached || x.batterId !== b.batterId) { if (x === b || (b.id && x.id === b.id)) reached = true; return; }
      if (offTheBat(x)) runs += x.runs;
      if (isBallFaced(x)) balls += 1;
      if (x === b || (b.id && x.id === b.id)) reached = true;
    }));
    const before = runs - b.runs;
    const crossed = [50, 100, 150, 200].filter((m) => before < m && runs >= m).pop();
    if (crossed) {
      return {
        title: crossed === 50 ? 'FIFTY' : crossed === 100 ? 'HUNDRED' : String(crossed),
        detail: batter ? `${batter} · ${runs} (${balls})` : `${runs} (${balls})`,
        tone: 'milestone',
      };
    }
  }
  return { detail: batter };
}

const AnimatedIcon = Animated.createAnimatedComponent(Icon);

// Per-kind celebration config: wording + the badge icon (colour comes from the
// theme at render time).
const CELEB_CFG = {
  wicket: { label: 'WICKET!', sub: 'OUT', icon: 'alert-octagon' },
  six:    { label: 'SIX!',    sub: 'MAXIMUM',  icon: 'fire' },
  four:   { label: 'FOUR!',   sub: 'BOUNDARY', icon: 'cricket' },
};

// A single confetti sparkle flung from centre — climbs + drifts + spins + fades,
// all on the native driver so it stays buttery even if JS is briefly busy.
function Confetti({ drive, seed, color }) {
  const translateY = drive.interpolate({ inputRange: [0, 1], outputRange: [0, -seed.rise] });
  const translateX = drive.interpolate({ inputRange: [0, 1], outputRange: [0, seed.drift] });
  const rotate = drive.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${seed.spin}deg`] });
  const scale = drive.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0.2, 1, 0.8] });
  const opacity = drive.interpolate({ inputRange: [0, 0.15, 0.75, 1], outputRange: [0, 1, 1, 0] });
  return (
    <AnimatedIcon name="star-four-points" size={seed.size} color={color}
      style={{ position: 'absolute', opacity, transform: [{ translateX }, { translateY }, { rotate }, { scale }] }} />
  );
}

// Full-screen FOUR!/SIX!/WICKET! flourish for live watchers: a colour wash, a
// burst of confetti, and a bold badge that springs + wobbles in, holds, then
// fades — after which onDone clears it.
function CelebrationOverlay({ celebration, onDone, DS }) {
  const drive = useRef(new Animated.Value(0)).current;    // 0 in · 1 hold · 2 out
  const burst = useRef(new Animated.Value(0)).current;    // 0→1 confetti flight
  // Stable per-mount random confetti trajectories.
  const seeds = useRef(Array.from({ length: 14 }, () => ({
    drift: (Math.random() * 2 - 1) * 150,
    rise: 150 + Math.random() * 200,
    spin: (Math.random() * 2 - 1) * 90,
    size: 22 + Math.random() * 18,
    lane: Math.random(),
  }))).current;

  useEffect(() => {
    if (!celebration) return;
    drive.setValue(0); burst.setValue(0);
    Animated.parallel([
      Animated.sequence([
        Animated.spring(drive, { toValue: 1, useNativeDriver: true, friction: 5, tension: 90 }),
        Animated.delay(1200),
        Animated.timing(drive, { toValue: 2, duration: 360, useNativeDriver: true }),
      ]),
      Animated.timing(burst, { toValue: 1, duration: 1600, useNativeDriver: true }),
    ]).start(({ finished }) => { if (finished) onDone(); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [celebration]);

  if (!celebration) return null;
  const color = celebration.kind === 'wicket' ? DS.wicketText
    : celebration.kind === 'six' ? (DS.success || DS.lime) : DS.blue;
  const cfg = CELEB_CFG[celebration.kind] || CELEB_CFG.four;
  const scale = drive.interpolate({ inputRange: [0, 1, 2], outputRange: [0.2, 1, 1.25] });
  const rotate = drive.interpolate({ inputRange: [0, 1, 2], outputRange: ['-10deg', '0deg', '5deg'] });
  const opacity = drive.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] });
  const washOpacity = drive.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 0.16, 0] });

  return (
    <Animated.View pointerEvents="none" style={[celebStyles.overlay, { opacity }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: washOpacity }]} />
      {seeds.map((seed, i) => (
        <Confetti key={i} drive={burst} seed={seed} color={color} />
      ))}
      <Animated.View style={[celebStyles.badge, { backgroundColor: color, transform: [{ scale }, { rotate }] }]}>
        {celebration.kind === 'wicket'
          ? <Image source={require('../assets/icons/out.png')} style={celebStyles.badgeUmpire} />
          : <Icon name={cfg.icon} size={44} color={fixed.white} style={{ marginBottom: 4 }} />}
        <Text style={celebStyles.badgeLabel}>{cfg.label}</Text>
        <Text style={celebStyles.badgeSub}>{cfg.sub}</Text>
      </Animated.View>
    </Animated.View>
  );
}

const celebStyles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', zIndex: 50 },
  badge: {
    paddingHorizontal: 48, paddingVertical: 28, borderRadius: radiusScale.xxl, alignItems: 'center',
    shadowColor: fixed.shadow, shadowOpacity: 0.35, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 14,
  },
  badgeLabel: { fontSize: typeScale.display.fontSize, fontWeight: '900', letterSpacing: -1, color: fixed.white },
  badgeSub: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', letterSpacing: 3, marginTop: 2, color: fixed.white, opacity: 0.9 },
  badgeUmpire: { width: 44, height: 44, marginBottom: 4, tintColor: fixed.white, resizeMode: 'contain' },
});

// Deliveries that are NOT one of the over's six balls. Must match the server's own
// list (backend/src/routes/matches.js) or the scorecard's overs disagree with the
// live score. 'deadBall' is a wicket taken without a ball being bowled — the
// non-striker run out backing up (Law 38.3).

// Cricket dismissal notation: "b Bowler", "c Fielder b Bowler", "c & b Bowler",
// "lbw b Bowler", "st Keeper b Bowler", "run out (Fielder)", "hit wicket b Bowler".
// `directHit` is only ever passed for a run out — it is what the scorer said
// happened, and until now it was recorded, scored by MVP, and never once shown
// to the person reading the card.
function formatDismissal(wicketType, catcher, bowler, directHit) {
  const t = String(wicketType || '').toLowerCase().replace(/[\s&]/g, '');
  const b = bowler || '';
  switch (t) {
    case 'bowled': return `b ${b}`;
    case 'lbw': return `lbw b ${b}`;
    case 'caught':
      if (catcher && bowler && catcher === bowler) return `c & b ${b}`;
      return `c ${catcher || 'fielder'} b ${b}`;
    case 'caughtbowled': case 'candb': return `c & b ${b}`;
    case 'stumped': return `st ${catcher || 'keeper'} b ${b}`;
    case 'runout': return `run out${catcher ? ` (${catcher}${directHit ? ', direct hit' : ''})` : ''}`;
    case 'hitwicket': return `hit wicket b ${b}`;
    case 'retiredout': return 'retired out';
    case 'retiredhurt': return 'retired hurt';
    default: return wicketType || 'out';
  }
}

// Full batting card built from the batting XI (in order) so EVERY batter shows —
// including run-out non-strikers who never faced a ball, and yet-to-bat players.
function computeBatting(innings, battingXI) {
  const fig = {};   // playerId -> figures (runs/balls off the bat)
  const dis = {};   // dismissedPlayerId -> howOut (covers non-facing run-outs too)
  const nameFromBall = {};
  (innings.oversData || []).forEach((over) => {
    (over.balls || []).forEach((ball) => {
      const id = ball.batterId;
      if (id) {
        if (ball.batter?.name) nameFromBall[id] = ball.batter.name;
        if (!fig[id]) fig[id] = { runs: 0, balls: 0, fours: 0, sixes: 0 };
        const et = ball.extraType;
        if (isBallFaced(ball)) fig[id].balls += 1;
        if (offTheBat(ball)) {
          fig[id].runs += ball.runs;
          if (ball.runs === 4) fig[id].fours += 1;
          if (ball.runs === 6) fig[id].sixes += 1;
        }
      }
      if (ball.isWicket && ball.dismissedPlayerId) {
        dis[ball.dismissedPlayerId] = formatDismissal(ball.wicketType, ball.wicketAssists, ball.bowler?.name || over.bowler?.name, ball.directHit);
      }
    });
  });
  // The pair currently at the crease, so a new batter shows the moment they're sent
  // in — not only after facing their first ball (they have no ball log yet, so
  // without this they'd sit under "Yet to bat" until ball one).
  const atCrease = (id) => id && (id === innings.strikerId || id === innings.nonStrikerId);
  // Prefer the actual XI order; fall back to whoever appears in the ball log — plus
  // the current crease, so the not-yet-faced incoming batter isn't dropped here too.
  const xi = (battingXI && battingXI.length)
    ? battingXI
    : [...new Set([...Object.keys(fig), ...Object.keys(dis), innings.strikerId, innings.nonStrikerId].filter(Boolean))]
        .map((id) => ({ id, name: nameFromBall[id] || 'Unknown' }));
  const batted = [];
  const yetToBat = [];
  xi.forEach((p) => {
    const f = fig[p.id];
    const out = dis[p.id];
    if (f || out || atCrease(p.id)) {
      batted.push({
        id: p.id, name: p.name, runs: f?.runs || 0, balls: f?.balls || 0,
        fours: f?.fours || 0, sixes: f?.sixes || 0, out: !!out, howOut: out || '',
      });
    } else {
      yetToBat.push(p.name);
    }
  });
  return { batted, yetToBat };
}

// Bowling card from the ball log: overs from legal balls, runs actually charged to
// the bowler (byes/leg-byes excluded), wickets (run-outs not credited), maidens.
function computeBowling(innings) {
  const map = {};
  const order = [];
  // Per-DELIVERY bowler so a shared over splits correctly. Falls back to the over's
  // bowler for legacy balls recorded before per-ball bowlers existed.
  (innings.oversData || []).forEach((over) => {
    let overRuns = 0, overLegal = 0;
    const overBowlers = new Set();
    (over.balls || []).forEach((b) => {
      const id = b.bowlerId || over.bowlerId;
      if (!id) return;
      if (!map[id]) { map[id] = { id, name: b.bowler?.name || over.bowler?.name || 'Unknown', legalBalls: 0, runs: 0, wickets: 0, maidens: 0 }; order.push(id); }
      overBowlers.add(id);
      const et = b.extraType;
      let charged = 0, legal = false;
      if (et === 'wide') charged = b.extras;
      else if (et === 'noBall') charged = b.runs + b.extras;
      else if (et === 'bye' || et === 'legBye') legal = true;      // not charged
      else if (et === 'penalty' || et === 'retired') charged = 0;  // not a delivery
      else { charged = b.runs; legal = true; }
      map[id].runs += charged; overRuns += charged;
      if (legal) { map[id].legalBalls += 1; overLegal += 1; }
      if (b.isWicket) {
        // Shared rule — this list was two items where the server's is nine.
        if (isBowlerWicket(b.wicketType)) map[id].wickets += 1;
      }
    });
    // A maiden requires one bowler to bowl the whole 6-legal over for 0 runs.
    if (overLegal >= 6 && overRuns === 0 && overBowlers.size === 1) map[[...overBowlers][0]].maidens += 1;
  });
  return order.map((id) => {
    const b = map[id];
    const oversFloat = b.legalBalls / 6;
    return { ...b, overs: `${Math.floor(b.legalBalls / 6)}.${b.legalBalls % 6}`, economy: oversFloat > 0 ? (b.runs / oversFloat).toFixed(1) : '0.0' };
  });
}

// Total overs bowled in the innings (from legal balls) → "X.Y".
function inningsOvers(innings) {
  let legal = 0;
  (innings.oversData || []).forEach((over) => (over.balls || []).forEach((b) => {
    if (!NON_BALL_EXTRAS.includes(b.extraType)) legal += 1;
  }));
  return `${Math.floor(legal / 6)}.${legal % 6}`;
}

// Extras breakdown: byes / leg-byes / wides / no-balls / penalty + total.
function computeExtras(innings) {
  const e = { byes: 0, legByes: 0, wides: 0, noBalls: 0, penalty: 0, total: 0 };
  (innings.oversData || []).forEach((over) => (over.balls || []).forEach((b) => {
    if (b.extraType === 'bye') e.byes += b.extras;
    else if (b.extraType === 'legBye') e.legByes += b.extras;
    else if (b.extraType === 'wide') e.wides += b.extras;
    else if (b.extraType === 'noBall') e.noBalls += b.extras;
    else if (b.extraType === 'penalty') e.penalty += b.extras;
    e.total += (['bye', 'legBye', 'wide', 'noBall', 'penalty'].includes(b.extraType) ? b.extras : 0);
  }));
  return e;
}

// Fall of Wickets: "score-wicket (Batter, over.ball)" in the order they fell.
function computeFOW(innings, nameById) {
  const fow = [];
  let running = 0, wkts = 0, legal = 0;
  (innings.oversData || []).forEach((over) => (over.balls || []).forEach((b) => {
    running += b.runs + b.extras;
    if (!NON_BALL_EXTRAS.includes(b.extraType)) legal += 1;
    if (b.isWicket) {
      wkts += 1;
      fow.push({ wkt: wkts, score: running, name: nameById[b.dismissedPlayerId] || 'batter', over: `${Math.floor(legal / 6)}.${legal % 6}` });
    }
  }));
  return fow;
}

// Current partnership: runs added (bat + extras conceded) and legal balls faced by
// the team since the last wicket fell (or since the innings began, if none yet).
function computePartnership(innings) {
  const balls = [];
  (innings.oversData || []).forEach((over) => (over.balls || []).forEach((b) => balls.push(b)));
  let lastWicketIdx = -1;
  balls.forEach((b, i) => { if (b.isWicket) lastWicketIdx = i; });
  let runs = 0, legalBalls = 0;
  for (let i = lastWicketIdx + 1; i < balls.length; i++) {
    const b = balls[i];
    runs += (b.runs || 0) + (b.extras || 0);
    if (!NON_BALL_EXTRAS.includes(b.extraType)) legalBalls += 1;
  }
  return { runs, balls: legalBalls };
}

// Powerplay: runs + wickets in the mandatory opening overs (T20 → 6, ODI → 10,
// short formats → ~30%). Returns null until at least one ball of it is bowled.
function computePowerplay(innings, totalOvers) {
  const t = totalOvers || 20;
  const ppOvers = t >= 40 ? 10 : t >= 20 ? 6 : Math.max(1, Math.ceil(t * 0.3));
  let runs = 0, wkts = 0, seen = false;
  (innings.oversData || []).forEach((over) => {
    if (over.overNumber <= ppOvers) {
      seen = true;
      runs += (over.runs || 0) + (over.extras || 0);
      wkts += (over.wickets || 0);
    }
  });
  return seen ? { label: 'Mandatory', overs: `0.1 - ${ppOvers}.0`, runs, wkts } : null;
}

// Every partnership of the innings, in order: the two batters + each one's runs
// (balls) contribution, and the stand's total runs (balls). Partnership runs
// INCLUDE extras conceded while the pair was together; balls = legal balls faced.
function computePartnerships(innings, nameById) {
  const parts = [];
  const fresh = () => ({ ids: [], names: {}, bat: {}, runs: 0, balls: 0 });
  let cur = fresh();
  const register = (id, name) => {
    if (!id || cur.ids.includes(id)) return;
    cur.ids.push(id);
    cur.names[id] = name || nameById[id] || 'batter';
    cur.bat[id] = { runs: 0, balls: 0 };
  };
  (innings.oversData || []).forEach((over) => {
    (over.balls || []).forEach((b) => {
      register(b.batterId, b.batter?.name);
      register(b.nonStrikerId, b.nonStriker?.name);
      const et = b.extraType;
      const legal = !NON_BALL_EXTRAS.includes(et);
      cur.runs += (b.runs || 0) + (b.extras || 0);
      if (legal) cur.balls += 1;
      if (b.batterId && cur.bat[b.batterId]) {
        if (!et || et === 'noBall') cur.bat[b.batterId].runs += b.runs;   // runs off the bat
        if (et !== 'wide' && et !== 'penalty' && et !== 'retired') cur.bat[b.batterId].balls += 1;
      }
      if (b.isWicket) { if (cur.ids.length) parts.push(cur); cur = fresh(); }
    });
  });
  if (cur.ids.length && (cur.runs > 0 || cur.balls > 0)) parts.push(cur);   // unbroken stand
  return parts;
}

// 2nd-innings chase math: runs still needed, balls left, required run rate, current
// run rate, and a naive win-read for the chasing side. Only meaningful once a target
// is set (innings 2). Returns null otherwise.
// An innings' name. Super Over innings are numbered from 101 (two per round);
// the second leg is a chase over one over, which computeChase handles too.
export function inningsName(inn, idx, long = false) {
  const n = inn?.inningNumber || idx + 1;
  if (n > 100) { const r = Math.ceil((n - 100) / 2); return `Super Over${r > 1 ? ` ${r}` : ''}`; }
  const ord = ['1st', '2nd', '3rd', '4th'][n - 1] || `${n}th`;
  return long ? `${ord} Innings` : ord;
}
const isSuperOverChase = (inn) => inn?.inningNumber > 100 && inn.inningNumber % 2 === 0;

function computeChase(innings, totalOvers, squadSize = 11) {
  if (!innings || !innings.targetScore || !(innings.inningNumber === 2 || isSuperOverChase(innings))) return null;
  // A Super Over chase is one over and two wickets.
  if (isSuperOverChase(innings)) { totalOvers = 1; squadSize = 3; }
  // Rain: the chase may have been cut to fewer overs than the match.
  else if (innings.oversLimit) totalOvers = innings.oversLimit;
  const target = innings.targetScore;
  const need = Math.max(0, target - innings.totalRuns);
  let legal = 0;
  (innings.oversData || []).forEach((over) => (over.balls || []).forEach((b) => {
    if (!NON_BALL_EXTRAS.includes(b.extraType)) legal += 1;
  }));
  const ballsBowled = legal;
  const ballsLeft = Math.max(0, (totalOvers || 20) * 6 - ballsBowled);
  const crr = ballsBowled > 0 ? (innings.totalRuns / (ballsBowled / 6)) : 0;
  const rrr = ballsLeft > 0 ? (need / (ballsLeft / 6)) : (need > 0 ? Infinity : 0);
  // One short of the XI, not ten. This app's squads run from 1 to 15 and local
  // cricket plays eight a side, where "6 wkts" left with 2 down is a lie that
  // also feeds the win bar.
  const wktsLeft = Math.max(0, Math.max(1, squadSize - 1) - innings.totalWickets);
  // Simple, honest win-read (not a model): pace + wickets in hand. Chasers' share.
  let chaseWin;
  if (need <= 0) chaseWin = 100;
  else if (ballsLeft === 0 || wktsLeft <= 0) chaseWin = 0;
  else {
    const paceGap = crr - rrr;                    // +ve → ahead of the rate
    const wktFactor = Math.min(1, wktsLeft / 7);  // full confidence with 7+ in hand
    chaseWin = Math.round(Math.max(2, Math.min(98, 50 + paceGap * 7 * wktFactor)));
  }
  return { target, need, ballsLeft, rrr, crr, wktsLeft, chaseWin, teamName: innings.battingTeam?.name || 'Chasing' };
}

// Short label for a ball in the over-by-over timeline. A wicket is written onto the
// delivery that took it ('wd+W', '2nb+W') — a run out can fall on any delivery, and
// the timeline has to show both halves.
function ballLabel(b) {
  const w = b.isWicket ? '+W' : '';
  if (b.extraType === 'wide') return `${b.extras > 1 ? b.extras : ''}wd${w}`;
  if (b.extraType === 'noBall') return `${b.runs > 0 ? b.runs : ''}nb${w}`;
  if (b.extraType === 'bye') return `${b.extras}b${w}`;
  if (b.extraType === 'legBye') return `${b.extras}lb${w}`;
  if (b.extraType === 'penalty') return 'P5';
  if (b.extraType === 'retired') return 'R';
  if (b.extraType === 'deadBall') return 'W';   // run out before the ball was bowled
  if (b.isWicket) return b.runs > 0 ? `${b.runs}+W` : 'W';
  return b.runs === 0 ? '•' : `${b.runs}`;
}

// One text commentary line for a single ball — this IS Live Commentary, not a
// second, private version of it. Until this fix, ScorecardScreen's own LIVE
// tab computed its own generic line locally ("Bowler to Batter, FOUR!") from
// raw runs and extraType, with no idea a shot had ever been recorded — the
// exact bug LiveMatchScreen had, just never migrated here when that one was
// fixed. The two screens read the SAME /scorecard response; one used the
// server's shot-aware `b.commentary`, the other quietly kept generating its
// own next to it. A cover drive to Cover read "Beautiful cover drive through
// the covers for four." on one screen and "Bowler to Kannan K, FOUR!" on the
// other, for the identical delivery.
//
// `ball.commentary` already covers dismissal detail (with the fielder's name)
// and dropped catches — see shotCommentary.js's wicket and `dropped` handling
// — so nothing here needs to rebuild that. The one line of local wording lost
// is the specific "runs out ... backing up" phrasing for a dead-ball run-out;
// that ball still carries isWicket+wicketType and reads as a normal run-out,
// which is a real dismissal correctly described, just without that one extra
// clause — an acceptable trade for not maintaining a second engine.
function ballCommentary(ball) {
  return ball.commentary || `${ball.runs} run${ball.runs === 1 ? '' : 's'}.`;
}

// What happened on the ball, in the words a commentary feed uses.
//
// The clause that comes straight after "Bowler to Batter," and before the
// description — SIX, FOUR, out, no run, 2 runs, wide. Cricket's own shorthand,
// which is why "no run" and not "0 runs".
function ballOutcome(ball) {
  if (ball.isWicket) return 'out';
  const et = ball.extraType;
  if (et === 'wide') return ball.extras > 1 ? `${ball.extras - 1} wide` : 'wide';
  if (et === 'noBall') return ball.runs ? `no ball, ${ball.runs} run${ball.runs === 1 ? '' : 's'}` : 'no ball';
  if (et === 'bye') return `${ball.extras} bye${ball.extras === 1 ? '' : 's'}`;
  if (et === 'legBye') return `${ball.extras} leg bye${ball.extras === 1 ? '' : 's'}`;
  if (isSix(ball)) return 'SIX';
  if (isBoundary(ball)) return 'FOUR';
  if (!ball.runs) return 'no run';
  return `${ball.runs} run${ball.runs === 1 ? '' : 's'}`;
}

// Ball-by-ball commentary for a whole innings, newest ball first.
//
// The feed reads the way a spectator follows a match: who bowled it to whom,
// what came of it, then the description — and the moments that are not a ball
// at all threaded in where they happened. A fifty, a new batter walking out and
// the dismissal line under a wicket are the three things a scorecard alone
// cannot tell you, and they are what makes a feed worth scrolling.
function buildCommentary(innings) {
  // An "End of over N" summary is threaded into the feed right after that over's
  // last ball, so each completed over's total/batsmen/bowler shows inline in the
  // ball-by-ball — no separate list needed.
  const overEndByNum = {};
  computeOverEndSummaries(innings).forEach((o) => { overEndByNum[o.over] = o; });

  // Running per-batter figures, walked forward with the innings, so a milestone
  // is detected at the ball that CROSSED it rather than worked out afterwards
  // from a total that has moved on.
  const tally = {};   // id -> { runs, balls, fours, sixes, name }
  const seen = new Set();
  let pendingWicket = false;

  const lines = [];
  (innings.oversData || []).forEach((over) => {
    let legalInOver = 0;
    (over.balls || []).forEach((ball, idx) => {
      const isLegal = !NON_BALL_EXTRAS.includes(ball.extraType);
      if (isLegal) legalInOver += 1;

      const batterName = ball.batter?.name || 'Batter';
      const bowlerName = ball.bowler?.name || over.bowler?.name || 'Bowler';
      const id = ball.batterId;

      // A batter facing their first ball after a wicket has just walked out.
      if (id && pendingWicket && !seen.has(id)) {
        lines.push({ type: 'crease', key: `${over.id}-${idx}-in`, text: `${batterName} comes to the crease` });
        pendingWicket = false;
      }
      if (id) seen.add(id);

      const before = id ? (tally[id]?.runs || 0) : 0;
      if (id) {
        const t = (tally[id] ||= { runs: 0, balls: 0, fours: 0, sixes: 0, name: batterName });
        t.name = batterName;
        if (isBallFaced(ball)) t.balls += 1;
        if (offTheBat(ball)) {
          t.runs += ball.runs;
          if (ball.runs === 4) t.fours += 1;
          if (ball.runs === 6) t.sixes += 1;
        }
      }

      lines.push({
        type: 'ball',
        key: `${over.id}-${idx}`,
        label: `${over.overNumber - 1}.${legalInOver}`,
        bowler: bowlerName,
        batter: batterName,
        outcome: ballOutcome(ball),
        text: ballCommentary(ball),
        isWicket: !!ball.isWicket,
        // Shared rule, not `!extraType`: a four off a no ball is the batter's
        // four, and the batting table above this already counted it as one.
        isBoundary: isBoundary(ball),
        isSix: isSix(ball),          // a six gets its own accent — it's the moment
        // The card line a dismissal gets on the scorecard, repeated under the
        // ball that caused it: how out, off whom, and for what.
        dismissal: ball.isWicket && ball.dismissedPlayerId
          ? (() => {
              const outId = ball.dismissedPlayerId;
              const t = tally[outId] || { runs: 0, balls: 0, fours: 0, sixes: 0, name: batterName };
              // wicketAssists is the field — the catcher, keeper or run-out
              // fielder, written by the scorer (ScoringScreen line 709). I had
              // guessed `fielderName`/`catcherName`, which do not exist, so
              // every dismissal here said "c fielder b …" and every run out
              // named nobody. The scorecard tab has always read the right field;
              // this now reads the same one.
              const how = formatDismissal(ball.wicketType, ball.wicketAssists, bowlerName, ball.directHit);
              const extras = [t.fours ? `4s-${t.fours}` : null, t.sixes ? `6s-${t.sixes}` : null].filter(Boolean).join(' ');
              return `${t.name} ${how} ${t.runs}(${t.balls})${extras ? ` [${extras}]` : ''}`;
            })()
          : null,
      });

      // Fifty and hundred, at the ball that got there. Checked after the runs
      // are added and against the total BEFORE them, so a boundary that takes
      // someone from 48 to 52 still raises the fifty.
      if (id) {
        const after = tally[id].runs;
        for (const mark of [100, 50]) {
          if (before < mark && after >= mark) {
            lines.push({
              type: 'milestone',
              key: `${over.id}-${idx}-m${mark}`,
              kind: mark === 100 ? 'hundred' : 'fifty',
              text: `${batterName} brings up ${mark === 100 ? 'a HUNDRED' : 'a FIFTY'} off ${tally[id].balls} ball${tally[id].balls === 1 ? '' : 's'}`,
            });
            break;   // one line, not two, on the ball that passes both
          }
        }
      }

      if (ball.isWicket) pendingWicket = true;
    });
    const oe = overEndByNum[over.overNumber];
    if (oe) lines.push({ type: 'overend', key: `oe-${over.overNumber}`, data: oe });
  });
  return lines.reverse();
}

// Highlights: wickets, fifties/hundreds, 5-wicket hauls and hat-tricks, across the
// whole match — newest first. Hat-trick/5-for logic mirrors the live toast detector
// in ScoringScreen: only a bowler-credited wicket (not run-out/retired) extends a
// bowler's streak; any other legal, non-wicket ball resets it; wides/no-balls and
// non-credited wickets leave the streak untouched.
// Notable moments grouped BY INNINGS. Each group is the innings' events
// (boundaries, milestones, wickets, hat-tricks, five-fors) newest-first.
function computeHighlights(match) {
  const groups = [];
  (match.innings || []).forEach((innings, inningIdx) => {
    const inningsLabel = inningsName(innings, inningIdx, true);
    const teamName = innings.battingTeam?.name || '';
    const items = [];
    const batterRuns = {};
    const bowlerWkts = {};
    let streakBowlerId = null, streakCount = 0;
    (innings.oversData || []).forEach((over) => {
      let legalInOver = 0;
      (over.balls || []).forEach((ball) => {
        const bowlerId = ball.bowlerId || over.bowlerId;   // per-delivery bowler
        const bowlerName = ball.bowler?.name || over.bowler?.name || 'Bowler';
        const et = ball.extraType;
        const isLegal = !NON_BALL_EXTRAS.includes(et);
        if (isLegal) legalInOver += 1;
        const label = `${over.overNumber - 1}.${legalInOver}`;
        const batterName = ball.batter?.name || 'Batter';
        const offBat = !et || et === 'noBall';   // runs credited to the bat

        // Boundaries — a four or six off the bat. The sentence is the same
        // ball.commentary every other tab reads; only the list entry (icon,
        // key, "this is a highlight") is this tab's own. Used to build its own
        // "SIX! <batter> clears the rope" here — shot-blind, and a second
        // wording of exactly what commentaryFor() already says for this ball.
        if (ball.batterId && offBat && !ball.isWicket) {
          if (ball.runs === 6) items.push({ key: `${ball.id}-6`, inningsLabel, label, icon: 'fire', kind: 'six', text: ball.commentary || `${batterName} hits six.` });
          else if (ball.runs === 4) items.push({ key: `${ball.id}-4`, inningsLabel, label, icon: 'cricket', kind: 'four', text: ball.commentary || `${batterName} hits four.` });
        }

        // A chance put down. It reaches the ball-by-ball commentary already, but
        // Highlights is the tab a spectator actually scans — and a drop is a
        // highlight in the truest sense: it is the moment a match turned, told
        // by what did NOT happen. Rare enough not to crowd the list (four in
        // this database's 1,892 balls).
        //
        // commentaryFor() already appends the drop as a clause on the ball's
        // own sentence ("... for four. Put down by X — a tough chance."), so
        // reusing it here means this list stops maintaining its own separate
        // "DROPPED! X puts down..." wording for the same fact.
        if (ball.droppedBy) {
          items.push({
            key: `${ball.id}-drop`, inningsLabel, label, icon: 'hand-back-right-off-outline', kind: 'drop',
            text: ball.commentary || `Dropped by ${ball.droppedBy}.`,
          });
        }

        // Batter milestone — runs off the bat only, same rule as computeBatting.
        if (ball.batterId && offBat) {
          const before = batterRuns[ball.batterId] || 0;
          const after = before + ball.runs;
          batterRuns[ball.batterId] = after;
          if (before < 100 && after >= 100) {
            items.push({ key: `${over.id}-${ball.batterId}-100`, inningsLabel, label, icon: 'trophy', kind: 'milestone', text: `HUNDRED! ${batterName} brings up the century` });
          } else if (before < 50 && after >= 50) {
            items.push({ key: `${over.id}-${ball.batterId}-50`, inningsLabel, label, icon: 'star', kind: 'milestone', text: `FIFTY! ${batterName} reaches 50` });
          }
        }

        if (ball.isWicket) {
          // Was its own formatDismissal() call, independently wording the same
          // dismissal commentaryFor() already describes (with the same fielder
          // detail) for the ball-by-ball feed. The WICKET! shout is redundant
          // on top of it too — every commentaryFor() wicket line already
          // announces itself ("Bowled him!", "Given!", "Run out!"...), and the
          // icon carries the at-a-glance signal a text prefix doesn't need to.
          items.push({ key: `${over.id}-${ball.batterId}-w`, inningsLabel, label, icon: 'alert-octagon', kind: 'wicket', text: ball.commentary || `${batterName} is out.` });
          const bowlerCredited = isBowlerWicket(ball.wicketType);
          if (bowlerCredited) {
            streakCount = streakBowlerId === bowlerId ? streakCount + 1 : 1;
            streakBowlerId = bowlerId;
            bowlerWkts[bowlerId] = (bowlerWkts[bowlerId] || 0) + 1;
            if (streakCount === 3) items.push({ key: `${over.id}-${bowlerId}-hat`, inningsLabel, label, icon: 'cricket', kind: 'milestone', text: `HAT-TRICK! ${bowlerName} takes three wickets in a row` });
            if (bowlerWkts[bowlerId] === 5) items.push({ key: `${over.id}-${bowlerId}-5w`, inningsLabel, label, icon: 'cricket', kind: 'milestone', text: `FIVE-WICKET HAUL! ${bowlerName} completes a five-for` });
          }
        } else if (isLegal) {
          streakCount = 0; streakBowlerId = null;   // a non-wicket legal ball breaks the streak
        }
      });
    });
    if (items.length) groups.push({ label: inningsLabel, teamName, items: items.reverse() });
  });
  return groups;
}

// Cumulative team score at each over boundary — the points a worm/Manhattan
// graph plots. Starts at (0, 0) so the line always begins at the origin.
function cumulativePoints(innings) {
  const points = [{ over: 0, runs: 0 }];
  let cum = 0;
  [...(innings.oversData || [])].sort((a, b) => a.overNumber - b.overNumber).forEach((over) => {
    cum += (over.runs || 0) + (over.extras || 0);
    points.push({ over: over.overNumber, runs: cum });
  });
  return points;
}

// Run-rate "worm" graph — cumulative score per over, both innings overlaid so you
// can see at a glance who was ahead of the required pace at any point.
function WormChart({ innings1, innings2, totalOvers }) {const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);
  const p1 = innings1 ? cumulativePoints(innings1) : [];
  const p2 = innings2 ? cumulativePoints(innings2) : [];
  if (p1.length < 2 && p2.length < 2) return null;   // nothing bowled yet

  const W = 320, H = 130, PAD = 14;
  const maxOver = Math.max(totalOvers || 0, p1[p1.length - 1]?.over || 0, p2[p2.length - 1]?.over || 0, 1);
  const maxRuns = Math.max(p1[p1.length - 1]?.runs || 0, p2[p2.length - 1]?.runs || 0, 10);
  const X = (o) => PAD + (o / maxOver) * (W - PAD * 2);
  const Y = (r) => H - PAD - (r / maxRuns) * (H - PAD * 2);
  const pathFor = (pts) => pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${X(p.over).toFixed(1)} ${Y(p.runs).toFixed(1)}`).join(' ');

  return (
    <View style={styles.wormCard}>
      <Text style={styles.wormTitle}>RUN RATE</Text>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        <Line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} stroke={DS.line} strokeWidth={1} />
        {p1.length > 1 && <Path d={pathFor(p1)} stroke={DS.lime} strokeWidth={2.5} fill="none" />}
        {p2.length > 1 && <Path d={pathFor(p2)} stroke={DS.coral} strokeWidth={2.5} fill="none" />}
        {p1.length > 0 && <Circle cx={X(p1[p1.length - 1].over)} cy={Y(p1[p1.length - 1].runs)} r={3.5} fill={DS.lime} />}
        {p2.length > 0 && <Circle cx={X(p2[p2.length - 1].over)} cy={Y(p2[p2.length - 1].runs)} r={3.5} fill={DS.coral} />}
      </Svg>
      <View style={styles.wormLegendRow}>
        {innings1 &&
          <View style={styles.wormLegendItem}>
            <View style={[styles.wormDot, { backgroundColor: DS.lime }]} />
            <Text style={styles.wormLegendText} numberOfLines={1}>{fitTeamName(innings1.battingTeam, 14) || 'Team 1'} · {innings1.totalRuns}/{innings1.totalWickets}</Text>
          </View>
        }
        {innings2 &&
          <View style={styles.wormLegendItem}>
            <View style={[styles.wormDot, { backgroundColor: DS.coral }]} />
            <Text style={styles.wormLegendText} numberOfLines={1}>{fitTeamName(innings2.battingTeam, 14) || 'Team 2'} · {innings2.totalRuns}/{innings2.totalWickets}</Text>
          </View>
        }
      </View>
    </View>
  );
}

// Runs and wickets in each over, from the Over rows the worm already reads.
function perOver(innings) {
  const by = {};
  (innings?.oversData || []).forEach((o) => {
    by[o.overNumber] = { runs: (o.runs || 0) + (o.extras || 0), wickets: o.wickets || 0 };
  });
  return by;
}

// Manhattan — runs scored in each over as bars, both innings side by side, a
// dot above a bar for every wicket that fell in it. The worm shows who was
// ahead; this shows where the runs (and the collapses) came.
function ManhattanChart({ innings1, innings2, totalOvers }) {const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);
  const a = perOver(innings1), b = perOver(innings2);
  const overNums = [...Object.keys(a), ...Object.keys(b)].map(Number);
  if (!overNums.length) return null;   // nothing bowled yet

  const W = 320, H = 150, PADL = 22, PADR = 6, TOP = 16, BOTTOM = 18;
  const overs = Math.max(totalOvers || 0, ...overNums, 1);
  const maxRuns = Math.max(6, ...[...Object.values(a), ...Object.values(b)].map((o) => o.runs));
  // A round top for the axis: 6, 12, 18 … so the gridline labels read naturally.
  const yMax = Math.ceil(maxRuns / 6) * 6;
  const slot = (W - PADL - PADR) / overs;
  const two = !!innings2;
  const barW = Math.max(1.5, Math.min(10, (slot * (two ? 0.42 : 0.7))));
  const plotH = H - TOP - BOTTOM;
  const Y = (r) => H - BOTTOM - (r / yMax) * plotH;
  const dotR = Math.max(1.6, Math.min(3, barW / 2));
  // Label every over when they fit, else every 5th.
  const labelEvery = overs <= 10 ? 1 : 5;

  const bars = (data, color, offset) => Object.entries(data).map(([n, o]) => {
    const x = PADL + (Number(n) - 1) * slot + slot / 2 + offset - barW / 2;
    const y = Y(o.runs);
    return (
      <React.Fragment key={`${color}-${n}`}>
        {o.runs > 0 && <Rect x={x} y={y} width={barW} height={H - BOTTOM - y} rx={Math.min(2, barW / 2)} fill={color} />}
        {Array.from({ length: o.wickets }).map((_, k) => (
          <Circle key={k} cx={x + barW / 2} cy={y - dotR - 2 - k * (dotR * 2 + 1.5)} r={dotR} fill={DS.textPrimary} />
        ))}
      </React.Fragment>
    );
  });

  return (
    <View style={styles.wormCard}>
      <Text style={styles.wormTitle}>RUNS PER OVER</Text>
      <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
        {[yMax / 2, yMax].map((v) => (
          <React.Fragment key={v}>
            <Line x1={PADL} y1={Y(v)} x2={W - PADR} y2={Y(v)} stroke={DS.line} strokeWidth={0.5} strokeDasharray="3 3" />
            <SvgText x={PADL - 4} y={Y(v) + 3} fontSize={8} fill={DS.textMuted} textAnchor="end">{v}</SvgText>
          </React.Fragment>
        ))}
        <Line x1={PADL} y1={H - BOTTOM} x2={W - PADR} y2={H - BOTTOM} stroke={DS.line} strokeWidth={1} />
        {bars(a, DS.lime, two ? -barW / 2 - 0.5 : 0)}
        {two && bars(b, DS.coral, barW / 2 + 0.5)}
        {Array.from({ length: overs }, (_, i) => i + 1)
          .filter((n) => n === 1 || n % labelEvery === 0)
          .map((n) => (
            <SvgText key={n} x={PADL + (n - 1) * slot + slot / 2} y={H - 5} fontSize={8} fill={DS.textMuted} textAnchor="middle">{n}</SvgText>
          ))}
      </Svg>
      <View style={styles.wormLegendRow}>
        {innings1 &&
          <View style={styles.wormLegendItem}>
            <View style={[styles.wormDot, { backgroundColor: DS.lime }]} />
            <Text style={styles.wormLegendText} numberOfLines={1}>{fitTeamName(innings1.battingTeam, 18) || 'Team 1'}</Text>
          </View>
        }
        {innings2 &&
          <View style={styles.wormLegendItem}>
            <View style={[styles.wormDot, { backgroundColor: DS.coral }]} />
            <Text style={styles.wormLegendText} numberOfLines={1}>{fitTeamName(innings2.battingTeam, 18) || 'Team 2'}</Text>
          </View>
        }
        <View style={styles.wormLegendItem}>
          <View style={[styles.wormDot, { backgroundColor: DS.textPrimary, width: 6, height: 6 }]} />
          <Text style={styles.wormLegendText}>Wicket</Text>
        </View>
      </View>
    </View>
  );
}

function TableHeader({ cols }) {const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.tableHeader}>
      {cols.map((c, i) =>
      <Text key={i} numberOfLines={1} style={[styles.cell, i === 0 ? styles.nameCol : styles.numCol, styles.headerCell]}>{c}</Text>
      )}
    </View>);

}

// ── SCORECARD tab: batting + bowling tables, extras, fall of wickets ──────────
function InningsScorecard({ innings, index, squads, totalOvers, expanded = true, collapsible = false, onToggle, onPlayer }) {const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);
  const battingXI = (squads || [])
    .filter((s) => s.teamId === innings.battingTeamId)
    .map((s) => ({ id: s.playerId, name: s.player?.name || 'Unknown' }));
  const nameById = Object.fromEntries((squads || []).map((s) => [s.playerId, s.player?.name || 'batter']));
  const avatarById = Object.fromEntries((squads || []).map((s) => [s.playerId, s.player?.user?.avatarUrl || null]));
  const { batted, yetToBat } = computeBatting(innings, battingXI);
  const bowlers = computeBowling(innings);
  const extras = computeExtras(innings);
  const fow = computeFOW(innings, nameById);
  const powerplay = computePowerplay(innings, totalOvers);
  const partnerships = computePartnerships(innings, nameById);
  const label = inningsName(innings, index);

  const Header = collapsible ? TouchableOpacity : View;

  return (
    <View style={styles.inningsCard}>
      {/* Team header — the whole banner toggles when there's more than one innings to compare */}
      <Header activeOpacity={0.7} onPress={collapsible ? onToggle : undefined}>
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionHeaderLeft}>
            <View style={styles.inningsIndicator} />
            <Text style={styles.sectionHeaderText}>
              {(innings.battingTeam?.name || 'TEAM').toUpperCase()}
            </Text>
          </View>
          <Text style={styles.inningsLabel}>{innings?.inningNumber > 100 ? label : `${label} Innings`}</Text>
        </View>

        <View style={styles.inningsScoreBanner}>
          <Text style={styles.inningsScore}>{innings.totalRuns}/{innings.totalWickets}</Text>
          <Text style={styles.inningsOvers}>({inningsOvers(innings)} ov)</Text>
          {collapsible &&
            <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={DS.textMuted} style={{ marginLeft: 'auto' }} />
          }
        </View>
        {/* Rain: say what this innings was actually up against. */}
        {(innings.oversLimit || innings.revisedBy) && (
          <Text style={styles.rainNote}>
            {innings.revisedBy && innings.targetScore
              ? `Target revised to ${innings.targetScore}${innings.oversLimit ? ` from ${innings.oversLimit} over${innings.oversLimit === 1 ? '' : 's'}` : ''} (${innings.revisedBy})`
              : `Reduced to ${innings.oversLimit} over${innings.oversLimit === 1 ? '' : 's'} (rain)`}
          </Text>
        )}
      </Header>

      {expanded &&
        <>
          <TableHeader cols={['BATTER', 'R', 'B', '4s', '6s', 'SR']} />
          {batted.map((b, i) =>
          // Tapping a name opens that player's profile — the same board Rankings
          // opens. A scorecard is mostly a list of people, and every one of them
          // was previously a dead end.
          <TouchableOpacity accessibilityRole="button"
            key={i}
            style={[styles.tableRow, i % 2 === 0 && styles.tableRowAlt]}
            onPress={() => b.id && onPlayer?.({ id: b.id, name: b.name })}
            disabled={!b.id || !onPlayer}
            activeOpacity={0.7}>
              <View style={[styles.cell, styles.nameCol, styles.nameCell]}>
                <PlayerAvatar name={b.name} avatarUrl={avatarById[b.id]} size={20} style={styles.rowAvatar} />
                <View style={{ flex: 1 }}>
                  <View style={styles.batterNameRow}>
                    <Text style={[styles.batterName, { flexShrink: 1 }]} numberOfLines={2}>{b.name}</Text>
                    {!b.out && b.id === innings.strikerId &&
                      <Icon name="star" size={11} color={DS.lime} style={{ marginLeft: 3 }} />}
                  </View>
                  <Text style={b.out ? styles.howOut : styles.notOut} numberOfLines={2}>{b.out ? b.howOut : 'not out'}</Text>
                </View>
              </View>
              <Text style={[styles.cell, styles.numCol, b.runs >= 50 && styles.highlight]}>{b.runs}</Text>
              <Text style={[styles.cell, styles.numCol]}>{b.balls}</Text>
              <Text style={[styles.cell, styles.numCol]}>{b.fours}</Text>
              <Text style={[styles.cell, styles.numCol]}>{b.sixes}</Text>
              <Text style={[styles.cell, styles.numCol]}>
                {b.balls > 0 ? (b.runs / b.balls * 100).toFixed(0) : '0'}
              </Text>
            </TouchableOpacity>
          )}
          {/* Extras + Total */}
          <View style={styles.extrasRow}>
            <Text style={styles.extrasLabel}>Extras</Text>
            <Text style={styles.extrasDetail}>
              (b {extras.byes}, lb {extras.legByes}, w {extras.wides}, nb {extras.noBalls}{extras.penalty ? `, p ${extras.penalty}` : ''})
            </Text>
            <Text style={styles.extrasVal}>{extras.total}</Text>
          </View>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>TOTAL</Text>
            <Text style={styles.totalDetail}>({inningsOvers(innings)} ov)</Text>
            <Text style={styles.totalVal}>{innings.totalRuns}/{innings.totalWickets}</Text>
          </View>

          {yetToBat.length > 0 &&
            <View style={styles.yetToBatRow}>
              <Text style={styles.yetToBatLabel}>Yet to bat: </Text>
              <Text style={styles.yetToBatNames}>{yetToBat.join(', ')}</Text>
            </View>
          }

          {fow.length > 0 &&
            <View style={styles.fowBox}>
              <Text style={styles.fowTitle}>FALL OF WICKETS</Text>
              <Text style={styles.fowText}>
                {fow.map((f) => `${f.score}-${f.wkt} (${f.name}, ${f.over})`).join('   ')}
              </Text>
            </View>
          }

          {/* Bowling section */}
          <View style={[styles.sectionHeaderRow, { marginTop: 18 }]}>
            <View style={styles.sectionHeaderLeft}>
              <View style={[styles.inningsIndicator, { backgroundColor: DS.coral }]} />
              <Text style={styles.sectionHeaderText}>
                {(innings.bowlingTeam?.name || 'TEAM').toUpperCase()} BOWLING
              </Text>
            </View>
          </View>

          <TableHeader cols={['BOWLER', 'O', 'M', 'R', 'W', 'Econ']} />
          {bowlers.map((b, i) =>
          <TouchableOpacity accessibilityRole="button"
            key={i}
            style={[styles.tableRow, i % 2 === 0 && styles.tableRowAlt]}
            onPress={() => b.id && onPlayer?.({ id: b.id, name: b.name })}
            disabled={!b.id || !onPlayer}
            activeOpacity={0.7}>
              <View style={[styles.cell, styles.nameCol, styles.nameCell]}>
                <PlayerAvatar name={b.name} avatarUrl={avatarById[b.id]} size={20} style={styles.rowAvatar} />
                <Text style={[styles.bowlerName, { flex: 1 }]} numberOfLines={2}>{b.name}</Text>
              </View>
              <Text style={[styles.cell, styles.numCol]}>{b.overs}</Text>
              <Text style={[styles.cell, styles.numCol]}>{b.maidens}</Text>
              <Text style={[styles.cell, styles.numCol]}>{b.runs}</Text>
              <Text style={[styles.cell, styles.numCol, b.wickets >= 3 && styles.highlight]}>{b.wickets}</Text>
              <Text style={[styles.cell, styles.numCol]}>{b.economy}</Text>
            </TouchableOpacity>
          )}

          {/* Powerplay */}
          {powerplay &&
            <>
              <View style={styles.subHeaderRow}>
                <Text style={styles.subHeaderText}>POWERPLAY</Text>
                <View style={styles.subHeaderCols}>
                  <Text style={styles.ppColLabel}>Overs</Text>
                  <Text style={styles.ppColLabel}>Runs</Text>
                </View>
              </View>
              <View style={styles.ppRow}>
                <Text style={styles.ppLabel}>{powerplay.label}</Text>
                <View style={styles.subHeaderCols}>
                  <Text style={styles.ppOvers}>{powerplay.overs}</Text>
                  <Text style={styles.ppRuns}>{powerplay.runs}{powerplay.wkts ? `/${powerplay.wkts}` : ''}</Text>
                </View>
              </View>
            </>
          }

          {/* Partnerships */}
          {partnerships.length > 0 &&
            <>
              <View style={styles.subHeaderRow}>
                <Text style={styles.subHeaderText}>PARTNERSHIPS</Text>
              </View>
              {partnerships.map((p, i) => {
                const a = p.ids[0], b = p.ids[1];
                const fig = (id) => id ? `${p.bat[id].runs}(${p.bat[id].balls})` : '';
                return (
                  <View key={i} style={[styles.pnrRow, i % 2 === 0 && styles.tableRowAlt]}>
                    <View style={styles.pnrSide}>
                      <Text style={styles.pnrName} numberOfLines={1}>{a ? shortPersonName(p.names[a], 14) : '—'}</Text>
                      <Text style={styles.pnrFig}>{fig(a)}</Text>
                    </View>
                    <View style={styles.pnrMid}>
                      <Text style={styles.pnrTotal}>{p.runs}({p.balls})</Text>
                    </View>
                    <View style={[styles.pnrSide, { justifyContent: 'flex-end' }]}>
                      <Text style={styles.pnrFig}>{fig(b)}</Text>
                      <Text style={[styles.pnrName, { textAlign: 'right' }]} numberOfLines={1}>{b ? shortPersonName(p.names[b], 14) : 'not out'}</Text>
                    </View>
                  </View>
                );
              })}
            </>
          }

        </>
      }
    </View>);

}

// ── OVERS tab: every over as a row of colour-coded ball chips ─────────────────
function InningsOvers({ innings }) {const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);
  const CKo = cricketColors(DS);
  const overs = [...(innings.oversData || [])].sort((a, b) => a.overNumber - b.overNumber);
  if (!overs.length) {
    return <Text style={styles.emptyTabText}>No overs bowled yet.</Text>;
  }
  // Bowlers who bowled this over, in order, with their delivery counts — so a
  // shared over lists both (e.g. "Bumrah – 2 balls · Siraj – 4 balls").
  const overBowlers = (ov) => {
    const seq = [], idx = {};
    (ov.balls || []).forEach((b) => {
      const id = b.bowlerId || ov.bowlerId;
      if (id == null) return;
      if (!(id in idx)) { idx[id] = seq.length; seq.push({ id, name: b.bowler?.name || ov.bowler?.name || 'Bowler', balls: 0 }); }
      seq[idx[id]].balls += 1;
    });
    return seq;
  };
  return (
    <View style={styles.inningsCard}>
      {overs.map((ov) => {
        const bwl = overBowlers(ov);
        const shared = bwl.length > 1;
        return (
        <View key={ov.id} style={styles.overBlock}>
          <View style={styles.overBlockHead}>
            <Text style={styles.overLineNum}>Over {ov.overNumber}</Text>
            {!shared && bwl[0] && <Text style={styles.overBowlerSingle} numberOfLines={1}>{bwl[0].name}</Text>}
            <Text style={styles.overBlockRuns}>{ov.runs + ov.extras} run{(ov.runs + ov.extras) !== 1 ? 's' : ''}</Text>
          </View>
          {shared &&
            <View style={styles.overShared}>
              {bwl.map((x) => (
                <Text key={x.id} style={styles.overSharedItem}>• {x.name} – {x.balls} ball{x.balls !== 1 ? 's' : ''}</Text>
              ))}
            </View>
          }
          <View style={styles.overLineBalls}>
            {(ov.balls || []).map((b, i) => {
              const lbl = ballLabel(b);
              // Same split as the LIVE strip — this is the OVERS tab and reads
              // the same way. Shared rules, not `!extraType`: a four off a no
              // ball is still the batter's four.
              const isW = b.isWicket, six = isSix(b), four = !six && isBoundary(b);
              const isExtra = ['wide', 'noBall', 'bye', 'legBye', 'penalty'].includes(b.extraType);
              return (
                <View key={i} style={[styles.ballChip,
                  isExtra && styles.ballChipExtra,
                  isW && { backgroundColor: CKo.wicket },
                  four && { backgroundColor: CKo.four },
                  six && { backgroundColor: CKo.six }]}>
                  <Text style={[styles.ballChipText, (isW || four || six) && { color: DS.bg }]}>{lbl}</Text>
                </View>
              );
            })}
          </View>
        </View>
        );
      })}
    </View>
  );
}

const summaryInitials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';

// A player's one-line stat summary from their MVP breakdown (bat/bowl/field lines).
function summaryStatLine(p) {
  const bits = [];
  if (p.batLine) bits.push(p.batLine);
  if (p.bowlLine) bits.push(p.bowlLine);
  if (p.fieldCount) bits.push(`${p.fieldCount} ${p.fieldCount === 1 ? 'catch/RO' : 'catches/ROs'}`);
  return bits.join('  ·  ');
}

// ── SUMMARY tab (completed matches only): Player of the Match, Fighter, Best
// Batter/Bowler/Fielder, and the full MVP-ranked order — computed server-side
// from the same MVP algorithm the scorer's post-match awards popup uses.
function SummaryTab({ matchId, match, onPlayer, onTeam }) {const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);
  const [loading, setLoading] = useState(true);
  const [awards, setAwards] = useState(null);
  const [awardsFailed, setAwardsFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [intel, setIntel] = useState(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    legendsApi.getMatchAwards(matchId).then((res) => {
      if (!alive) return;
      // "Awards not available" covered a failed request too; now it says so.
      setAwardsFailed(!res.success);
      if (res.success) setAwards(res.data?.awards || null);
    }).finally(() => { if (alive) setLoading(false); });
    // Where the runs went, for matches that recorded it. Its own request rather
    // than part of the awards call, and its own failure: a match with no shots
    // must still show its awards, and a shot fetch that fails must not take the
    // overview down with it.
    legendsApi.getMatchIntelligence(matchId).then((res) => {
      if (alive && res.success && res.shots?.length) setIntel(res);
    }).catch(() => {});
    return () => { alive = false; };
  }, [matchId, reload]);

  // Awards arrive from the MVP algorithm as NAMES — no ids — so everything this
  // tab wants to know about a player (their photo, and whether their profile can
  // be opened) has to be looked up against the squad records, which are the only
  // place a name and an id sit together.
  const squadByName = React.useMemo(() => {
    const map = {};
    (match?.squads || []).forEach((s) => { if (s.player?.name && !map[s.player.name]) map[s.player.name] = s.player; });
    return map;
  }, [match]);
  const avatarFor = (name) => squadByName[name]?.user?.avatarUrl || null;

  // Touch props for an award/MVP row. The award itself carries `playerId` for
  // anyone who was in a squad; the name lookup is the fallback. Off-squad
  // fielders have neither — the MVP algorithm keys them on "name:…" precisely
  // because there is no account behind them — so their row stays inert instead
  // of pushing a profile screen with an undefined id and spinning forever.
  const playerTap = (award) => {
    const pl = squadByName[award?.name];
    const id = award?.playerId || pl?.id;
    if (!id) return { disabled: true, activeOpacity: 1 };
    return {
      activeOpacity: 0.85,
      onPress: () => onPlayer?.({
        id,
        name: award?.name || pl?.name,
        team: award?.teamName || null,
        avatarUrl: pl?.user?.avatarUrl || null,
      }),
    };
  };
  const teamTap = (team) => (team?.id
    ? { activeOpacity: 0.85, onPress: () => onTeam?.(team) }
    : { disabled: true, activeOpacity: 1 });

  if (loading) return <Skeleton.List rows={3} card avatar={44} />;

  // Built once and threaded through EVERY return below, including the two
  // "no awards" ones. A match can be fully tracked and still have no award data
  // — awards need a completed match the MVP algorithm could read — and dropping
  // the wagon wheel out of those branches would hide the whole feature behind
  // an unrelated failure.
  // ONE BOARD PER INNINGS, not one for the match. A single wheel carrying both
  // innings is two teams' batting drawn on top of each other, and its "scoring
  // areas" belong to neither of them. Falls back to a combined board only if the
  // per-innings breakdown is missing (an older API build).
  const shotSection = intel ? (
    (intel.byInnings?.length ? intel.byInnings : [null]).map((inn, i) => (
      <ShotBoard
        key={inn?.id || `all-${i}`}
        shots={inn ? intel.shots.filter((s) => s.inningId === inn.id) : intel.shots}
        summary={inn ? inn.summary : intel.summary}
        title="BALL INTELLIGENCE"
        subtitle={inn ? `${inn.battingTeam || `Innings ${inn.number}`} — where the runs went` : 'Where the runs went'}
      />
    ))
  ) : null;

  if (!awards) {
    return (
      <View style={{ gap: 12 }}>
        {shotSection}
        {awardsFailed
          ? <EmptyState compact icon="cloud-off-outline" title="Couldn't load the awards"
              action={{ label: 'Try again', icon: 'refresh', onPress: () => setReload((n) => n + 1) }} />
          : <EmptyState compact icon="trophy-outline" title="No awards for this match"
              subtitle="Awards are worked out once a match is completed." />}
      </View>
    );
  }

  // Abandoned / no result: nothing was decided, so nothing is awarded — the
  // score and everyone's points still show. Older matches were saved with
  // awards anyway, so it's decided here from the result as well as server-side.
  const noResult = /no result|abandon/i.test(String(match?.result || ''));
  const motm = noResult ? null : awards.manOfMatch;
  const fighter = noResult ? null : awards.fighter;
  const awardRows = noResult ? [] : [
    fighter && { key: 'fighter', label: 'Fighter of the Match', icon: 'arm-flex', color: DS.warn || DS.coral, p: fighter },
    awards.bestBatter && { key: 'bat', label: 'Best Batter', icon: 'cricket', color: DS.blue, p: awards.bestBatter },
    awards.bestBowler && { key: 'bowl', label: 'Best Bowler', icon: 'bowling', color: DS.success || DS.lime, p: awards.bestBowler },
    awards.bestFielder && { key: 'field', label: 'Best Fielder', icon: 'hand-back-right', color: DS.lime, p: awards.bestFielder },
  ].filter(Boolean);
  const mvpOrder = awards.mvp || [];
  const t1 = match?.team1?.name || 'Team 1';
  const t2 = match?.team2?.name || 'Team 2';

  if (!noResult && !motm && awardRows.length === 0) {
    return (
      <View style={{ gap: 12 }}>
        {shotSection}
        <Text style={styles.emptyTabText}>No award data for this match.</Text>
      </View>
    );
  }

  return (
    <View style={{ gap: 12 }}>
      {/* Match summary — both teams' scores/overs + result. */}
      <View style={styles.summaryMatchCard}>
        <TouchableOpacity accessibilityRole="button" style={styles.summaryTeamLine} {...teamTap(match?.team1)}>
          <HexAvatar size={30} color={DS.lime}><Text style={styles.summaryTeamInit}>{t1[0]}</Text></HexAvatar>
          <Text style={styles.summaryTeamNm} numberOfLines={2}>{t1}</Text>
          <Text style={styles.summaryTeamSc}>{match?.score1 || '—'}</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" style={styles.summaryTeamLine} {...teamTap(match?.team2)}>
          <HexAvatar size={30} color={DS.blue}><Text style={styles.summaryTeamInit}>{t2[0]}</Text></HexAvatar>
          <Text style={styles.summaryTeamNm} numberOfLines={2}>{t2}</Text>
          <Text style={[styles.summaryTeamSc, { color: DS.blue }]}>{match?.score2 || '—'}</Text>
        </TouchableOpacity>
        {!!match?.result &&
          <View style={styles.summaryResultBanner}>
            <Icon name="trophy-variant" size={15} color={DS.lime} />
            <Text style={styles.summaryResultTxt} numberOfLines={2}>{match.result}</Text>
          </View>
        }
      </View>

      {noResult &&
        <Text style={styles.emptyTabText}>No awards for an abandoned match.</Text>
      }

      {motm &&
        <View style={styles.summaryHero}>
          <View style={styles.summaryHeroBadge}>
            <Icon name="trophy-variant" size={13} color={DS.onLime} />
            <Text style={styles.summaryHeroBadgeTxt}>PLAYER OF THE MATCH</Text>
          </View>
          <TouchableOpacity accessibilityRole="button" style={styles.summaryHeroRow} {...playerTap(motm)}>
            {/* Big profile pic */}
            <HexAvatar round size={72} color={DS.lime} uri={avatarFor(motm.name)}><Text style={styles.summaryHeroInit}>{summaryInitials(motm.name)}</Text></HexAvatar>
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={styles.summaryHeroName} numberOfLines={1}>{motm.name}</Text>
              <Text style={styles.summaryHeroTeam} numberOfLines={1}>{motm.teamName}</Text>
              {!!summaryStatLine(motm) && <Text style={styles.summaryHeroStat} numberOfLines={1}>{summaryStatLine(motm)}</Text>}
            </View>
            <View style={styles.summaryMvpPill}>
              <Text style={styles.summaryMvpVal}>{motm.total}</Text>
              <Text style={styles.summaryMvpLbl}>MVP</Text>
            </View>
          </TouchableOpacity>
        </View>
      }

      {/* Fighter + Best Batter/Bowler/Fielder — smaller profile pic than the MotM */}
      {awardRows.map(({ key, label, icon, color, p }) => (
        <TouchableOpacity accessibilityRole="button" key={key} style={[styles.summaryAwardRow, key === 'fighter' && { borderColor: color + '55' }]} {...playerTap(p)}>
          <HexAvatar round size={46} color={color} uri={avatarFor(p.name)}><Text style={styles.summaryAwardInit}>{summaryInitials(p.name)}</Text></HexAvatar>
          <View style={{ flex: 1 }}>
            <View style={styles.summaryAwardLabelRow}>
              <Icon name={icon} size={12} color={color} />
              <Text style={styles.summaryAwardLabel}>{label.toUpperCase()}</Text>
            </View>
            <Text style={styles.summaryAwardName} numberOfLines={1}>{p.name} <Text style={styles.summaryAwardTeam}>· {p.teamName}</Text></Text>
            {!!summaryStatLine(p) && <Text style={styles.summaryAwardStat} numberOfLines={1}>{summaryStatLine(p)}</Text>}
          </View>
          <Text style={styles.summaryAwardMvp}>{p.total}</Text>
        </TouchableOpacity>
      ))}

      {mvpOrder.length > 0 &&
        <View style={styles.inningsCard}>
          <View style={styles.sectionHeaderRow}>
            <View style={styles.sectionHeaderLeft}>
              <View style={styles.inningsIndicator} />
              <Text style={styles.sectionHeaderText}>MVP</Text>
            </View>
          </View>
          {/* Batting + bowling + fielding, then the total they add up to. Without
              the split a player's number is unaccountable — you can't see whether
              20 points came off the bat, with the ball, or in the field. Written on
              one line rather than as columns: four numeric columns leave nothing
              for a name on a phone. */}
          {mvpOrder.map((p, i) => (
            <TouchableOpacity accessibilityRole="button" key={i} style={[styles.mvpRankRow, i === 0 && { borderTopWidth: 0 }]} {...playerTap(p)}>
              <Text style={styles.mvpRank}>{i + 1}</Text>
              <HexAvatar round size={30} color={DS.surfaceHighest} uri={avatarFor(p.name)}><Text style={styles.mvpRankInit}>{summaryInitials(p.name)}</Text></HexAvatar>
              <View style={{ flex: 1 }}>
                <Text style={styles.mvpRankName} numberOfLines={1}>
                  {p.name} <Text style={styles.mvpRankTeam}>· {p.teamName}</Text>
                </Text>
                <Text style={styles.mvpSplit} numberOfLines={1}>
                  <Text style={[styles.mvpSplitLbl, { color: DS.blue }]}>BAT </Text>{p.bat ?? 0}
                  <Text style={styles.mvpSplitSep}>{'   '}</Text>
                  <Text style={[styles.mvpSplitLbl, { color: DS.success || DS.lime }]}>BOWL </Text>{p.bowl ?? 0}
                  <Text style={styles.mvpSplitSep}>{'   '}</Text>
                  <Text style={[styles.mvpSplitLbl, { color: DS.lime }]}>FLD </Text>{p.field ?? 0}
                </Text>
              </View>
              <Text style={styles.mvpRankVal}>{p.total}</Text>
            </TouchableOpacity>
          ))}
        </View>
      }
    </View>
  );
}

// ── HIGHLIGHTS tab: wickets, fifties/hundreds, 5-for and hat-tricks, whole match ─
function HighlightsTab({ match }) {const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);
  const groups = computeHighlights(match);
  // Which innings groups are collapsed (by label). Default: all expanded.
  const [collapsed, setCollapsed] = useState({});
  if (!groups.length) return <EmptyState compact icon="star-outline" title="No notable moments yet" subtitle="Boundaries, wickets and milestones show up here." />;
  const toggle = (label) => setCollapsed((c) => ({ ...c, [label]: !c[label] }));
  // Per-kind accent: wicket = red, six = boundary-green, four = blue, else lime.
  const iconColor = (kind) => kind === 'wicket' ? DS.live
    : kind === 'six' ? (DS.success || DS.lime)
    : kind === 'four' ? DS.blue
    // A drop is a near-miss, not a triumph — the warning tone, not the lime.
    : kind === 'drop' ? DS.coral : DS.lime;
  return (
    <View style={{ gap: 12 }}>
      {groups.map((g) => {
        const open = !collapsed[g.label];
        return (
        <View key={g.label} style={styles.inningsCard}>
          <TouchableOpacity accessibilityRole="button" activeOpacity={0.7} onPress={() => toggle(g.label)} style={styles.sectionHeaderRow}>
            <View style={styles.sectionHeaderLeft}>
              <View style={styles.inningsIndicator} />
              <Text style={styles.sectionHeaderText}>{g.teamName ? g.teamName.toUpperCase() : g.label.toUpperCase()}</Text>
            </View>
            <Text style={styles.inningsLabel}>{g.label}</Text>
            <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} color={DS.textMuted} style={{ marginLeft: 8 }} />
          </TouchableOpacity>
          {open && g.items.map((h, i) => (
            <View key={h.key} style={[styles.highlightRow, i === 0 && { borderTopWidth: 0 }]}>
              <View style={styles.highlightIconWrap}>
                <Icon name={h.icon} size={16} color={iconColor(h.kind)} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.highlightText}>{h.text}</Text>
                <Text style={styles.highlightMeta}>Ov {h.label}</Text>
              </View>
            </View>
          ))}
        </View>
        );
      })}
    </View>
  );
}

// End-of-over summary for every COMPLETED over: the team total at that point +
// the two batsmen at the crease (runs/balls) + the over's bowler figures.
// Newest over first. The in-progress current over is skipped (it isn't "ended").
// ── LIVE tab: current-over box + reverse-chronological ball commentary ───────
// "Updated 4s ago" — its own little clock, so the tick re-renders one line and
// not the whole LIVE tab. A spectator's first question is "is this current?".
// Reads a ref, not a prop: the 6s poll stamps it on every successful check —
// changed or not — and putting that in state would re-render the whole screen
// each tick. This component re-reads it on its own 5s tick.
function Freshness({ atRef }) {
  const DS = useTheme().colors; const styles = useThemedStyles(makeStyles);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 5000); return () => clearInterval(t); }, []);
  const at = atRef?.current;
  if (!at) return null;
  const secs = Math.max(0, Math.round((Date.now() - at) / 1000));
  const label = secs < 5 ? 'just now' : secs < 60 ? `${secs - (secs % 5)}s ago` : `${Math.floor(secs / 60)}m ago`;
  return (
    <View style={styles.freshRow}>
      <View style={[styles.freshDot, { backgroundColor: secs < 30 ? DS.live : DS.textMuted }]} />
      <Text style={styles.freshText}>Live · updated {label}</Text>
    </View>
  );
}

const COMMENTARY_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'wkts', label: 'Wickets' },
  { id: 'bdry', label: '4s & 6s' },
  { id: 'overs', label: 'Overs' },
];

function LiveTab({ innings, squads, totalOvers, status, onPlayer, checkedAtRef }) {const DS = useTheme().colors;
  const CK = cricketColors(DS);const styles = useThemedStyles(makeStyles);
  const [filter, setFilter] = useState('all');
  // The commentary is the heaviest thing on the tab; build it when the innings
  // changes, not on every render (the freshness clock, a filter tap).
  const commentary = React.useMemo(() => (innings ? buildCommentary(innings) : []), [innings]);
  const shown = React.useMemo(() => commentary.filter((l) => {
    if (filter === 'wkts') return l.type === 'ball' && l.isWicket;
    if (filter === 'bdry') return l.type === 'ball' && l.isBoundary;
    if (filter === 'overs') return l.type === 'overend';
    return true;
  }), [commentary, filter]);

  if (!innings) return <EmptyState compact icon="clock-outline" title="Play hasn't started yet" subtitle="Ball-by-ball shows here from the first delivery." />;

  const battingXI = (squads || [])
    .filter((s) => s.teamId === innings.battingTeamId)
    .map((s) => ({ id: s.playerId, name: s.player?.name || 'Unknown' }));
  const nameById = {};
  (squads || []).forEach((s) => { if (s.playerId) nameById[s.playerId] = s.player?.name; });
  const { batted } = computeBatting(innings, battingXI);
  const bowlers = computeBowling(innings);
  const overs = [...(innings.oversData || [])].sort((a, b) => a.overNumber - b.overNumber);
  const lastOver = overs[overs.length - 1];
  const lastBall = lastOver?.balls?.length ? lastOver.balls[lastOver.balls.length - 1] : null;
  const ballsInInnings = overs.reduce((n, o) => n + (o.balls?.length || 0), 0);

  // At the crease: the stored pair first (striker on top), else the last two not out.
  const byId = Object.fromEntries(batted.map((b) => [b.id, b]));
  let crease = [innings.strikerId, innings.nonStrikerId].map((id) => byId[id]).filter(Boolean);
  if (crease.length < 2) crease = [...crease, ...batted.filter((b) => !b.out && !crease.includes(b)).slice(-(2 - crease.length))];

  // Bowling: whoever bowled the LAST delivery, plus the bowler from the other end.
  const currentBowlerId = (lastBall && lastBall.bowlerId) || lastOver?.bowlerId;
  const otherEnd = [...overs].reverse().map((o) => o.bowlerId).find((id) => id && id !== currentBowlerId);
  const bowling = [currentBowlerId, otherEnd].map((id) => bowlers.find((b) => b.id === id)).filter(Boolean);

  const partnership = computePartnership(innings);
  const fow = computeFOW(innings, nameById);
  const lastFow = fow[fow.length - 1];
  const lastWicketLine = commentary.find((l) => l.type === 'ball' && l.dismissal);

  // Over-by-over, newest first: the last few completed overs.
  const recentOvers = computeOverEndSummaries(innings).slice(-5).reverse();
  const lastOverDone = lastOver && lastOver.balls.filter((b) => !NON_BALL_EXTRAS.includes(b.extraType)).length >= 6;
  const lastOverRuns = lastOver ? lastOver.runs + lastOver.extras : 0;

  // Projected score — first innings only, where there's no target to read.
  const superOver = innings.inningNumber > 100;
  const maxOvers = superOver ? 1 : (innings.oversLimit || totalOvers || null);
  let legal = 0;
  overs.forEach((o) => (o.balls || []).forEach((b) => { if (!NON_BALL_EXTRAS.includes(b.extraType)) legal += 1; }));
  const ballsLeft = maxOvers ? Math.max(0, maxOvers * 6 - legal) : 0;
  const crr = legal ? innings.totalRuns / (legal / 6) : 0;
  const projections = (!innings.targetScore && !superOver && maxOvers && legal >= 6 && ballsLeft > 0)
    ? [crr, Math.floor(crr) + 1, Math.floor(crr) + 3].map((r, i) => ({
        key: i, label: i === 0 ? `CRR ${r.toFixed(2)}` : `${r} rpo`,
        score: Math.round(innings.totalRuns + (r * ballsLeft) / 6),
      }))
    : null;

  const teamName = innings.battingTeam?.name || 'Batting side';
  const innsBreak = status === 'break' || (status === 'live' && ballsInInnings === 0);
  const sr = (b) => (b.balls ? ((b.runs / b.balls) * 100).toFixed(1) : '0.0');

  return (
    <View style={{ gap: 12 }}>
      {(status === 'live' || status === 'break') && <Freshness atRef={checkedAtRef} />}

      {innsBreak && (
        <View style={styles.breakCard}>
          <Icon name={status === 'break' ? 'coffee-outline' : 'cricket'} size={20} color={DS.lime} />
          <View style={{ flex: 1 }}>
            <Text style={styles.breakTitle}>
              {status === 'break' ? 'Innings break' : `${teamName} innings about to start`}
            </Text>
            <Text style={styles.breakSub}>
              {innings.targetScore
                ? `Target ${innings.targetScore}${innings.revisedBy ? ` (${innings.revisedBy})` : ''}${maxOvers ? ` from ${maxOvers} over${maxOvers === 1 ? '' : 's'}` : ''}`
                : 'Ball-by-ball resumes here as soon as play starts.'}
            </Text>
          </View>
        </View>
      )}

      {lastOver ? (
        <View style={styles.liveBox}>
          <View style={styles.liveBoxHead}>
            <Text style={styles.liveBoxOver}>{lastOverDone ? `End of over ${lastOver.overNumber}` : `Over ${lastOver.overNumber}`}</Text>
            <Text style={styles.liveBoxScore}>{innings.totalRuns || 0}-{innings.totalWickets || 0}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.liveBallRow}>
            {lastOver.balls.map((b, i) => {
              const lbl = ballLabel(b);
              const isW = b.isWicket, six = isSix(b), four = !six && isBoundary(b);
              return (
                <View key={i} style={[styles.ballChip,
                  isW && { backgroundColor: CK.wicket },
                  four && { backgroundColor: CK.four },
                  six && { backgroundColor: CK.six }]}>
                  <Text style={[styles.ballChipText, (isW || four || six) && { color: DS.bg }]}>{lbl}</Text>
                </View>
              );
            })}
            <Text style={styles.liveOverRuns}>({lastOverRuns} run{lastOverRuns !== 1 ? 's' : ''})</Text>
          </ScrollView>

          {/* Mini scorecard — the two at the crease and the two bowling, with the
              numbers a spectator reads first. Names open the player. */}
          <View style={styles.miniTable}>
            <View style={styles.miniHead}>
              <Text style={[styles.miniHeadText, styles.miniName]}>Batter</Text>
              {['R', 'B', '4s', '6s', 'SR'].map((h) => <Text key={h} style={[styles.miniHeadText, h === 'SR' ? styles.miniColWide : styles.miniCol]}>{h}</Text>)}
            </View>
            {crease.map((b) => (
              <TouchableOpacity accessibilityRole="button" key={b.id} style={styles.miniRow} onPress={() => onPlayer?.({ id: b.id, name: b.name })} activeOpacity={0.7}>
                <Text style={[styles.miniNameText, styles.miniName]} numberOfLines={1}>
                  {b.name}{b.id === innings.strikerId ? <Text style={styles.strikerStar}> *</Text> : null}
                </Text>
                <Text style={[styles.miniNum, styles.miniCol, styles.miniStrong]}>{b.runs}</Text>
                <Text style={[styles.miniNum, styles.miniCol]}>{b.balls}</Text>
                <Text style={[styles.miniNum, styles.miniCol]}>{b.fours}</Text>
                <Text style={[styles.miniNum, styles.miniCol]}>{b.sixes}</Text>
                <Text style={[styles.miniNum, styles.miniColWide]}>{sr(b)}</Text>
              </TouchableOpacity>
            ))}
            {bowling.length > 0 && (
              <View style={[styles.miniHead, { marginTop: 8 }]}>
                <Text style={[styles.miniHeadText, styles.miniName]}>Bowler</Text>
                {['O', 'M', 'R', 'W', 'Econ'].map((h) => <Text key={h} style={[styles.miniHeadText, h === 'Econ' ? styles.miniColWide : styles.miniCol]}>{h}</Text>)}
              </View>
            )}
            {bowling.map((b, i) => (
              <TouchableOpacity accessibilityRole="button" key={b.id} style={styles.miniRow} onPress={() => onPlayer?.({ id: b.id, name: b.name })} activeOpacity={0.7}>
                <Text style={[styles.miniNameText, styles.miniName]} numberOfLines={1}>
                  {b.name}{i === 0 ? <Text style={styles.strikerStar}> *</Text> : null}
                </Text>
                <Text style={[styles.miniNum, styles.miniCol]}>{b.overs}</Text>
                <Text style={[styles.miniNum, styles.miniCol]}>{b.maidens}</Text>
                <Text style={[styles.miniNum, styles.miniCol]}>{b.runs}</Text>
                <Text style={[styles.miniNum, styles.miniCol, styles.miniStrong]}>{b.wickets}</Text>
                <Text style={[styles.miniNum, styles.miniColWide]}>{b.economy}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <View style={styles.liveFacts}>
            <Text style={styles.liveFact}>
              Partnership <Text style={styles.liveFigNum}>{partnership.runs}({partnership.balls})</Text>
            </Text>
            {lastWicketLine && lastFow && (
              <Text style={styles.liveFact} numberOfLines={2}>
                Last wkt <Text style={styles.liveFigNum}>{lastWicketLine.dismissal}</Text>
                {`  ·  ${lastFow.score}-${lastFow.wkt} (${lastFow.over} ov)`}
              </Text>
            )}
          </View>
        </View>
      ) : null}

      {projections && (
        <View style={styles.projCard}>
          <Text style={styles.sectionLabel}>PROJECTED SCORE</Text>
          <View style={styles.projRow}>
            {projections.map((p) => (
              <View key={p.key} style={styles.projCell}>
                <Text style={styles.projScore}>{p.score}</Text>
                <Text style={styles.projRate}>{p.label}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {recentOvers.length > 1 && (
        <View style={styles.projCard}>
          <Text style={styles.sectionLabel}>RECENT OVERS</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {recentOvers.map((o) => (
              <View key={o.over} style={styles.recentOver}>
                <Text style={styles.recentOverNo}>Ov {o.over}</Text>
                <View style={styles.overSeqRow}>
                  {(o.seq || []).map((v, i) => (
                    <Text key={i} style={[styles.overSeqBall,
                      v === 'W' && { color: DS.live, fontWeight: '900' },
                      v === '4' && { color: CK.four, fontWeight: '800' },
                      v === '6' && { color: CK.six, fontWeight: '900' }]}>{v}</Text>
                  ))}
                </View>
                <Text style={styles.recentOverRuns}>{o.runs} run{o.runs === 1 ? '' : 's'}</Text>
              </View>
            ))}
          </ScrollView>
        </View>
      )}

      {commentary.length > 0 && (
        <SegmentedControl options={COMMENTARY_FILTERS} value={filter} onChange={setFilter} />
      )}

      <View style={styles.commentaryBox}>
        {shown.length === 0 && commentary.length > 0 && (
          <Text style={[styles.emptyTabText, { paddingVertical: 18 }]}>
            {filter === 'wkts' ? 'No wickets yet.' : filter === 'bdry' ? 'No boundaries yet.' : 'No completed overs yet.'}
          </Text>
        )}
        {shown.slice(0, 80).map((line) => (
          line.type === 'overend' ? (
            <View key={line.key} style={styles.commentaryOverEnd}>
              {/* Over, score, and the over as it was bowled — the three things
                  read first when catching up on a match. */}
              <View style={styles.overEndHead}>
                <Text style={styles.overEndTitle}>Over {line.data.over}</Text>
                <Text style={styles.overEndTotal}>{line.data.total}</Text>
                <View style={{ flex: 1 }} />
                <View style={styles.overSeqRow}>
                  {(line.data.seq || []).map((v, i) => (
                    <Text key={i} style={[styles.overSeqBall,
                      v === 'W' && { color: DS.live, fontWeight: '900' },
                      v === '4' && { color: CK.four, fontWeight: '800' },
                      v === '6' && { color: CK.six, fontWeight: '900' }]}>{v}</Text>
                  ))}
                  <Text style={styles.overSeqRuns}>({line.data.runs} run{line.data.runs === 1 ? '' : 's'})</Text>
                </View>
              </View>
              <View style={styles.overEndLine}>
                <Icon name="cricket" size={12} color={DS.lime} />
                <Text style={styles.overEndSub} numberOfLines={1}>
                  {(line.data.bat || []).map((b) => `${b.name} ${b.runs}(${b.balls})`).join('   ')}
                </Text>
              </View>
              <View style={styles.overEndLine}>
                <Icon name="bowling" size={12} color={DS.coral} />
                <Text style={styles.overEndSub} numberOfLines={1}>
                  {line.data.bowler?.name || ''} {line.data.bowler?.fig || ''}
                </Text>
              </View>
            </View>
          ) : line.type === 'milestone' ? (
            <View key={line.key} style={styles.milestoneRow}>
              <Icon name={line.kind === 'hundred' ? 'crown' : 'star-circle'} size={15}
                color={line.kind === 'hundred' ? CK.six : DS.lime} />
              <Text style={styles.milestoneText}>{line.text}</Text>
            </View>
          ) : line.type === 'crease' ? (
            <Text key={line.key} style={styles.creaseText}>{line.text}</Text>
          ) : (
            <View key={line.key} style={styles.commentaryRow}>
              <View style={styles.commentaryGutter}>
                <Text style={[styles.commentaryLabel, line.isWicket && { color: DS.live }]}>{line.label || ''}</Text>
                {/* The badge a scorecard puts beside the ball — the thing you
                    scan for when skimming an innings. Only the three that are
                    worth stopping on. */}
                {(line.isWicket || line.isBoundary) && (
                  <View style={[styles.ballBadge,
                    line.isWicket ? { backgroundColor: DS.live }
                      : line.isSix ? { backgroundColor: CK.six } : { backgroundColor: CK.four }]}>
                    <Text style={styles.ballBadgeText}>
                      {line.isWicket ? 'W' : line.isSix ? '6' : '4'}
                    </Text>
                  </View>
                )}
              </View>
              <View style={{ flex: 1 }}>
                {/* "Bowler to Batter, OUTCOME, description" — the shape every
                    commentary feed uses, so the eye finds the outcome without
                    reading the sentence. */}
                <Text style={styles.commentaryText}>
                  {!!line.bowler && (
                    <Text style={styles.commentaryWho}>{line.bowler} to {line.batter}, </Text>
                  )}
                  <Text style={[
                    styles.commentaryOutcome,
                    line.isWicket && { color: DS.live },
                    line.isBoundary && !line.isSix && { color: CK.four },
                    line.isSix && { color: CK.six },
                  ]}>{line.outcome}</Text>
                  {line.text ? `, ${line.text}` : ''}
                </Text>
                {!!line.dismissal && <Text style={styles.dismissalText}>{line.dismissal}</Text>}
              </View>
            </View>
          )
        ))}
      </View>
    </View>
  );
}

// ── SQUADS tab: playing XI (avatar + name + role) per team, plus bench ───────

// Who leads and who keeps, resolved once for both the squad and the bench.
//
// MatchPlayer carries isCaptain / isViceCaptain / isWk — who does the job
// TODAY — and Player carries the club's standing captain and vice. The match
// row wins when it says something, and falls back to the club otherwise:
// nothing in the app writes the per-match flags yet (no screen asks who is
// captaining this particular game), so without the fallback every squad in
// every match would read as though nobody were captain.
//
// It used to be `{ ...s, ...s.player }`, which spread the PLAYER over the
// match row — so the per-match designation was discarded outright, and the
// only reason captains sorted first at all was that accident.
function resolveSquadPlayer(s) {
  const p = s.player || s;
  return {
    ...p,
    ...s,
    isCaptain:     !!(s.isCaptain     || p.isCaptain),
    isViceCaptain: !!(s.isViceCaptain || p.isViceCaptain),
    isWk:          !!s.isWk,
  };
}

function PlayerRow({ name, role, avatarUrl, jerseyNumber, isCaptain, isViceCaptain, isKeeper, sport, onPress }) {
  const styles = useThemedStyles(makeStyles);
  // "Bat", "Batsman", "allrounder", "Wicket Keeper" all live in this column —
  // the role is free text typed by whoever added the player — so a squad would
  // otherwise read "Bat, Batsman, Bowl, Bowler" down one side. roleLabel is the
  // fold, and it is deliberately shared with every other list that prints a
  // role; its own comment carries the rules.
  const shown = roleLabel(role, sport);
  // A row with no id behind it stays a plain View: TouchableOpacity would give
  // it press feedback and then do nothing, which reads as a broken tap.
  const Row = onPress ? TouchableOpacity : View;
  return (
    <Row style={styles.squadRow} {...(onPress ? { onPress, activeOpacity: 0.85 } : null)}>
      <PlayerAvatar name={name} avatarUrl={avatarUrl} size={30} />
      <View style={{ flex: 1 }}>
        <View style={styles.squadNameRow}>
          {/* The shirt number, where a scorecard has always put it. It was
              collected on the team page and read by exactly one screen, which
              is a good reason for nobody to have set one on any of 288
              players. Only drawn when there is one. */}
          {jerseyNumber != null && <Text style={styles.squadJersey}>{jerseyNumber}</Text>}
          <Text style={styles.squadName} numberOfLines={2}>{name}</Text>
          {/* The same notation the team's own squad list uses, so the two
              agree. Without it the ordering is a rule nobody can see: the
              captain is listed first and nothing says why. */}
          {isCaptain && <View style={styles.capBadge}><Text style={styles.capTxt}>C</Text></View>}
          {!isCaptain && isViceCaptain && <View style={styles.viceBadge}><Text style={styles.viceTxt}>VC</Text></View>}
          {isKeeper && <View style={styles.viceBadge}><Text style={styles.viceTxt}>WK</Text></View>}
        </View>
        {!!shown && <Text style={styles.squadRole}>{shown}</Text>}
      </View>
    </Row>
  );
}

function SquadsTab({ match, onPlayer, onTeam }) {const styles = useThemedStyles(makeStyles);
  const teams = [match.team1, match.team2];
  const sport = match.sport || 'cricket';
  // A keeper is whoever is keeping today, or — since nothing sets that yet —
  // whoever the role says keeps. Same test the squad comparator sorts on, so
  // the badge and the position in the list can never disagree.
  const keeps = (p) => !!p.isWk || roleRank(p.role) === ROLE_RANK.keeper;
  return (
    <View style={styles.squadsGrid}>
      {teams.map((team, ti) => {
        // Captain, vice, keepers, batters, all-rounders, bowlers — the same
        // order this squad appears in on the team page and in the scorer's
        // pickers. The BATTING card above is untouched: that is the order they
        // actually batted, which is a record, not an arrangement.
        const squad = sortSquad(
          (match.squads || []).filter((s) => s.teamId === team?.id).map(resolveSquadPlayer));
        const squadIds = new Set(squad.map((s) => s.playerId));
        const bench = sortSquad((team?.players || []).filter((p) => !squadIds.has(p.id)));
        return (
          <View key={team?.id || ti} style={styles.squadCol}>
            <TouchableOpacity accessibilityRole="button" disabled={!team?.id} activeOpacity={0.85} onPress={() => onTeam?.(team)}>
              <Text style={styles.squadTeamName} numberOfLines={1}>{team?.name || `Team ${ti + 1}`}</Text>
            </TouchableOpacity>
            <Text style={styles.squadSectionLabel}>PLAYING XI</Text>
            {squad.map((s) => (
              <PlayerRow key={s.playerId} name={s.name} role={s.role} sport={sport}
                avatarUrl={s.user?.avatarUrl} jerseyNumber={s.jerseyNumber}
                isCaptain={s.isCaptain} isViceCaptain={s.isViceCaptain} isKeeper={keeps(s)}
                onPress={s.playerId ? () => onPlayer?.({ id: s.playerId, name: s.name, role: s.role, team: team?.name, avatarUrl: s.user?.avatarUrl || null }) : undefined} />
            ))}
            {squad.length === 0 && <Text style={styles.emptyTabText}>Not announced yet.</Text>}
            {bench.length > 0 &&
              <>
                <Text style={[styles.squadSectionLabel, { marginTop: 10 }]}>BENCH</Text>
                {bench.map((p) => (
                  <PlayerRow key={p.id} name={p.name} role={p.role} sport={sport}
                    avatarUrl={p.user?.avatarUrl} jerseyNumber={p.jerseyNumber}
                    isCaptain={p.isCaptain} isViceCaptain={p.isViceCaptain} isKeeper={keeps(p)}
                    onPress={p.id ? () => onPlayer?.({ id: p.id, name: p.name, role: p.role, team: team?.name, avatarUrl: p.user?.avatarUrl || null }) : undefined} />
                ))}
              </>
            }
          </View>
        );
      })}
    </View>
  );
}

// ── INFO tab: the match facts we actually track (no fabricated umpires/TV data) ─
function InfoRow({ label, value }) {const styles = useThemedStyles(makeStyles);
  if (!value) return null;
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

function InfoTab({ match }) {const styles = useThemedStyles(makeStyles);
  const tossTeamName = match.tossWinnerId === match.team1?.id ? match.team1?.name
    : match.tossWinnerId === match.team2?.id ? match.team2?.name : null;
  const toss = tossTeamName ? `${tossTeamName} opt to ${match.tossDecision === 'bowl' ? 'bowl' : 'bat'}` : null;
  const when = match.startTime || match.createdAt;
  return (
    <View style={styles.inningsCard}>
      <View style={styles.sectionHeaderRow}>
        <View style={styles.sectionHeaderLeft}>
          <View style={styles.inningsIndicator} />
          <Text style={styles.sectionHeaderText}>MATCH INFO</Text>
        </View>
      </View>
      <View style={{ padding: 4 }}>
        <InfoRow label="Format" value={match.matchType} />
        <InfoRow label="Overs" value={match.overs ? `${match.overs} per side` : null} />
        <InfoRow label="Ball" value={match.ballType} />
        <InfoRow label="Venue" value={match.venue} />
        <InfoRow label="Toss" value={toss} />
        <InfoRow label="Date" value={when ? fmtDateTime(when, { year: true }) : null} />
        <InfoRow label="Status" value={match.status ? match.status.charAt(0).toUpperCase() + match.status.slice(1) : null} />
      </View>
    </View>
  );
}

// The house spring (PavilionScreen uses the same numbers) — a quick, barely
// overshooting settle, so every animated selection in the app feels like one
// material.
const TAB_SPRING = { damping: 22, stiffness: 260, mass: 0.9 };

// One tab in the match-centre strip.
//
// A real component at module scope, not an arrow function inside the parent's
// render: a component defined in the render body is a NEW type every time the
// parent renders, so React unmounts and remounts it — and this screen re-renders
// on every 2s poll of a live match, which would restart the animation
// mid-flight, forever.
//
// There is no hover on a phone, so the motion belongs to SELECTION: the glyph
// fills in, the tint crosses to lime, and the icon pops once as it lands.
function MatchTab({ tab, active, onPress, onLayout, styles, DS }) {
  const scale = useSharedValue(1);
  const seen = useRef(false);
  useEffect(() => {
    // Not on first paint — arriving on a match with SCORECARD already selected
    // should look settled, not like something just happened.
    if (!seen.current) { seen.current = true; return; }
    if (active) {
      scale.value = withSequence(withTiming(1.25, { duration: 110 }), withSpring(1, TAB_SPRING));
    }
  }, [active, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <TouchableOpacity style={styles.matchTab} onPress={onPress} onLayout={onLayout}
      accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={tab.label}>
      <Reanimated.View style={pop}>
        {/* Filled when selected, outline when not — the same language the
            bottom dock already speaks (home / home-outline). Tabs whose glyph
            has no outline twin (the live access-point, the bat) just keep it. */}
        <Icon name={active ? tab.icon : (tab.iconIdle || tab.icon)} size={18}
          color={active ? DS.lime : DS.textMuted} />
      </Reanimated.View>
      <Text style={[styles.matchTabText, active && styles.matchTabTextActive]} numberOfLines={1}>
        {tab.label}
      </Text>
    </TouchableOpacity>
  );
}

export default function ScorecardScreen({ route, navigation }) {
  const insets = useSafeAreaInsets();const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);const C = useThemedStyles(makeControls);
  const CK = cricketColors(DS);
  // `initialTab` lets a caller open this screen on a specific tab. Without it a
  // live match always lands on LIVE (see activeTab's fallback below), so the
  // Live screen's Scorecard tab — which now opens this screen instead of drawing
  // its own cut-down copy — would have dropped you on commentary.
  const { matchId, initialTab } = route.params || {};
  const [match, setMatch] = useState(null);
  // The LIVE page's scroll position drives the header: the big score card
  // scrolls away with the page, and a one-line score fades into the header as
  // it goes. On every other tab the one-line score is simply there.
  const liveY = useRef(new Animated.Value(0)).current;
  const onLiveScroll = useRef(Animated.event([{ nativeEvent: { contentOffset: { y: liveY } } }], { useNativeDriver: true })).current;
  const [liveCardH, setLiveCardH] = useState(170);
  const checkedAtRef = useRef(null);   // last successful check (full or cheap poll), for "updated Xs ago"
  const matchRef = useRef(null);   // latest match, so the live poll can read status without a state churn
  const liveSigRef = useRef('');   // last live-summary fingerprint; see the poll below
  const [loadError, setLoadError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [inningsTab, setInningsTab] = useState(0);   // which innings' overs to show (OVERS tab)
  const [expandedInnings, setExpandedInnings] = useState(null); // which team's card is open (SCORECARD tab); null = default
  const [tab, setTab] = useState(initialTab || null); // active top tab; null falls back per match status
  const shotRef = useRef(null);                      // capture target for "share as image"
  const pagerRef = useRef(null);                     // horizontal swipeable tab content
  const swipingRef = useRef(false);                  // true while a finger swipe drives the pager
  const [celebration, setCelebration] = useState(null); // {kind,id} FOUR/SIX/WICKET flourish
  const lastBallRef = useRef(null);                  // last delivery id seen (celebration baseline)
  const [overEndBanner, setOverEndBanner] = useState(null); // end-of-over summary popup
  const lastOverEndRef = useRef(null);                // last completed-over number seen
  const [ballEvent, setBallEvent] = useState(null);  // spectator LiveBall reaction {type,id}
  const [videoOpen, setVideoOpen] = useState(false);  // in-app player for our own streams
  // Our own streams play in-app; anyone else's opens their app.
  const openWatch = () => {
    const url = matchRef.current?.streamUrl;
    if (!url) return;
    if (streamKind(url) === 'local') { setVideoOpen(true); return; }
    Linking.openURL(url).catch(() => showToast('Couldn’t open the stream', 'error'));
  };
  const [linger, setLinger] = useState(false);       // keep the ball up for the finish ceremony
  const prevStatusRef = useRef(null);                // live→completed transition detector
  const prevInnsRef = useRef(null);                  // innings-count change detector

  // The dock stands down for the whole match centre, not just a live one.
  // This screen is a header, seven tabs of its own and a swipeable pager under
  // them — the same shape as a team profile — and the app's bottom navigation
  // floating over it is one bar of chrome too many whether the match finished
  // an hour ago or is being scored right now.
  //
  // It used to lock only while live, and scroll-hide otherwise; a completed
  // scorecard therefore kept bouncing the dock in and out as you read it. Then
  // it held useDockLock for the whole screen — and that still let the dock back
  // over the table, because the lock is an acquire/release pair and the pair
  // comes apart: GlassDock's own note records the release firing 357ms after
  // the acquire while the screen was still the one you were looking at.
  //
  // This route is now in GlassDock's FULLSCREEN list instead. That is read from
  // the focused route on every render, with nothing to keep in balance, so the
  // dock is simply never drawn here rather than hidden and hopefully kept
  // hidden. Nothing on this screen manages it any more.
  //
  // The clearance below stays. It was never reserving dock height — it is for
  // the LiveBall, the spectator companion this screen draws itself while a
  // match is live, which sits bottom-centre over the content. Removing it put
  // the ball on top of the last rows of commentary.
  const tabClear = useTabBarClearance();

  // Ceremony moments (poster spec): innings break → one fast spin + big ring;
  // match finished → golden trophy ripple, ball lingers a beat, dock returns.
  useEffect(() => {
    if (!match) return;
    const inns = match.innings?.length || 0;
    if (prevInnsRef.current !== null && inns > prevInnsRef.current && match.status === 'live') {
      setBallEvent({ type: 'innings', id: `innings-${inns}` });
    }
    prevInnsRef.current = inns;
    const wasLive = prevStatusRef.current === 'live';
    prevStatusRef.current = match.status;
    if (wasLive && match.status === 'completed') {
      setBallEvent({ type: 'finished', id: 'match-finished' });
      setLinger(true);
      const t = setTimeout(() => setLinger(false), 2600);
      return () => clearTimeout(t);
    }
  }, [match]);

  // Detect a new boundary/wicket between polls and pop the celebration overlay.
  // The first observation only sets the baseline — we never replay the ball that
  // had already happened when the watcher opened the screen.
  useEffect(() => {
    if (!match) return;
    const lb = latestBall(match);
    if (!lb) return;
    if (lastBallRef.current === null) { lastBallRef.current = lb.id; return; }
    if (lb.id !== lastBallRef.current) {
      lastBallRef.current = lb.id;
      if (match.status === 'live') {
        // every delivery nudges the LiveBall
        const squadNames = Object.fromEntries((match.squads || []).map((s) => [s.playerId, s.player?.name]));
        setBallEvent({ type: lb.kind || 'run', id: lb.id, ...describeBall(lb, squadNames) });
        if (lb.kind === 'wicket') {
          // WICKET/FOUR/SIX: the spectator ball itself plays the matching keyed
          // clip in place (LiveBall handles the event) — no full-screen overlay.
          haptic.warn();
        } else if (lb.kind) {
          haptic.success();
        }
      }
    }
  }, [match]);

  // Detect a newly-completed over between polls and pop the end-of-over banner
  // (total + both batsmen + bowler figures) automatically, instead of the
  // watcher having to open the LIVE tab and scroll to find it. Same
  // first-observation-is-just-a-baseline rule as the ball detector above.
  useEffect(() => {
    if (!match) return;
    const oe = latestOverEnd(match);
    if (!oe) return;
    if (lastOverEndRef.current === null) { lastOverEndRef.current = oe.over; return; }
    if (oe.over !== lastOverEndRef.current) {
      lastOverEndRef.current = oe.over;
      if (match.status === 'live') {
        setOverEndBanner(oe); haptic.tick();
        // When the over's final delivery is a boundary/wicket, both this effect
        // and the ball-detector fire on the same poll — and we run last, so a
        // plain 'over' bounce would clobber the four/six/wicket clip the ball
        // detector just queued. Let the big-moment clip win; only bounce when
        // the over ended on an ordinary delivery.
        const lb = latestBall(match);
        const bigMoment = lb && (lb.kind === 'four' || lb.kind === 'six' || lb.kind === 'wicket');
        if (!bigMoment) {
          setBallEvent({ type: 'over', id: `over-${oe.over}` });   // LiveBall bounce
        }
      }
    }
  }, [match]);

  useLayoutEffect(() => {
    // Hide the stack header — the branded bar below is the single header, giving the
    // scorecard the full screen (no duplicate "Scorecard" bar eating vertical space).
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const loadScorecard = useCallback((showSpinner = false) => {
    if (showSpinner) setLoading(true);
    return legendsApi.getScorecard(matchId)
      .then((res) => {
        // A failed load used to leave `match` empty and land on "Scorecard not
        // available" with no way to retry. A failed live poll keeps the card.
        setLoadError(res.success ? null : (res.error || 'error'));
        // Skip the state update (and the whole re-render of every mounted tab)
        // when the polled data is unchanged. Most 6s polls return an identical
        // snapshot — swapping in a fresh object each time forced a heavy full
        // re-render on every tick and was freezing the live-watch screen.
        if (res.success) {
          setMatch((prev) => (matchSig(prev) === matchSig(res.data) ? prev : res.data));
          checkedAtRef.current = Date.now();
        }
      })
      .finally(() => setLoading(false));
  }, [matchId]);

  // Keep the ref pointed at the latest match so the live poll can read status
  // (live vs completed) without threading state through the interval closure.
  useEffect(() => { matchRef.current = match; }, [match]);

  // Watch a live match like Cricbuzz/Cricinfo: auto-refresh every few seconds while
  // this screen is focused, so the score/overs/wickets update without a manual pull.
  // Anyone can land here — team members and followers included — this is the
  // read-only "watch" experience (only the assigned scorer can actually score).
  useFocusEffect(
    useCallback(() => {
      loadScorecard(true);

      // POLLING is the reliable transport (the API is on Vercel serverless — it
      // can't hold a socket, and FCM data pushes are best-effort/throttled and
      // only reach the two teams' members, not general spectators). So every
      // watcher polls the live scorecard on a short cadence; the FCM push below is
      // just a bonus that pulls an update in a touch sooner when it does arrive.
      // (A too-slow 30s poll is what made the score look frozen until a refresh.)
      const LIVE_POLL_MS = 6000;
      const stopPush = onForegroundMessage((msg) => {
        if (msg?.data?.type === 'score' && msg.data.matchId === matchId) {
          loadScorecard(false);
        }
      });

      const poll = setInterval(async () => {
        // Read the latest status without mutating state; stop once it's not live.
        if (matchRef.current && matchRef.current.status !== 'live') {
          clearInterval(poll);
          return;
        }
        // Ask the cheap question first. /scorecard carries every delivery of the
        // match plus both full rosters and grows all innings long;
        // /live-summary is the headline state and stays about the same size.
        // Over a six-second poll from a ground on mobile data that difference is
        // the whole cost of watching, and most ticks change nothing — six
        // seconds is shorter than the gap between deliveries.
        //
        // A failed cheap poll falls through to the full fetch rather than
        // skipping the tick: a watcher seeing a frozen score is worse than a
        // wasted request.
        //
        // The first tick after focus always refetches — the fingerprint starts
        // empty — which costs one full fetch and buys a guarantee that a ball
        // bowled between the focus load and this tick cannot be missed.
        const res = await legendsApi.getLiveSummary(matchId);
        // Only cricket has an innings breakdown to fingerprint. Any other sport
        // takes the old path rather than a fingerprint that cannot see its
        // events. This screen is cricket's today; that is not a reason to leave
        // a silent trap for the day it isn't.
        if (!res.success || !Array.isArray(res.data?.innings)) { loadScorecard(false); return; }
        checkedAtRef.current = Date.now();   // a check that found nothing new is still fresh
        const sig = liveSigRef.current;
        liveSigRef.current = liveSig(res.data);
        if (sig !== liveSigRef.current) loadScorecard(false);
      }, LIVE_POLL_MS);

      return () => { clearInterval(poll); stopPush?.(); };
    }, [loadScorecard, matchId])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadScorecard(false).finally(() => setRefreshing(false));
  }, [loadScorecard]);

  const shareScorecard = async () => {
    if (!match) return;
    const t1 = match.team1?.name || 'Team 1';
    const t2 = match.team2?.name || 'Team 2';
    // The link opens the full scorecard for anyone — no app needed — and has
    // an "Open in Local Legends" button for those who have it.
    const caption = `🏏 ${t1} vs ${t2}\n${match.score1 || '—'} | ${match.score2 || '—'}\n${match.result || ''}\nFull scorecard: ${matchLink(match.id)}\nvia Local Legends`;
    // Capture the scorecard as an image and share it; fall back to plain text.
    try {
      const uri = await captureRef(shotRef, { format: 'png', quality: 0.95, result: 'tmpfile' });
      await RNShare.open({ url: uri, type: 'image/png', message: caption, failOnCancel: false });
    } catch (e) {
      try { await Share.share({ message: caption }); } catch {}
    }
  };

  const t1 = match?.team1?.name || 'Team 1';
  const t2 = match?.team2?.name || 'Team 2';
  // The match-centre title is one line at 15px carrying two team names and a
  // "v". "D-Vigo-S XI v Chennai Chargers" does not fit and truncates mid-word,
  // which is exactly what a short code is for. Full names everywhere else —
  // the score rows and the squad lists have the room.
  const t1Short = match?.team1?.shortName || t1;
  const t2Short = match?.team2?.shortName || t2;
  const isLive = match?.status === 'live';
  const isCompleted = match?.status === 'completed';
  // Default tab: LIVE while live, SUMMARY right when a match completes (so the
  // awards are the first thing a viewer sees), SCORECARD otherwise — but once
  // the viewer taps a tab themselves, `tab` takes over and stays put across polls.
  // Any player named on this screen opens their profile. `player` is passed
  // through so the profile can paint the name before its fetch returns, the same
  // contract Rankings uses.
  const openPlayer = useCallback((p) => {
    if (!p?.id) return;
    // Carry the sport: the profile hero folds a free-text role into the squad
    // vocabulary, and it can only do that safely once it knows which sport's
    // vocabulary to use.
    navigation?.navigate('PlayerProfile', { playerId: p.id, player: { sport: match?.sport, ...p } });
  }, [navigation, match?.sport]);

  const openTeam = useCallback((t) => {
    if (!t?.id) return;
    navigation?.navigate('TeamProfile', { teamId: t.id });
  }, [navigation]);

  const activeTab = tab || (isLive ? 'live' : isCompleted ? 'summary' : 'scorecard');
  // `icon` is the selected (filled) glyph, `iconIdle` the unselected outline —
  // every one verified present in the MaterialCommunityIcons glyphmap. LIVE and
  // OVERS have no outline twin, so they simply don't change shape.
  const TABS = [
    { key: 'info', label: 'INFO', icon: 'information', iconIdle: 'information-outline' },
    ...(isLive ? [{ key: 'live', label: 'LIVE', icon: 'access-point' }] : []),
    // A finished match keeps its ball-by-ball. The 'live' tab is where the
    // commentary feed lives (LiveTab), and gating it on isLive meant a completed
    // match had no way to read the deliveries at all — the old Live screen always
    // offered them, so consolidating onto this screen would have lost them.
    // Labelled for what it is once the match is over.
    ...(isCompleted ? [
      { key: 'summary', label: 'OVERVIEW', icon: 'view-dashboard', iconIdle: 'view-dashboard-outline' },
      { key: 'live', label: 'COMMENTARY', icon: 'message-text', iconIdle: 'message-text-outline' },
    ] : []),
    { key: 'scorecard', label: 'SCORECARD', icon: 'clipboard-text', iconIdle: 'clipboard-text-outline' },
    { key: 'squads', label: 'SQUADS', icon: 'account-group', iconIdle: 'account-group-outline' },
    { key: 'overs', label: 'OVERS', icon: 'cricket' },
    { key: 'highlights', label: 'HIGHLIGHTS', icon: 'star', iconIdle: 'star-outline' },
  ];
  const activeIndex = Math.max(0, TABS.findIndex((t) => t.key === activeTab));

  // Keep the selected tab on screen. With every tab carrying its name the strip
  // is about twice the width of a phone, and the selection is not always made
  // by tapping it: the default lands on OVERVIEW the moment a match completes,
  // the pager changes it on swipe, and the radial menu jumps to any tab. Any of
  // those could otherwise underline something scrolled out of sight.
  const tabBarRef = useRef(null);
  const tabLayouts = useRef({});

  // ...and one underline that travels to it, rather than a border switching on
  // under a different tab. Both read the same measurements.
  const barX = useSharedValue(0);
  const barW = useSharedValue(0);
  const placed = useRef(false);

  const settleTabs = useCallback((key) => {
    const l = tabLayouts.current[key];
    if (!l) return;
    tabBarRef.current?.scrollTo({ x: Math.max(0, l.x + l.width / 2 - SCREEN_WIDTH / 2), animated: true });
    // The first placement is a jump, not a slide — an underline gliding in from
    // the left edge on open would announce a selection nobody made.
    if (placed.current) {
      barX.value = withSpring(l.x, TAB_SPRING);
      barW.value = withSpring(l.width, TAB_SPRING);
    } else {
      placed.current = true;
      barX.value = l.x;
      barW.value = l.width;
    }
  }, [barX, barW]);

  useEffect(() => { settleTabs(activeTab); }, [activeTab, settleTabs]);
  const barStyle = useAnimatedStyle(() => ({ transform: [{ translateX: barX.value }], width: barW.value }));
  const inningsList = match?.innings || [];
  const selectedInnings = inningsList[inningsTab] || inningsList[0];
  const liveInnings = inningsList[inningsList.length - 1];   // currently-batting innings
  // Accordion: default open = the most recent (currently-batting or last-completed) innings.
  const effectiveExpanded = expandedInnings === null ? inningsList.length - 1 : expandedInnings;
  // "NEED X off Y balls" for the 2nd innings — shown across every tab; the toss
  // (a fixed, non-changing fact) stays confined to the INFO tab only.
  // The chasing side's own squad size — the two teams needn't be the same size.
  const chasingSquad = (match?.squads || []).filter((s) => s.teamId === liveInnings?.battingTeamId).length;
  const chase = computeChase(liveInnings, match?.overs, chasingSquad || 11);
  // Split the win probability onto the two team columns (chasing team = chaseWin).
  const t1Win = chase ? (chase.teamName === t1 ? chase.chaseWin : 100 - chase.chaseWin) : 50;
  const t2Win = 100 - t1Win;
  // Which side is batting right now, and the first-innings status line — the
  // two things the top card answers before anything else is read.
  const battingT1 = !!liveInnings && liveInnings.battingTeamId === match?.team1Id;
  const battingT2 = !!liveInnings && liveInnings.battingTeamId === match?.team2Id;
  const liveLegal = (liveInnings?.oversData || []).reduce((n, o) => n + (o.balls || []).filter((b) => !NON_BALL_EXTRAS.includes(b.extraType)).length, 0);
  const liveLastBall = (() => {
    const ovs = liveInnings?.oversData || [];
    for (let i = ovs.length - 1; i >= 0; i--) { const bs = ovs[i].balls || []; if (bs.length) return bs[bs.length - 1]; }
    return null;
  })();
  // The ball dock's capsule: batting side + score + overs, and this over's balls.
  const dockScore = liveInnings ? {
    team: (liveInnings.battingTeam?.shortName || liveInnings.battingTeam?.name || (battingT1 ? t1Short : t2Short) || '').toUpperCase().slice(0, 14),
    runs: liveInnings.totalRuns || 0,
    wkts: liveInnings.totalWickets || 0,
    overs: `${Math.floor(liveLegal / 6)}.${liveLegal % 6}`,
    // Chasing: what's needed. Setting: the rate. Either way one short line.
    sub: chase && chase.need > 0 ? `Need ${chase.need} off ${chase.ballsLeft}`
      : !chase && liveLegal >= 6 ? `CRR ${(liveInnings.totalRuns / (liveLegal / 6)).toFixed(2)}` : null,
  } : null;
  const dockOverLabel = (() => {
    const ovs = liveInnings?.oversData || [];
    const last = ovs[ovs.length - 1];
    if (!last) return null;
    const runs = (last.balls || []).reduce((n, b) => n + (b.runs || 0) + (b.extras || 0), 0);
    return `OVER ${last.overNumber || ovs.length} · ${runs} RUN${runs === 1 ? '' : 'S'}`;
  })();
  const dockOver = (() => {
    const ovs = liveInnings?.oversData || [];
    const last = ovs[ovs.length - 1];
    if (!last) return [];
    return (last.balls || []).map((b) => ({
      label: ballLabel(b).replace('+W', '').replace(/^0$/, '•') || '•',
      kind: b.isWicket ? 'wicket' : isSix(b) ? 'six' : isBoundary(b) ? 'four' : null,
      extra: NON_BALL_EXTRAS.includes(b.extraType),
      dot: !b.isWicket && !b.extraType && !b.runs,
    }));
  })();
  const liveStatus = isLive && liveInnings && !chase && !match?.result && liveLegal > 0 ? {
    team: liveInnings.battingTeam?.name || (battingT1 ? t1 : t2),
    overs: `${Math.floor(liveLegal / 6)}.${liveLegal % 6}${(liveInnings.oversLimit || match?.overs) ? ` / ${liveInnings.inningNumber > 100 ? 1 : (liveInnings.oversLimit || match.overs)}` : ''}`,
    crr: (liveInnings.totalRuns / (liveLegal / 6)).toFixed(2),
  } : null;

  // Keep the swipeable pager in sync with the active tab for the initial default
  // and tab-bar taps. Skip it while a finger swipe is driving the pager — issuing
  // an animated scrollTo mid-gesture fights the native paging and causes a stutter
  // (the swipe already lands on the right page and updates `tab` on its own).
  useEffect(() => {
    if (swipingRef.current) return;
    const idx = TABS.findIndex((t) => t.key === activeTab);
    if (idx >= 0) pagerRef.current?.scrollTo({ x: idx * SCREEN_WIDTH, y: 0, animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, isLive]);

  // Header crossfade (see the title in the render). On LIVE it follows the
  // page's scroll past the score card; elsewhere the score shows outright.
  const onLiveTab = activeTab === 'live';
  const headerScoreOpacity = onLiveTab
    ? liveY.interpolate({ inputRange: [liveCardH * 0.5, liveCardH], outputRange: [0, 1], extrapolate: 'clamp' })
    : 1;
  const headerTitleOpacity = onLiveTab
    ? liveY.interpolate({ inputRange: [liveCardH * 0.5, liveCardH], outputRange: [1, 0], extrapolate: 'clamp' })
    : 0;

  if (loading) {
    // Skeleton of the score header + a few commentary rows — reads as "the
    // scorecard is coming" instead of a lone spinner on a blank screen.
    const sk = [DS.surfaceHigh, DS.surfaceHighest];
    // A header above the placeholder, so there's a way back while it loads.
    return (
      <View style={{ flex: 1, backgroundColor: DS.bg }}>
      <ScreenHeader title="Scorecard" />
      <View style={styles.scLoad}>
        <Skeleton width={210} height={20} radius={6} colors={sk} style={{ marginBottom: 26 }} />
        <View style={styles.scLoadTeams}>
          <View style={styles.scLoadTeam}><Skeleton width={44} height={44} radius={12} colors={sk} /><Skeleton width={72} height={12} radius={4} colors={sk} /></View>
          <Skeleton width={92} height={30} radius={6} colors={sk} />
          <View style={styles.scLoadTeam}><Skeleton width={44} height={44} radius={12} colors={sk} /><Skeleton width={72} height={12} radius={4} colors={sk} /></View>
        </View>
        <View style={styles.scLoadChips}>
          {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} width={30} height={30} radius={8} colors={sk} />)}
        </View>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={styles.scLoadRow}>
            <Skeleton width={30} height={12} radius={4} colors={sk} />
            <Skeleton width={i % 2 ? 210 : 160} height={12} radius={4} colors={sk} />
          </View>
        ))}
      </View>
      </View>);
  }

  if (!match) {
    return (
      <View style={{ flex: 1, backgroundColor: DS.bg }}>
        <ScreenHeader title="Scorecard" />
        {/not found/i.test(loadError || '')
          ? <EmptyState icon="cricket" title="This match doesn't exist"
              subtitle="It may have been deleted, or the link is out of date." />
          : <EmptyState icon="cloud-off-outline" title="Couldn't load the scorecard"
              subtitle="Check your connection and try again."
              action={{ label: 'Try again', icon: 'refresh', onPress: () => loadScorecard(true) }} />}
      </View>);

  }

  return (
    <View style={styles.container}>
      <CelebrationOverlay celebration={celebration} onDone={() => setCelebration(null)} DS={DS} />
      <OverEndBanner data={overEndBanner} onDone={() => setOverEndBanner(null)} DS={DS} />
      {/* Match-center header: back + match title + live badge, tabs directly below — one bar */}
      <View style={[styles.matchHeader, { paddingTop: insets.top + 8 }]}>
        <View style={styles.matchHeaderTop}>
          {navigation &&
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={() => navigation.goBack()} style={styles.backBtn}>
              <Icon name="arrow-left" size={22} color={DS.textPrimary} />
            </TouchableOpacity>
          }
          {/* "Team v Team" while the LIVE card shows the scores; the scores
              themselves, on one line, once it has scrolled away — and on every
              other tab, which had no score on screen at all. One element for
              VoiceOver, whichever is showing. */}
          <View style={styles.headerTitleWrap} accessible accessibilityRole="header"
            accessibilityLabel={`${t1} ${match.score1 || (isLive && battingT2 ? 'yet to bat' : 'no score')}, ${t2} ${match.score2 || (isLive && battingT1 ? 'yet to bat' : 'no score')}`}>
            <Animated.Text style={[styles.matchHeaderTitle, { opacity: headerTitleOpacity }]} numberOfLines={1}>
              {t1Short} <Text style={styles.matchHeaderVs}>v</Text> {t2Short}
            </Animated.Text>
            <Animated.Text style={[styles.matchHeaderTitle, styles.headerCompact, { opacity: headerScoreOpacity }]}
              numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.1}>
              <Text style={isLive && battingT2 ? styles.matchHeaderVs : null}>{teamCode(match.team1 || t1)} {match.score1 || '—'}</Text>
              <Text style={styles.matchHeaderVs}>{'  ·  '}</Text>
              <Text style={isLive && battingT1 ? styles.matchHeaderVs : null}>{teamCode(match.team2 || t2)} {match.score2 || '—'}</Text>
            </Animated.Text>
          </View>
          {/* The match's stream. Our own (phone → Cloudflare Stream) plays in-app;
              a YouTube / Facebook link opens their app — they publish no stream
              a native player may embed. */}
          {!!match?.streamUrl && /^https:\/\//.test(match.streamUrl) && (
            <TouchableOpacity accessibilityRole="link" accessibilityLabel={`Watch on ${STREAM_NAME[streamKind(match.streamUrl)]}`}
              hitSlop={6} style={styles.watchBtn}
              onPress={openWatch}>
              <Icon name={STREAM_ICON[streamKind(match.streamUrl)]} size={14} color={DS.white} />
              <Text style={styles.watchBtnText}>{isLive ? 'WATCH LIVE' : 'WATCH'}</Text>
            </TouchableOpacity>
          )}
          {isLive
            ? <View style={styles.liveBadge}><View style={styles.liveBadgeDot} /><Text style={styles.liveBadgeText}>LIVE</Text></View>
            : <View style={{ width: 26 }} />}
        </View>

        {/* Every tab names itself. It used to hide the label on all but the
            selected one, which meant six of the seven tabs were an icon and
            nothing else — and a clipboard, a card of people and a bat don't say
            "SCORECARD", "SQUADS" and "OVERS" to anyone who hasn't already
            learnt them. The strip is wider than the screen now, so it scrolls,
            and the active tab is scrolled into view (see below) because it
            changes on its own: a completed match opens on OVERVIEW and the
            radial menu jumps straight to any of them. */}
        <ScrollView ref={tabBarRef} horizontal showsHorizontalScrollIndicator={false}
          style={styles.matchTabBar} contentContainerStyle={styles.matchTabBarContent}>
          {TABS.map((t) => (
            <MatchTab key={t.key} tab={t} active={activeTab === t.key} styles={styles} DS={DS}
              onPress={() => { haptic.tick(); setTab(t.key); }}
              onLayout={(e) => {
                tabLayouts.current[t.key] = e.nativeEvent.layout;
                // The first measurement arrives after the first paint, so the
                // underline is placed from here too — otherwise it would have
                // nothing to sit under until the tab was changed.
                if (t.key === activeTab) settleTabs(t.key);
              }} />
          ))}
          <Reanimated.View style={[styles.tabIndicator, barStyle]} pointerEvents="none" />
        </ScrollView>
      </View>

      <View ref={shotRef} collapsable={false} style={{ flex: 1, backgroundColor: DS.bg }}>
        {/* Chase line ("NEED X off Y balls") — non-live tabs only; on the LIVE tab
            it lives inside the combined score/win card below. The toss (a fixed
            fact) stays confined to the INFO tab. */}
        {chase && chase.need > 0 && activeTab !== 'live' && match?.status !== 'completed' &&
          <View style={styles.chaseRow}>
            <Icon name="target" size={13} color={DS.coral} />
            <Text style={styles.tossSummaryLine} numberOfLines={1}>
              {chase.teamName} need {chase.need} off {chase.ballsLeft} ball{chase.ballsLeft !== 1 ? 's' : ''}
            </Text>
          </View>
        }


        {/* Swipeable tab content — one page per tab, in sync with the tab bar above:
            a tap scrolls the pager (see the useEffect on `activeTab`), and a swipe
            here updates `tab` on scroll-end so the tab bar highlight follows along. */}
        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          style={{ flex: 1 }}
          // Render already scrolled to the active page from the very first frame —
          // without this, the ScrollView paints at x=0 (the INFO page) for a beat
          // before the sync effect's animated scrollTo catches up, so a first-time
          // viewer briefly sees INFO's content under the LIVE tab's highlight.
          contentOffset={{ x: activeIndex * SCREEN_WIDTH, y: 0 }}
          onScrollBeginDrag={() => { swipingRef.current = true; }}
          // As the finger drags past a page's centre, move the active tab so the
          // bar's highlight + label track the swipe in real time (feels connected),
          // not just at the end. The effect above is guarded so this doesn't
          // trigger a competing programmatic scroll.
          scrollEventThrottle={16}
          onScroll={(e) => {
            if (!swipingRef.current) return;
            const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
            const key = TABS[idx]?.key;
            if (key && key !== activeTab) setTab(key);
          }}
          onScrollEndDrag={() => { swipingRef.current = false; }}
          onMomentumScrollEnd={(e) => {
            swipingRef.current = false;
            const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
            const key = TABS[idx]?.key;
            if (key && key !== activeTab) setTab(key);
          }}
        >
          {TABS.map((t, ti) => {
            // Windowing: only the active tab and its immediate neighbours build
            // their (heavy) content. Off-screen tabs render an empty page of the
            // right width so the pager geometry is intact but a poll doesn't
            // re-render every tab's tables/charts at once. Swiping to a neighbour
            // shows content instantly; a far tap fills in when it becomes active.
            const near = Math.abs(ti - activeIndex) <= 1;
            return (
            <Animated.ScrollView key={t.key} style={{ width: SCREEN_WIDTH }} showsVerticalScrollIndicator={false}
              onScroll={t.key === 'live' ? onLiveScroll : undefined} scrollEventThrottle={16}
              // Clearance only while the LiveBall is down there — it is drawn
              // for a live match and nothing else, so a finished scorecard
              // would otherwise end in ~90pt of space kept clear for something
              // that is not there.
              // The score capsule reaches ~100pt up and the ball ~125pt, so keep
              // at least that clear even where the tab bar reports less.
              contentContainerStyle={{ paddingTop: 12, paddingBottom: (isLive ? Math.max(tabClear, 128) : 0) + 12 }}
              refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />}>
              {near && <>
              {/* LIVE: both team scores + chase + win probability. It scrolls with
                  the page now; the header picks the score up as it leaves. */}
              {t.key === 'live' && (
                <View style={styles.liveTopCard}
                  onLayout={(e) => { const { y, height } = e.nativeEvent.layout; setLiveCardH(y + height); }}>
                <View style={styles.liveScoreRow}>
                  <View style={styles.scoreTeam}>
                    <HexAvatar size={34} color={DS.lime}><Text style={styles.scoreAvatarText}>{t1[0]}</Text></HexAvatar>
                    <View style={[{ flex: 1 }, isLive && battingT2 && styles.scoreDim]}>
                      <View style={styles.scoreNameRow}>
                        {isLive && battingT1 && <View style={styles.battingDot} />}
                        <Text style={[styles.scoreTeamName, isLive && battingT1 && styles.scoreTeamBatting]} numberOfLines={1}>{t1}</Text>
                      </View>
                      {match.score1
                        ? <Text style={styles.scoreValue} numberOfLines={1}>{match.score1}</Text>
                        : <Text style={[styles.scoreValue, isLive && styles.scoreYet]} numberOfLines={1}>{isLive && battingT2 ? 'Yet to bat' : '—'}</Text>}
                    </View>
                  </View>
                  <View style={styles.scoreVs}><Text style={styles.scoreVsText}>VS</Text></View>
                  <View style={[styles.scoreTeam, styles.scoreTeamRight]}>
                    <View style={[{ flex: 1 }, isLive && battingT1 && styles.scoreDim]}>
                      <View style={[styles.scoreNameRow, { justifyContent: 'flex-end' }]}>
                        <Text style={[styles.scoreTeamName, { textAlign: 'right' }, isLive && battingT2 && styles.scoreTeamBatting]} numberOfLines={1}>{t2}</Text>
                        {isLive && battingT2 && <View style={styles.battingDot} />}
                      </View>
                      {match.score2
                        ? <Text style={[styles.scoreValue, styles.scoreValueRight]} numberOfLines={1}>{match.score2}</Text>
                        : <Text style={[styles.scoreValue, styles.scoreValueRight, isLive && styles.scoreYet]} numberOfLines={1}>{isLive && battingT1 ? 'Yet to bat' : '—'}</Text>}
                    </View>
                    <HexAvatar size={34} color={DS.blue}><Text style={styles.scoreAvatarText}>{t2[0]}</Text></HexAvatar>
                  </View>
                </View>

                {liveStatus &&
                  <View style={styles.liveStatusRow}>
                    <Text style={styles.liveStatusText} numberOfLines={1}>
                      <Text style={styles.liveStatusStrong}>{liveStatus.team}</Text> batting · {liveStatus.overs} ov · CRR <Text style={styles.liveStatusStrong}>{liveStatus.crr}</Text>
                    </Text>
                    {liveLastBall && (
                      <View style={[styles.lastBallPill,
                        liveLastBall.isWicket && { backgroundColor: CK.wicket },
                        !liveLastBall.isWicket && isSix(liveLastBall) && { backgroundColor: CK.six },
                        !liveLastBall.isWicket && !isSix(liveLastBall) && isBoundary(liveLastBall) && { backgroundColor: CK.four }]}>
                        <Text style={[styles.lastBallText, (liveLastBall.isWicket || isBoundary(liveLastBall)) && { color: DS.bg }]}>
                          {ballLabel(liveLastBall)}
                        </Text>
                      </View>
                    )}
                  </View>
                }

                {chase && chase.need > 0 && !match.result &&
                  <View style={styles.liveChaseWrap}>
                    <Text style={styles.liveChaseHeadline} numberOfLines={1}>
                      {chase.teamName} need <Text style={styles.chaseNeed}>{chase.need}</Text> off <Text style={styles.chaseNeed}>{chase.ballsLeft}</Text> ball{chase.ballsLeft !== 1 ? 's' : ''}
                    </Text>
                    <View style={styles.winBarSplit}>
                      <View style={{ width: `${t1Win}%`, backgroundColor: DS.lime }} />
                      <View style={{ width: `${t2Win}%`, backgroundColor: DS.blue }} />
                    </View>
                    <View style={styles.winLabelRow}>
                      <Text style={[styles.winPct, { color: DS.lime }]}>{t1Win}%</Text>
                      <Text style={styles.liveRates} numberOfLines={1}>
                        CRR <Text style={styles.chaseRateNum}>{chase.crr.toFixed(2)}</Text>   RRR <Text style={styles.chaseRateNum}>{chase.rrr === Infinity ? '—' : chase.rrr.toFixed(2)}</Text>   {chase.wktsLeft} wkt{chase.wktsLeft !== 1 ? 's' : ''}
                      </Text>
                      <Text style={[styles.winPct, { color: DS.blue }]}>{t2Win}%</Text>
                    </View>
                  </View>
                }

                {match.result &&
                  <View style={styles.liveResultPill}>
                    <Icon name={match.status === 'completed' ? 'trophy-variant' : 'trophy'} size={15} color={DS.lime} />
                    <Text style={styles.liveResultText} numberOfLines={2}>{match.result}</Text>
                  </View>
                }
              </View>
              )}
              <View style={styles.body}>
                {t.key === 'info' && <InfoTab match={match} />}

                {t.key === 'live' && <LiveTab innings={liveInnings} squads={match.squads} totalOvers={match.overs} status={match.status} onPlayer={openPlayer} checkedAtRef={checkedAtRef} />}

                {/* Two innings, one at a time — a local view toggle, which is
                    what the shared segment is for. Was a private lime-filled
                    pill: the last tab row in the app still doing that. */}
                {t.key === 'overs' && inningsList.length > 1 &&
                  <View style={[C.segment, { marginBottom: 4 }]}>
                    {inningsList.map((inn, i) => {
                      const active = inningsTab === i;
                      return (
                        <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(active) }} key={inn.id || i} style={[C.segBtn, active && C.segBtnOn, { flexDirection: 'column', gap: 1 }]}
                          onPress={() => setInningsTab(i)}>
                          <Text style={[C.segText, active && C.segTextOn, { fontSize: typeScale.caption.fontSize, fontWeight: '900' }]} numberOfLines={1}>
                            {(inn.battingTeam?.name || `Innings ${i + 1}`).toUpperCase()}
                          </Text>
                          <Text style={[C.segText, active && C.segTextOn, { fontSize: type.micro.fontSize }]}>{inn?.inningNumber > 100 ? inningsName(inn, i) : `${inningsName(inn, i)} inns`}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                }

                {t.key === 'scorecard' &&
                  (inningsList.length > 0 ?
                    <View style={{ gap: 12 }}>
                      {inningsList.map((inn, i) => (
                        <InningsScorecard
                          key={inn.id || i}
                          innings={inn}
                          index={i}
                          squads={match.squads}
                          totalOvers={match.overs}
                          expanded={inningsList.length === 1 || effectiveExpanded === i}
                          collapsible={inningsList.length > 1}
                          onToggle={() => setExpandedInnings(effectiveExpanded === i ? -1 : i)}
                          onPlayer={openPlayer}
                        />
                      ))}
                      <WormChart innings1={inningsList[0]} innings2={inningsList[1]} totalOvers={match.overs} />
                      <ManhattanChart innings1={inningsList[0]} innings2={inningsList[1]} totalOvers={match.overs} />
                    </View>
                    : <Text style={styles.emptyTabText}>No play yet.</Text>)}

                {t.key === 'overs' &&
                  (selectedInnings ? <InningsOvers innings={selectedInnings} /> : <Text style={styles.emptyTabText}>No overs yet.</Text>)}

                {t.key === 'summary' && <SummaryTab matchId={matchId} match={match} onPlayer={openPlayer} onTeam={openTeam} />}

                {t.key === 'squads' && <SquadsTab match={match} onPlayer={openPlayer} onTeam={openTeam} />}

                {t.key === 'highlights' && <HighlightsTab match={match} />}
              </View>
              <BrandLogo scale={0.75} />

              {/* WhatsApp Share */}
              <TouchableOpacity accessibilityRole="button" style={styles.shareBtn} onPress={shareScorecard}>
                <Icon name="whatsapp" size={20} color={DS.white} />
                <Text style={styles.shareBtnText}>Share Scorecard</Text>
              </TouchableOpacity>

              <View style={{ height: 32 }} />
              </>}
            </Animated.ScrollView>
          );
          })}
        </ScrollView>
      </View>

      {/* FOUR / SIX / WICKET stinger — plays off the same event as the ball. */}
      {(match?.status === 'live' || linger) && <EventSound event={ballEvent} />}

      <LiveVideoModal visible={videoOpen} matchId={match?.id} title={`${t1Short} v ${t2Short}`} onClose={() => setVideoOpen(false)} />

      {/* Phase 4 — live spectator companion: dock is locked away, the ball
          persists bottom-centre, reacts to every delivery and opens the
          radial quick menu (jumps between the tabs above). */}
      {(match?.status === 'live' || linger) && (
        <LiveBall
          event={ballEvent}
          size={80}
          score={dockScore}
          thisOver={dockOver}
          overLabel={dockOverLabel}
          onScorePress={() => setTab('live')}
          menuItems={[
            ...TABS.filter((t) => ['live', 'scorecard', 'overs', 'highlights'].includes(t.key))
              .map((t) => ({ key: t.key, icon: t.icon, label: t.label, onPress: () => setTab(t.key) })),
            ...(match?.streamUrl && /^https:\/\//.test(match.streamUrl)
              ? [{ key: 'watch', icon: STREAM_ICON[streamKind(match.streamUrl)], label: 'WATCH', onPress: openWatch }]
              : []),
            { key: 'share', icon: 'share-variant', label: 'SHARE', onPress: shareScorecard },
          ]}
        />
      )}
    </View>);

}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.bg },
  scLoad: { flex: 1, backgroundColor: DS.bg, paddingTop: 16, paddingHorizontal: 16 },
  scLoadTeams: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 28 },
  scLoadTeam: { alignItems: 'center', gap: 8 },
  scLoadChips: { flexDirection: 'row', gap: 8, marginBottom: 26 },
  scLoadRow: { flexDirection: 'row', gap: 12, marginBottom: 18 },
  errorText: { fontSize: typeScale.body.fontSize, color: DS.textMuted, marginTop: 12, fontWeight: '600' },

  // Match-center header — one bar: back/title/live row, tabs row directly under it
  matchHeader: {
    backgroundColor: DS.surfaceLow,
    paddingTop: 52,
    borderBottomWidth: 1, borderBottomColor: DS.line,
  },
  matchHeaderTop: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    paddingBottom: 12, paddingHorizontal: 16,
  },
  matchHeaderTitle: { fontSize: type.subhead.fontSize, fontWeight: '800', color: DS.textPrimary, fontVariant: ['tabular-nums'] },
  headerTitleWrap: { flex: 1, justifyContent: 'center', minHeight: 22 },
  headerCompact: { position: 'absolute', left: 0, right: 0 },
  matchHeaderVs: { color: DS.textMuted, fontWeight: '700' },
  backBtn: { padding: 4 },
  liveBadge: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: DS.tintDanger, borderRadius: radiusScale.md,
    paddingHorizontal: 9, paddingVertical: 4,
  },
  liveBadgeDot: { width: 6, height: 6, borderRadius: radiusScale.full, backgroundColor: DS.live },
  liveBadgeText: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.live, letterSpacing: 0.6 },
  watchBtn: {
    flexDirection: 'row', alignItems: 'center', gap: space.xs, backgroundColor: DS.live,
    borderRadius: radiusScale.md, paddingHorizontal: 10, paddingVertical: 5,
  },
  watchBtnText: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.white, letterSpacing: 0.6 },

  // Match-center tab bar — icon + name on every tab.
  matchTabBar: { backgroundColor: DS.surface },
  matchTabBarContent: { flexDirection: 'row', flexGrow: 1, justifyContent: 'space-around', alignItems: 'center' },
  matchTab: {
    // Tighter than when only one tab carried text — seven labels have to fit
    // without the strip becoming a marathon, and the touch target is still 44pt.
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 12, paddingHorizontal: 11,
    // Reserves the row the travelling underline draws in, so nothing shifts.
    marginBottom: 2,
  },
  tabIndicator: { position: 'absolute', left: 0, bottom: 0, height: 2, borderRadius: radiusScale.full, backgroundColor: DS.lime },
  matchTabText: { fontSize: typeScale.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 0.5 },
  matchTabTextActive: { color: DS.lime },

  // Score summary
  scoreTeam: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  scoreTeamRight: { justifyContent: 'flex-end' },
  scoreAvatarText: { fontSize: type.callout.fontSize, fontWeight: '900', color: DS.white },
  scoreTeamName: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, fontWeight: '700' },
  scoreValue: { fontSize: type.headline.fontSize, fontWeight: '900', color: DS.lime, letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  scoreNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  scoreTeamBatting: { color: DS.textPrimary },
  scoreDim: { opacity: 0.55 },
  // "Yet to bat" is a status, not a score: smaller and grey so it doesn't
  // read as loudly as the runs on the other side.
  scoreYet: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 0, marginTop: 3 },
  battingDot: { width: 7, height: 7, borderRadius: radiusScale.full, backgroundColor: DS.live },
  liveStatusRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderTopWidth: 1, borderTopColor: DS.line, paddingTop: 10 },
  liveStatusText: { flex: 1, fontSize: type.caption.fontSize, color: DS.textMuted, fontWeight: '600', fontVariant: ['tabular-nums'] },
  liveStatusStrong: { color: DS.textPrimary, fontWeight: '900' },
  lastBallPill: { minWidth: 26, paddingHorizontal: 6, paddingVertical: 3, borderRadius: radiusScale.sm, backgroundColor: DS.surfaceHigh, alignItems: 'center' },
  lastBallText: { fontSize: typeScale.micro.fontSize, fontWeight: '900', color: DS.textPrimary },
  scoreValueRight: { textAlign: 'right', color: DS.blue },
  scoreVs: { paddingHorizontal: 8 },
  scoreVsText: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 1 },
  chaseRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, marginTop: 12 },
  tossSummaryLine: { fontSize: type.caption.fontSize, fontWeight: '600', color: DS.textMuted, textAlign: 'center' },

  // Result

  body: { paddingHorizontal: 16, gap: 16, marginTop: 8 },
  emptyTabText: { fontSize: typeScale.footnote.fontSize, color: DS.textMuted, textAlign: 'center', paddingVertical: 24 },

  // Team / innings tabs

  // Innings card
  inningsCard: {
    backgroundColor: DS.surface, borderRadius: radiusScale.lg, overflow: 'hidden',
    paddingBottom: 8
  },

  sectionHeaderRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 14, paddingVertical: 12,
    backgroundColor: DS.surfaceHighest
  },
  sectionHeaderLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inningsIndicator: {
    width: 4, height: 18, borderRadius: radiusScale.full, backgroundColor: DS.lime
  },
  sectionHeaderText: {
    fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textPrimary, letterSpacing: 0.8
  },
  inningsLabel: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: DS.textMuted, letterSpacing: 0.5 },
  inningsScoreBanner: {
    flexDirection: 'row', alignItems: 'baseline', gap: 6,
    paddingHorizontal: 14, paddingVertical: 8
  },
  inningsScore: { fontSize: typeScale.title1.fontSize, fontWeight: '900', color: DS.textPrimary },
  rainNote: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textMuted, paddingHorizontal: 16, paddingBottom: 8 },
  inningsOvers: { fontSize: typeScale.caption.fontSize, color: DS.textMuted },

  // Table
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: DS.surfaceHighest,
    paddingVertical: 6, paddingHorizontal: 10
  },
  tableRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 7, paddingHorizontal: 10 },
  tableRowAlt: { backgroundColor: DS.surfaceHighest },
  // 11pt, so no tracking: "ECON" has to fit the 32pt stat column on one line.
  headerCell: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.textMuted, letterSpacing: 0 },
  cell: { fontSize: type.caption.fontSize, color: DS.textVariant, fontVariant: ['tabular-nums'] },
  // Name column takes ALL remaining width; the stat columns are fixed-narrow
  // (they only ever hold 1–4 chars) so full player names fit without truncation.
  nameCol: { flex: 1, minWidth: 0 },
  nameCell: { flexDirection: 'row', alignItems: 'center' },
  rowAvatar: { marginRight: 6 },
  numCol: { width: 32, textAlign: 'center' },
  batterName: { fontSize: type.footnote.fontSize, fontWeight: '700', color: DS.textPrimary },
  batterNameRow: { flexDirection: 'row', alignItems: 'center' },
  strikerStar: { color: DS.lime, fontWeight: '900' },
  bowlerName: { fontSize: type.footnote.fontSize, fontWeight: '700', color: DS.textPrimary },
  howOut: { fontSize: type.micro.fontSize, color: DS.coral, marginTop: 1 },
  notOut: { fontSize: type.micro.fontSize, color: DS.lime, marginTop: 1 },
  highlight: { color: DS.lime, fontWeight: '800' },
  yetToBatRow: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 12, paddingTop: 8 },
  yetToBatLabel: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: DS.textMuted },
  yetToBatNames: { fontSize: typeScale.micro.fontSize, color: DS.textVariant, flex: 1 },

  extrasRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: DS.line, marginTop: 4 },
  extrasLabel: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textMuted, width: 52 },
  extrasDetail: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, flex: 1 },
  extrasVal: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.textPrimary },
  totalRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.sm },
  totalLabel: { fontSize: typeScale.footnote.fontSize, fontWeight: '900', color: DS.textPrimary, width: 52, letterSpacing: 0.5 },
  totalDetail: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, flex: 1 },
  totalVal: { fontSize: typeScale.body.fontSize, fontWeight: '900', color: DS.lime },
  fowBox: { paddingHorizontal: 12, paddingTop: 10 },
  fowTitle: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 1, marginBottom: 4 },
  fowText: { fontSize: typeScale.micro.fontSize, color: DS.coral, lineHeight: 18 },

  // Powerplay + Partnerships (SCORECARD tab)
  subHeaderRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: DS.surfaceHighest, paddingHorizontal: 14, paddingVertical: 9, marginTop: 12,
  },
  subHeaderText: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textPrimary, letterSpacing: 0.6 },
  subHeaderCols: { flexDirection: 'row', gap: 18 },
  ppColLabel: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.textMuted, letterSpacing: 0.4, minWidth: 44, textAlign: 'right' },
  ppRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 10 },
  ppLabel: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textPrimary },
  ppOvers: { fontSize: type.footnote.fontSize, color: DS.textVariant, minWidth: 44, textAlign: 'right' },
  ppRuns: { fontSize: type.footnote.fontSize, fontWeight: '800', color: DS.textPrimary, minWidth: 44, textAlign: 'right' },
  pnrRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 },
  pnrSide: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  pnrName: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textPrimary, flexShrink: 1 },
  pnrFig: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: DS.textMuted },
  pnrMid: { paddingHorizontal: 8 },
  pnrTotal: { fontSize: typeScale.caption.fontSize, fontWeight: '900', color: DS.lime, minWidth: 52, textAlign: 'center' },

  // Over-by-over timeline (OVERS tab)
  overLineNum: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textPrimary },
  overLineBalls: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  // OVERS tab — one block per over (header + optional shared-bowler list + chips)
  overBlock: { paddingHorizontal: 12, paddingVertical: 9, borderTopWidth: 1, borderTopColor: DS.line, gap: 7 },
  overBlockHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  overBowlerSingle: { flex: 1, fontSize: typeScale.caption.fontSize, fontWeight: '600', color: DS.textVariant },
  overBlockRuns: { marginLeft: 'auto', fontSize: type.footnote.fontSize, fontWeight: '800', color: DS.lime },
  overShared: { gap: 2, paddingLeft: 2 },
  overSharedItem: { fontSize: typeScale.caption.fontSize, fontWeight: '600', color: DS.textVariant },
  ballChip: { minWidth: 22, paddingHorizontal: 5, paddingVertical: 3, borderRadius: radiusScale.sm, backgroundColor: DS.surfaceHigh, alignItems: 'center' },
  ballChipW: { backgroundColor: DS.live },
  ballChipBoundary: { backgroundColor: DS.lime },
  ballChipExtra: { backgroundColor: DS.tintDanger },
  ballChipText: { fontSize: typeScale.micro.fontSize, fontWeight: '800', color: DS.textPrimary },

  // LIVE tab: current-over box
  // Chase strip (2nd-innings LIVE tab)
  chaseNeed: { fontWeight: '900', color: DS.lime },
  chaseRateNum: { fontWeight: '900', color: DS.textPrimary },
  winLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },

  // Combined LIVE-tab card: scores + chase + win probability, minimal + enhanced.
  liveTopCard: { backgroundColor: DS.surface, borderRadius: radiusScale.lg, marginHorizontal: 16, marginTop: 10, padding: 12, gap: 10 },
  liveScoreRow: { flexDirection: 'row', alignItems: 'center' },
  liveChaseWrap: { gap: 6, borderTopWidth: 1, borderTopColor: DS.line, paddingTop: 10 },
  liveChaseHeadline: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textPrimary, textAlign: 'center' },
  winBarSplit: { flexDirection: 'row', height: 8, borderRadius: radiusScale.full, overflow: 'hidden', backgroundColor: DS.surfaceHighest },
  winPct: { fontSize: type.caption.fontSize, fontWeight: '900', fontVariant: ['tabular-nums'] },
  liveRates: { flex: 1, fontSize: typeScale.micro.fontSize, color: DS.textMuted, fontWeight: '600', textAlign: 'center' },
  liveResultPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderTopWidth: 1, borderTopColor: DS.line, paddingTop: 12 },
  liveResultText: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.textPrimary, flexShrink: 1, textAlign: 'center' },

  liveBox: { backgroundColor: DS.surface, borderRadius: radiusScale.lg, padding: 14, gap: 10 },
  liveBoxHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  liveBoxOver: { fontSize: typeScale.callout.fontSize, fontWeight: '900', color: DS.textPrimary },
  liveBoxScore: { fontSize: typeScale.body.fontSize, fontWeight: '900', color: DS.lime },
  liveBallRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveOverRuns: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, marginLeft: 4 },
  liveFigRow: {
    flexDirection: 'row', justifyContent: 'space-between', gap: 10,
    borderTopWidth: 1, borderTopColor: DS.line, paddingTop: 10,
  },
  liveFigText: { fontSize: typeScale.caption.fontSize, color: DS.textVariant, fontWeight: '600' },
  liveFigNum: { fontWeight: '900', color: DS.textPrimary },
  partnershipText: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, fontWeight: '600', marginTop: -2 },
  freshRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 },
  freshDot: { width: 6, height: 6, borderRadius: radiusScale.full },
  freshText: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, fontWeight: '700' },
  breakCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: DS.surface, borderRadius: radiusScale.lg, padding: 14, borderWidth: 1, borderColor: DS.line },
  breakTitle: { fontSize: typeScale.callout.fontSize, fontWeight: '900', color: DS.textPrimary },
  breakSub: { fontSize: typeScale.caption.fontSize, color: DS.textVariant, marginTop: 2 },
  miniTable: { borderTopWidth: 1, borderTopColor: DS.line, paddingTop: 10 },
  miniHead: { flexDirection: 'row', alignItems: 'center', paddingBottom: 4 },
  miniHeadText: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 0.4 },
  miniRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5 },
  miniName: { flex: 1, paddingRight: 6 },
  miniNameText: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textPrimary },
  miniCol: { width: 30, textAlign: 'right' },
  miniColWide: { width: 44, textAlign: 'right' },
  miniNum: { fontSize: type.footnote.fontSize, color: DS.textVariant, fontWeight: '600', fontVariant: ['tabular-nums'] },
  miniStrong: { color: DS.textPrimary, fontWeight: '900' },
  liveFacts: { borderTopWidth: 1, borderTopColor: DS.line, paddingTop: 10, gap: 4 },
  liveFact: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, fontWeight: '600', lineHeight: 17 },
  projCard: { backgroundColor: DS.surface, borderRadius: radiusScale.lg, padding: 14, gap: 10 },
  sectionLabel: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.textMuted, letterSpacing: 1 },
  projRow: { flexDirection: 'row', gap: 8 },
  projCell: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh },
  projScore: { fontSize: typeScale.headline.fontSize, fontWeight: '900', color: DS.textPrimary },
  projRate: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.textMuted, marginTop: 2 },
  recentOver: { paddingHorizontal: 10, paddingVertical: 8, borderRadius: radiusScale.md, backgroundColor: DS.surfaceHigh, gap: 4, minWidth: 96 },
  recentOverNo: { fontSize: typeScale.micro.fontSize, fontWeight: '900', color: DS.textPrimary },
  recentOverRuns: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.textMuted },

  // LIVE tab: end-of-over summaries
  // End-of-over summary block, threaded inline into the ball-by-ball feed — a
  // tinted band so it reads as a divider between overs.
  commentaryOverEnd: { backgroundColor: DS.surfaceHighest, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderBottomWidth: 1, borderColor: DS.line, gap: 4 },
  // gap, not space-between: the head now holds four things (over, score, a
  // spacer, the sequence) and space-between pushed the over number and the
  // score flush against each other — "Over 7173/2".
  overEndHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  overEndTitle: { fontSize: type.footnote.fontSize, fontWeight: '800', color: DS.textPrimary },
  overEndTotal: { fontSize: typeScale.footnote.fontSize, fontWeight: '900', color: DS.lime },
  overEndLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  overEndSub: { flex: 1, fontSize: type.caption.fontSize, color: DS.textVariant, fontWeight: '600' },

  // LIVE tab: ball-by-ball commentary
  commentaryBox: { backgroundColor: DS.surface, borderRadius: radiusScale.lg, paddingVertical: 4 },
  commentaryRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderTopColor: DS.line },
  // Fixed-width gutter so the ball numbers line up down the feed and the badge
  // sits under its own ball rather than pushing the text around.
  commentaryGutter: { width: 34, alignItems: 'flex-start', gap: 4 },
  commentaryLabel: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textMuted },
  commentaryText: { flex: 1, fontSize: typeScale.footnote.fontSize, color: DS.textVariant, lineHeight: 19 },
  commentaryWho: { color: DS.textMuted },
  commentaryOutcome: { fontWeight: '800', color: DS.textPrimary },
  ballBadge: { width: 22, height: 22, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center' },
  ballBadgeText: { fontSize: typeScale.micro.fontSize, fontWeight: '900', color: DS.white },
  dismissalText: { marginTop: 5, fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textPrimary },

  // The over as it was bowled, on the over card.
  overSeqRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  overSeqBall: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textVariant, fontVariant: ['tabular-nums'] },
  overSeqRuns: { fontSize: type.caption.fontSize, color: DS.textMuted, marginLeft: 2 },

  // Moments that are not a ball: a milestone reached, a batter walking out.
  milestoneRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingHorizontal: 14, paddingVertical: 9,
    borderTopWidth: 1, borderTopColor: DS.line, backgroundColor: DS.surfaceHigh,
  },
  milestoneText: { flex: 1, fontSize: type.footnote.fontSize, fontWeight: '800', color: DS.textPrimary },
  creaseText: {
    paddingHorizontal: space.md, paddingVertical: space.sm, fontSize: type.footnote.fontSize, fontWeight: '700',
    color: DS.textVariant, borderTopWidth: 1, borderTopColor: DS.line,
  },

  // SQUADS tab
  squadsGrid: { flexDirection: 'row', gap: 14 },
  squadCol: { flex: 1, backgroundColor: DS.surface, borderRadius: radiusScale.lg, padding: 12, gap: 2 },
  squadTeamName: { fontSize: typeScale.footnote.fontSize, fontWeight: '900', color: DS.textPrimary, marginBottom: 6 },
  squadSectionLabel: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 0.8, marginBottom: 4 },
  squadRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 },
  squadName: { flexShrink: 1, fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textPrimary },
  squadNameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  squadJersey: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.textMuted, minWidth: 14 },
  capBadge: { width: 17, height: 17, borderRadius: radiusScale.full, backgroundColor: DS.lime, alignItems: 'center', justifyContent: 'center' },
  capTxt: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.bg },
  viceBadge: { paddingHorizontal: 5, height: 17, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHighest, alignItems: 'center', justifyContent: 'center' },
  viceTxt: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.lime },
  squadRole: { fontSize: type.micro.fontSize, color: DS.textMuted, marginTop: 1 },

  // HIGHLIGHTS tab
  highlightRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: DS.line },
  highlightIconWrap: { width: 30, height: 30, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHighest, alignItems: 'center', justifyContent: 'center' },
  highlightText: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textPrimary },
  highlightMeta: { fontSize: type.micro.fontSize, color: DS.textMuted, marginTop: 2, fontWeight: '600' },

  // SUMMARY tab (completed matches): match summary + Player of the Match hero + awards + MVP
  // SUMMARY tab — light/thin Inter aesthetic: big display text in Light (300),
  // body in Regular (400), small labels/initials just legible (600).
  summaryMatchCard: { backgroundColor: DS.surface, borderRadius: radiusScale.lg, padding: 14, gap: 10 },
  summaryTeamLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  summaryTeamInit: { fontSize: type.footnote.fontSize, fontWeight: '600', color: DS.white },
  summaryTeamNm: { flex: 1, fontSize: typeScale.callout.fontSize, fontWeight: '400', color: DS.textPrimary },
  summaryTeamSc: { fontSize: typeScale.headline.fontSize, fontWeight: '300', color: DS.lime, fontVariant: ['tabular-nums'] },
  summaryResultBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderTopWidth: 1, borderTopColor: DS.line, paddingTop: 10 },
  summaryResultTxt: { fontSize: typeScale.footnote.fontSize, fontWeight: '400', color: DS.textPrimary, flexShrink: 1, textAlign: 'center' },
  summaryHero: { backgroundColor: DS.lime + '18', borderRadius: radiusScale.lg, borderWidth: 1, borderColor: DS.lime + '40', padding: 14, gap: 10 },
  summaryHeroBadge: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', backgroundColor: DS.lime, borderRadius: radiusScale.sm, paddingHorizontal: 8, paddingVertical: 3 },
  summaryHeroBadgeTxt: { fontSize: type.micro.fontSize, fontWeight: '600', color: DS.onLime, letterSpacing: 0.6 },
  summaryHeroRow: { flexDirection: 'row', alignItems: 'center' },
  summaryHeroInit: { fontSize: type.headline.fontSize, fontWeight: '600', color: DS.white },
  summaryHeroName: { fontSize: type.title3.fontSize, fontWeight: '300', color: DS.textPrimary },
  summaryHeroTeam: { fontSize: typeScale.caption.fontSize, fontWeight: '400', color: DS.textMuted, marginTop: 1 },
  summaryHeroStat: { fontSize: typeScale.caption.fontSize, fontWeight: '400', color: DS.textVariant, marginTop: 3 },
  summaryMvpPill: { alignItems: 'center', backgroundColor: DS.surface, borderRadius: radiusScale.md, paddingHorizontal: 12, paddingVertical: 6 },
  summaryMvpVal: { fontSize: type.title3.fontSize, fontWeight: '300', color: DS.lime },
  summaryMvpLbl: { fontSize: type.micro.fontSize, fontWeight: '600', color: DS.textMuted, letterSpacing: 0.5 },

  summaryAwardRow: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: DS.surface, borderRadius: radiusScale.lg, borderWidth: 1, borderColor: DS.line, padding: 12 },
  summaryAwardInit: { fontSize: type.callout.fontSize, fontWeight: '600', color: DS.white },
  summaryAwardLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  summaryAwardLabel: { fontSize: type.micro.fontSize, fontWeight: '600', color: DS.textMuted, letterSpacing: 0.5 },
  summaryAwardName: { fontSize: typeScale.callout.fontSize, fontWeight: '400', color: DS.textPrimary, marginTop: 1 },
  summaryAwardTeam: { fontSize: typeScale.caption.fontSize, fontWeight: '400', color: DS.textMuted },
  summaryAwardStat: { fontSize: type.caption.fontSize, fontWeight: '400', color: DS.textVariant, marginTop: 2 },
  summaryAwardMvp: { fontSize: typeScale.body.fontSize, fontWeight: '300', color: DS.lime },

  mvpRankRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 9, borderTopWidth: 1, borderTopColor: DS.line },
  mvpRank: { width: 18, fontSize: typeScale.footnote.fontSize, fontWeight: '400', color: DS.textMuted, textAlign: 'center' },
  mvpRankInit: { fontSize: typeScale.micro.fontSize, fontWeight: '600', color: DS.textPrimary },
  mvpRankName: { fontSize: typeScale.footnote.fontSize, fontWeight: '400', color: DS.textPrimary },
  mvpRankTeam: { fontSize: typeScale.micro.fontSize, fontWeight: '400', color: DS.textMuted },
  mvpRankVal: { fontSize: typeScale.subhead.fontSize, fontWeight: '300', color: DS.lime },
  // Points split under the name — tabular figures so the numbers still line up
  // down the list without paying for fixed columns.
  mvpSplit: { fontSize: typeScale.micro.fontSize, fontWeight: '400', color: DS.textVariant, marginTop: 2, fontVariant: ['tabular-nums'] },
  mvpSplitLbl: { fontSize: type.micro.fontSize, fontWeight: '700', letterSpacing: 0.5 },
  mvpSplitSep: { color: DS.line },

  // Run-rate worm graph (SCORECARD tab)
  wormCard: { backgroundColor: DS.surface, borderRadius: radiusScale.lg, padding: 14, gap: 8 },
  wormTitle: { fontSize: typeScale.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 1 },
  wormLegendRow: { flexDirection: 'row', gap: 16 },
  wormLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 },
  wormDot: { width: 8, height: 8, borderRadius: radiusScale.full },
  wormLegendText: { fontSize: typeScale.micro.fontSize, color: DS.textVariant, fontWeight: '600', flexShrink: 1 },

  // INFO tab
  infoRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: DS.line },
  infoLabel: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, fontWeight: '600' },
  infoValue: { fontSize: typeScale.caption.fontSize, color: DS.textPrimary, fontWeight: '700', flexShrink: 1, textAlign: 'right', marginLeft: 12 },

  // Share button
  shareBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: fixed.whatsapp, borderRadius: radiusScale.lg,
    paddingVertical: 14, marginHorizontal: 16, marginTop: 16
  },
  shareBtnText: { fontSize: typeScale.subhead.fontSize, fontWeight: '700', color: DS.white },
});
