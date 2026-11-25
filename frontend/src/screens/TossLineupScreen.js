import React, { useState, useEffect, useMemo, useRef, useLayoutEffect, useCallback } from 'react';
import { View, StyleSheet, ScrollView, Animated, Easing, Pressable, Platform } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import Svg, { Rect, Line, Text as SvgText } from 'react-native-svg';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { radius, space, fixed } from '../theme/tokens';
import { haptic } from '../utils/haptics';
import { sortSquad, roleRank, ROLE_RANK, roleLabel } from '../utils/squadOrder';
import { fitTeamName } from '../utils/names';
import useReducedMotion from '../utils/useReducedMotion';
import legendsApi from '../services/LegendsApi';
import { showToast } from '../components/Toast';
import ScreenHeader from '../components/ScreenHeader';
import EmptyState from '../components/EmptyState';
import { AppText, Avatar, Button, SearchBar, Skeleton, Steps } from '../components/ui';

// Max players a side can pick. Local/tennis-ball games often run more than a
// standard XI, so we allow up to a 15-strong squad.
const MAX_XI = 15;

/* ─── Choice — one of two big answers (toss winner, bat/bowl, on/off) ──
   A chip stretched to share the row, with room for a long team name on two
   lines rather than cutting it. Selected reads the same as a selected Chip. */
function Choice({ label, icon, selected, onPress }) {
  const DS = useTheme().colors;
  const sun = DS.mode === 'sunlight';
  const fg = selected ? (sun ? DS.textPrimary : DS.lime) : DS.textSecondary;
  return (
    <Pressable
      onPress={() => { haptic.tick?.(); onPress(); }}
      accessibilityRole="radio" accessibilityState={{ checked: !!selected }} accessibilityLabel={label}
      style={({ pressed }) => [{
        flex: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm,
        paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md,
        backgroundColor: selected ? (sun ? DS.surface : DS.tintAccentStrong) : DS.surfaceHigh,
        borderWidth: selected ? (sun ? 2 : 1.5) : (sun ? 1.5 : 0),
        borderColor: selected ? (sun ? DS.lime : DS.borderAccent) : DS.border,
        opacity: pressed ? 0.8 : 1,
      }]}>
      {!!icon && <Icon name={icon} size={18} color={fg} />}
      <AppText variant="subhead" weight={selected ? '800' : '600'} color={fg} numberOfLines={2}
        style={{ textAlign: 'center', flexShrink: 1 }}>{label}</AppText>
      {selected && <Icon name="check-circle" size={16} color={fg} />}
    </Pressable>
  );
}

/** A section's heading: an accent icon and a quiet label. */
function SectionTitle({ icon, children }) {
  const DS = useTheme().colors;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm }}>
      <Icon name={icon} size={16} color={DS.lime} />
      <AppText variant="micro" tone="muted" weight="800" upper>{children}</AppText>
    </View>
  );
}

/** C / WK on a picked player's row: a small pill, filled when it's theirs. */
function JobPill({ label, on, onPress, accessibilityLabel }) {
  const DS = useTheme().colors;
  return (
    <Pressable onPress={() => { haptic.tick?.(); onPress(); }} hitSlop={8}
      accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => ({
        minWidth: 40, height: 32, paddingHorizontal: space.sm, borderRadius: radius.full,
        alignItems: 'center', justifyContent: 'center',
        backgroundColor: on ? DS.lime : DS.surfaceHigh, opacity: pressed ? 0.75 : 1,
      })}>
      <AppText variant="micro" weight="800" color={on ? DS.onLime : DS.textMuted} maxFontSizeMultiplier={1.2}>{label}</AppText>
    </Pressable>
  );
}

/* ─── PlayerList ─────────────────────────────────────────────
   One team's squad. A tick = in the XI; C and WK sit on picked rows.
────────────────────────────────────────────────────────────── */
function PlayerList({ teamId, teamName, xi, setXI, lead, setLead, refresh, onAddPlayers, onSearchFocus }) {
  const c = useTheme().colors;
  const s = useMemo(() => makeS(c), [c]);
  const [players, setPlayers] = useState([]);
  const [state, setState] = useState('loading');   // loading | failed | ready
  const [searchQuery, setSearchQuery] = useState('');
  const searchRef = useRef(null);
  // Rows already on screen stay there when a refetch fails.
  const shown = useRef(0);
  shown.current = players.length;

  const load = useCallback(() => {
    const failed = () => setState(shown.current ? 'ready' : 'failed');
    legendsApi.getTeam(teamId).then(res => {
      if (!res?.success) return failed();
      // Captain, vice, keepers, batters, all-rounders, bowlers — the order this
      // squad appears in everywhere else. It also means the auto-selected XI
      // below takes the top eleven of a sensible order rather than whatever the
      // database returned first.
      const list = sortSquad(Array.isArray(res.data?.players) ? res.data.players : []);
      setPlayers(list);
      // Auto-select the full squad (up to the max) ONLY the first time this team is
      // opened — i.e. when its XI is still empty. This component remounts on every
      // team-tab switch (key={activeTeam}); without this guard it re-selected the
      // whole roster each time, silently undoing the scorer's manual removals — so
      // deselected players reappeared in the saved squad, the scorecard, and the
      // live-scoring batter/bowler pickers.
      const picked = list.slice(0, MAX_XI);
      setXI(prev => prev.length ? prev : picked.map(p => ({ id: p.id, name: p.name, role: p.role, jerseyNumber: p.jerseyNumber, battingStyle: p.battingStyle })));
      // Suggest, don't interrogate. The club already knows who captains it, and
      // a player whose role says "Wicket Keeper" is almost always the one
      // keeping — so the usual job here is to confirm two answers, not find
      // them. Both stay one tap from being changed, and either can be cleared.
      setLead(prev => {
        if (prev.captainId || prev.keeperId) return prev;      // scorer has spoken
        const inXI = (p) => picked.some((q) => q.id === p.id);
        return {
          captainId: picked.find((p) => p.isCaptain && inXI(p))?.id || null,
          viceCaptainId: picked.find((p) => p.isViceCaptain && inXI(p))?.id || null,
          keeperId: picked.find((p) => roleRank(p.role) === ROLE_RANK.keeper)?.id || null,
        };
      });
      setState('ready');
    }).catch(failed);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [teamId]);

  // Again when the screen comes back from adding players (`refresh`).
  useEffect(() => { load(); }, [load, refresh]);

  const toggleXI = (player) => {
    setXI(prev => {
      const inXI = prev.some(p => p.id === player.id);
      if (inXI) {
        // Dropping someone drops the job with them. The server rejects a
        // captain who isn't in the XI, so leaving it set would fail the whole
        // toss at the last step for a reason nobody could see.
        setLead((L) => ({
          captainId:     L.captainId     === player.id ? null : L.captainId,
          viceCaptainId: L.viceCaptainId === player.id ? null : L.viceCaptainId,
          keeperId:      L.keeperId      === player.id ? null : L.keeperId,
        }));
        return prev.filter(p => p.id !== player.id);
      }
      if (prev.length >= MAX_XI) { showToast(`You can pick up to ${MAX_XI} players. Drop one first.`, 'error', 3400, { title: 'Squad full' }); return prev; }
      // battingStyle rides along for the wagon wheel: it is the only thing that
      // tells a left-hander's cover drive from a right-hander's pull, and without
      // it every batter is drawn as a right-hander.
      return [...prev, { id: player.id, name: player.name, role: player.role, jerseyNumber: player.jerseyNumber, battingStyle: player.battingStyle }];
    });
  };

  // Tapping C or WK moves the job to that player, or clears it if they already
  // hold it. One captain and one keeper per side, so setting one unsets the
  // other holder by construction. A captain can't also be vice-captain — the
  // server rejects that pair, so it's prevented here rather than reported.
  const assign = (field, playerId) => setLead((L) => {
    const next = { ...L, [field]: L[field] === playerId ? null : playerId };
    if (field === 'captainId' && next.captainId && next.captainId === next.viceCaptainId) next.viceCaptainId = null;
    return next;
  });

  if (state === 'loading' && !players.length) return <Skeleton.List rows={5} />;

  if (state === 'failed') return (
    <EmptyState compact icon="cloud-off-outline" title="Couldn't load the squad"
      subtitle="Check your connection and try again."
      action={{ label: 'Try again', onPress: () => { setState('loading'); load(); } }} />
  );

  if (players.length === 0) return (
    <EmptyState compact icon="account-group-outline" title="No players in this squad yet"
      subtitle="Add them, then come back here to pick the XI."
      action={{ label: 'Add players', onPress: onAddPlayers }} />
  );

  const q = searchQuery.trim().toLowerCase();
  const filteredPlayers = players.filter(p => (p.name || '').toLowerCase().includes(q));
  const nameOf = (id) => xi.find((p) => p.id === id)?.name || null;

  return (
    <View>
      {/* The side, how many are picked, and where the two jobs sit — so both
          answers are visible without scrolling the list for the badges. */}
      <View style={s.hero}>
        <View style={s.heroTop}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="headline" numberOfLines={2}>{teamName}</AppText>
            <AppText variant="footnote" tone="muted">Tap a player to add or drop them</AppText>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <AppText variant="title2" tabular>
              {xi.length}<AppText variant="subhead" tone="muted">/{MAX_XI}</AppText>
            </AppText>
            <AppText variant="micro" tone="muted" upper>picked</AppText>
          </View>
        </View>
        <View style={s.leadRow}>
          {[['C', lead.captainId, 'Captain'], ['WK', lead.keeperId, 'Wicketkeeper']].map(([key, id, job]) => (
            <View key={key} style={s.leadItem} accessible accessibilityLabel={`${job}: ${nameOf(id) || 'not set'}`}>
              <AppText variant="micro" weight="800" tone="accent">{key}</AppText>
              <AppText variant="footnote" weight="700" tone={nameOf(id) ? 'primary' : 'muted'} numberOfLines={1} style={{ flex: 1 }}>
                {nameOf(id) || 'not set'}
              </AppText>
            </View>
          ))}
        </View>
      </View>

      <View ref={searchRef} collapsable={false} style={{ marginBottom: space.md }}>
        <SearchBar value={searchQuery} onChangeText={setSearchQuery} placeholder="Find a player"
          onFocus={() => onSearchFocus?.(searchRef.current)} />
      </View>

      {!filteredPlayers.length && (
        <AppText variant="footnote" tone="muted" style={s.noMatch}>No player matches "{searchQuery.trim()}"</AppText>
      )}

      {filteredPlayers.map(p => {
        const inXI = xi.some(x => x.id === p.id);
        // The shirt number beside the role, so picking an XI shows the same
        // identifiers the scorecard will print — including the same fold, so a
        // "Wicket Keeper" here is the "Wicketkeeper" the scorecard shows.
        const role = [p.jerseyNumber != null ? `#${p.jerseyNumber}` : null, roleLabel(p.role, 'cricket')]
          .filter(Boolean).join(' · ');
        const isCap = lead.captainId === p.id;
        const isWk  = lead.keeperId === p.id;
        return (
          <View key={p.id} style={[s.row, inXI && s.rowOn]}>
            {/* The pick itself. C and WK sit BESIDE it, not inside: a touchable
                is one screen-reader element, so pills nested in the row were
                unreachable with VoiceOver. */}
            <Pressable style={({ pressed }) => [s.rowMain, pressed && { opacity: 0.75 }]} onPress={() => toggleXI(p)}
              accessibilityRole="checkbox" accessibilityState={{ checked: inXI }}
              accessibilityLabel={[p.name, role].filter(Boolean).join(', ')}>
              <View style={[s.tick, inXI && s.tickOn]}>
                {inXI && <Icon name="check" size={16} color={c.onLime} />}
              </View>
              <Avatar name={p.name} uri={p.avatarUrl || p.user?.avatarUrl} size={36} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <AppText variant="subhead" weight={inXI ? '800' : '600'} tone={inXI ? 'primary' : 'secondary'} numberOfLines={2}>{p.name}</AppText>
                {!!role && <AppText variant="micro" tone="muted" numberOfLines={1}>{role}</AppText>}
              </View>
            </Pressable>
            {inXI && (
              <View style={s.jobs}>
                <JobPill label="C" on={isCap} onPress={() => assign('captainId', p.id)}
                  accessibilityLabel={`${isCap ? 'Remove' : 'Make'} ${p.name} captain`} />
                <JobPill label="WK" on={isWk} onPress={() => assign('keeperId', p.id)}
                  accessibilityLabel={`${isWk ? 'Remove' : 'Make'} ${p.name} wicketkeeper`} />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

/* ─── BatSvg — a cricket bat drawn two ways ───────────────────────────
   'flats' = the flat blade face (willow + team sticker); 'hills' = the
   rounded back with the central spine ridge. These are the two outcomes a
   bat-flip toss lands on ("hills or flats", à la the Big Bash League). */
// The bat's real-world colours: it's an illustration of willow and a rubber
// grip, the same in every theme (like the ball art), so these are named here
// once rather than mapped to theme tokens.
const BAT = { // ui-guard: allow (illustration colours, theme-independent)
  willowFace: '#e7d2a6', willowBack: '#d7bc8b', grain: '#d9be89', toe: '#c7a86f',
  spine: '#c3a56d', spineShine: '#efdcb2', grip: '#2c2723', gripRing: '#4c443c', label: fixed.white,
};

function BatSvg({ face, accent }) {
  const flats = face === 'flats';
  const willow = flats ? BAT.willowFace : BAT.willowBack;
  const grip = BAT.grip;
  // Drawn horizontally: grip handle on the left, blade + toe to the right.
  return (
    <Svg width="204" height="74" viewBox="0 0 220 80">
      {/* blade */}
      <Rect x="60" y="22" width="152" height="36" rx="15" fill={willow} />
      {flats ? (
        <>
          {/* grain + team sticker + FLATS label on the flat face */}
          <Line x1="78" y1="31" x2="198" y2="31" stroke={BAT.grain} strokeWidth="1.5" />
          <Line x1="78" y1="49" x2="198" y2="49" stroke={BAT.grain} strokeWidth="1.5" />
          <Rect x="98" y="27" width="64" height="26" rx="6" fill={accent} />
          <SvgText x="130" y="45" fontSize="14" fontWeight="bold" fill={BAT.label} textAnchor="middle">FLATS</SvgText>
          <Rect x="196" y="26" width="8" height="28" rx="4" fill={BAT.toe} />
        </>
      ) : (
        <>
          {/* raised central spine + accent label ("HILLS") on the back */}
          <Rect x="62" y="34" width="146" height="12" rx="6" fill={BAT.spine} />
          <Line x1="66" y1="40" x2="92" y2="40" stroke={BAT.spineShine} strokeWidth="1.5" opacity="0.7" />
          <Line x1="168" y1="40" x2="204" y2="40" stroke={BAT.spineShine} strokeWidth="1.5" opacity="0.7" />
          <Rect x="98" y="27" width="64" height="26" rx="6" fill={accent} />
          <SvgText x="130" y="45" fontSize="14" fontWeight="bold" fill={BAT.label} textAnchor="middle">HILLS</SvgText>
        </>
      )}
      {/* handle + grip rings (same on both faces) */}
      <Rect x="6" y="34" width="60" height="12" rx="6" fill={grip} />
      <Line x1="20" y1="34" x2="20" y2="46" stroke={BAT.gripRing} strokeWidth="2" />
      <Line x1="30" y1="34" x2="30" y2="46" stroke={BAT.gripRing} strokeWidth="2" />
      <Line x1="40" y1="34" x2="40" y2="46" stroke={BAT.gripRing} strokeWidth="2" />
      <Line x1="50" y1="34" x2="50" y2="46" stroke={BAT.gripRing} strokeWidth="2" />
    </Svg>
  );
}

/* ─── BatFlip — BBL-style bat toss that decides the toss ──────────────
   The bat spins end-over-end (rotateX) with a real toss arc (up-and-down
   translate + wobble) and lands on FLATS (team 1) or HILLS (team 2). Each
   face carries its own rotateX (back offset 180°) so backfaceVisibility
   culls correctly on Android — a parent's rotation never hides a child.
   Under Reduce Motion the bat lands straight away: same odds, no spin. */
function BatFlip({ team1, team2, onResult, winner }) {
  const c = useTheme().colors;
  const s = useMemo(() => makeS(c), [c]);
  const reduced = useReducedMotion();

  const drive = useRef(new Animated.Value(0)).current;
  const restDeg = useRef(0);                 // absolute resting rotation, degrees
  const tick = useRef(null);
  const pending = useRef(null);              // { target, winnerIdx } awaiting animation
  const [fromTo, setFromTo] = useState([0, 360]);
  const [flipping, setFlipping] = useState(false);

  const flip = () => {
    if (flipping) return;
    setFlipping(true);
    haptic.impact();

    const winnerIdx = Math.random() < 0.5 ? 0 : 1;   // 0 = flats (team1), 1 = hills (team2)
    // Land so final rotation mod 360 is 0 (flats) or 180 (hills), after ≥5 turns.
    let target = restDeg.current + 360 * 5;
    const want = winnerIdx === 0 ? 0 : 180;
    target += ((want - (target % 360)) + 360) % 360;

    pending.current = { target, winnerIdx };
    drive.setValue(0);
    setFromTo([restDeg.current, target]);      // triggers the effect below
  };

  // Start the spin once `fromTo` (and thus the interpolation) reflects this flip.
  useEffect(() => {
    const job = pending.current;
    if (!job) return;
    pending.current = null;
    const land = () => {
      restDeg.current = job.target;
      setFlipping(false);
      haptic.success();
      onResult([team1, team2][job.winnerIdx]);
    };
    if (reduced) { drive.setValue(1); land(); return; }
    tick.current = setInterval(() => haptic.tick(), 120);
    Animated.timing(drive, {
      toValue: 1,
      duration: 1900,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      clearInterval(tick.current);
      if (finished) land();
    });
    return () => clearInterval(tick.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromTo]);

  useEffect(() => () => clearInterval(tick.current), []);

  const frontRotate = drive.interpolate({
    inputRange: [0, 1], outputRange: [`${fromTo[0]}deg`, `${fromTo[1]}deg`],
  });
  const backRotate = drive.interpolate({
    inputRange: [0, 1], outputRange: [`${fromTo[0] + 180}deg`, `${fromTo[1] + 180}deg`],
  });
  // Toss arc (up then down) + a little in-flight wobble, applied to the wrapper.
  const lift = drive.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, -64, 0] });
  const wobble = drive.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '-9deg', '0deg'] });

  const side = winner ? (winner === team1 ? 'FLATS' : 'HILLS') : null;

  return (
    <View style={s.coinWrap}>
      <Animated.View style={[s.batStage, { transform: [{ translateY: lift }, { rotateZ: wobble }] }]}
        accessible accessibilityRole="image" accessibilityLabel={`Bat. Flats is ${team1}, hills is ${team2}`}>
        <Animated.View style={[s.batFace, { transform: [{ perspective: 1000 }, { rotateX: frontRotate }] }]}>
          <BatSvg face="flats" accent={c.lime} />
        </Animated.View>
        <Animated.View style={[s.batFace, { transform: [{ perspective: 1000 }, { rotateX: backRotate }] }]}>
          <BatSvg face="hills" accent={c.blueDeep} />
        </Animated.View>
      </Animated.View>

      <AppText variant="footnote" weight="700" tone="secondary" numberOfLines={2} style={s.center}
        accessibilityLiveRegion="polite">
        {flipping ? 'Spinning the bat…' : winner ? `${winner} won · ${side}` : `Flats: ${team1} · Hills: ${team2}`}
      </AppText>

      <Button label={flipping ? 'Flipping…' : winner ? 'Flip again' : 'Flip the bat'} icon="cricket"
        onPress={flip} disabled={flipping} />
    </View>
  );
}

/* ─── TossLineupScreen ─────────────────────────────────────── */
export default function TossLineupScreen({ route, navigation }) {
  const c = useTheme().colors;
  const s = useMemo(() => makeS(c), [c]);
  const insets = useSafeAreaInsets();
  const { team1, team2, overs, venue, matchType, matchId, team1Id, team2Id, firstInningId, sport } = route.params || {};

  useLayoutEffect(() => {
    // The in-screen ScreenHeader has the back button and title.
    navigation.setOptions({ headerShown: false });
  }, [navigation]);
  const sportId = sport?.id || 'cricket';

  const [tossWinner, setTossWinner] = useState(null); // nothing pre-selected — user records the real toss
  const [decision, setDecision]     = useState('Bat');
  const [activeTeam, setActiveTeam] = useState(0); // 0 = team1, 1 = team2
  const [showFlip, setShowFlip]     = useState(false); // reveal the in-app bat flip (for users without a coin)

  const [team1XI, setTeam1XI]           = useState([]);
  const [team2XI, setTeam2XI]           = useState([]);
  // Who captains and who keeps, per side, for THIS match. Lives up here rather
  // than in PlayerList because that component remounts on every team-tab switch
  // (key={activeTeam}) and would lose the answers each time.
  const NO_LEAD = { captainId: null, viceCaptainId: null, keeperId: null };
  const [team1Lead, setTeam1Lead]       = useState(NO_LEAD);
  const [team2Lead, setTeam2Lead]       = useState(NO_LEAD);
  const [loading, setLoading]           = useState(false);
  // Ball Intelligence — off unless someone asks for it. Scoring a match is the
  // job; capturing where every ball went is an extra the scorer opts into, per
  // match, and the default must never quietly make the primary job slower.
  const [ballIntel, setBallIntel]       = useState(false);

  const canProceed = team1XI.length >= 1 && team2XI.length >= 1;

  // "Add players" on an empty squad opens the team; coming back reloads it, so
  // the new players appear (and are picked) without leaving the toss.
  const [refresh, setRefresh] = useState(0);
  const leftForSquad = useRef(false);
  useFocusEffect(useCallback(() => {
    if (!leftForSquad.current) return;
    leftForSquad.current = false;
    setRefresh((n) => n + 1);
  }, []));

  // Searching scrolls the search bar to the top, so the matches sit above the
  // keyboard instead of under it.
  const scrollRef = useRef(null);
  const revealSearch = (node) => setTimeout(() => {
    const scroll = scrollRef.current;
    const inner = scroll?.getInnerViewNode?.();
    if (!node?.measureLayout || !inner) return;
    node.measureLayout(inner, (x, y) => scroll.scrollTo({ y: Math.max(0, y - space.sm), animated: true }), () => {});
  }, Platform.OS === 'ios' ? 250 : 120);

  const onProceed = async () => {
    if (!tossWinner) return showToast('Select who won the toss first.', 'info', 3400, { title: 'Toss' });
    if (team1XI.length < 1) return showToast(`Select at least 1 player for ${team1}`, 'error', 3400, { title: 'Missing XI' });
    if (team2XI.length < 1) return showToast(`Select at least 1 player for ${team2}`, 'error', 3400, { title: 'Missing XI' });

    setLoading(true);
    try {
      const battingTeamId = decision === 'Bat'
        ? (tossWinner === team1 ? team1Id : team2Id)
        : (tossWinner === team1 ? team2Id : team1Id);
      const bowlingTeamId = battingTeamId === team1Id ? team2Id : team1Id;

      // One transactional call: toss + inning-1 team fix + persist both XIs
      // (the old updateMatch was silently dropping the toss fields, and the
      // playing XI never reached the MatchPlayer table).
      // A rejected designation must not read as "the toss failed" — the catch
      // below says "Failed to set up match", which would be the wrong story.
      const stray = [[team1XI, team1Lead, team1], [team2XI, team2Lead, team2]]
        .find(([xi, L]) => [L.captainId, L.viceCaptainId, L.keeperId]
          .some((id) => id && !xi.some((p) => p.id === id)));
      if (stray) {
        setLoading(false);
        return showToast(`${stray[2]}'s captain or keeper isn't in the selected XI.`, 'error', 3400, { title: 'Check the squad' });
      }

      const tossRes = await legendsApi.submitToss(matchId, {
        tossWinnerId: tossWinner === team1 ? team1Id : team2Id,
        tossDecision: decision.toLowerCase(),
        battingTeamId,
        bowlingTeamId,
        squads: [
          { teamId: team1Id, playerIds: team1XI.map((p) => p.id), ...team1Lead },
          { teamId: team2Id, playerIds: team2XI.map((p) => p.id), ...team2Lead },
        ],
        ballIntelligenceEnabled: ballIntel,
      });
      // submitToss reports failure in its result rather than throwing, so the
      // catch below never saw it: a rejected toss went straight on to scoring
      // with no toss recorded and no XIs saved (the scorecard then showed
      // "Unknown" for anyone who hadn't faced a ball).
      if (!tossRes.success) {
        showToast(tossRes.error || 'Failed to set up match. Please try again.', 'error');
        return;
      }

      const battingXI = battingTeamId === team1Id ? team1XI : team2XI;
      const bowlingXI = bowlingTeamId === team1Id ? team1XI : team2XI;

      const scoringScreen = sportId === 'cricket' ? 'Scoring' : 'SportScoring';
      navigation.replace(scoringScreen, {
        match: {
          id: matchId, team1, team2, overs, venue, matchType, sport: sportId,
          tossWinner, decision,
          team1XI: team1XI.map(p => p.name),
          team2XI: team2XI.map(p => p.name),
          team1Id, team2Id,
          team1PlayerIds: team1XI,
          team2PlayerIds: team2XI,
          // Marked here, used there: the scorer named a keeper a minute ago and
          // the scoring screen shouldn't ask again on the first caught-behind.
          team1KeeperId: team1Lead.keeperId, team2KeeperId: team2Lead.keeperId,
          battingTeamId, bowlingTeamId,
          battingTeamName: battingTeamId === team1Id ? team1 : team2,
          bowlingTeamName: bowlingTeamId === team1Id ? team1 : team2,
          battingXI, bowlingXI,
          firstInningId, status: 'live',
          // Carried through so the scoring screen knows without a round trip.
          // It is also on the match record, so a resumed session gets it back
          // from /live-state rather than from this navigation param.
          ballIntelligenceEnabled: ballIntel,
        },
      });
    } catch {
      showToast('Failed to set up match. Please try again.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const teams     = [team1, team2];
  const teamIds   = [team1Id, team2Id];
  const teamXIs   = [team1XI, team2XI];
  const setXIs    = [setTeam1XI, setTeam2XI];
  const teamLeads = [team1Lead, team2Lead];
  const setLeads  = [setTeam1Lead, setTeam2Lead];

  const addPlayers = () => {
    leftForSquad.current = true;
    navigation.navigate('TeamProfile', { teamId: teamIds[activeTeam], initialTab: 'squad' });
  };

  const meta = [overs ? `${overs} overs` : null, matchType, venue || 'Venue not set'].filter(Boolean).join(' · ');

  return (
    <View style={s.root}>
      <ScreenHeader title="Toss & XI" subtitle="Who won the toss, and both playing XIs" />

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        contentContainerStyle={s.body}
      >
        {/* Step 2 of starting a match — the same strip Start match showed. */}
        {sportId === 'cricket' && <Steps current={1} style={s.steps} />}

        {/* ── The match ─────────────────────────────── */}
        <View style={s.banner}>
          <AppText variant="headline" numberOfLines={2}>{team1} vs {team2}</AppText>
          <AppText variant="footnote" tone="muted" numberOfLines={2} style={{ marginTop: space.xxs }}>{meta}</AppText>
        </View>

        {/* ── Toss winner ───────────────────────────── */}
        <View style={s.section}>
          <SectionTitle icon="trophy-outline">Who won the toss?</SectionTitle>
          {/* Primary path: tap the team that won the real-world toss */}
          <View style={s.choiceRow} accessibilityRole="radiogroup">
            {teams.map((t) => (
              <Choice key={t} label={t} selected={tossWinner === t} onPress={() => setTossWinner(t)} />
            ))}
          </View>
          {/* Optional: in-app bat flip for anyone without a coin */}
          {showFlip ? (
            <BatFlip team1={team1} team2={team2} winner={tossWinner} onResult={setTossWinner} />
          ) : (
            <Button label="No coin? Flip the bat" variant="ghost" size="sm" icon="cricket"
              onPress={() => setShowFlip(true)} style={{ alignSelf: 'center', marginTop: space.sm }} />
          )}
        </View>

        {/* ── Decision ──────────────────────────────── */}
        <View style={s.section}>
          <SectionTitle icon="swap-horizontal">Elected to</SectionTitle>
          <View style={s.choiceRow} accessibilityRole="radiogroup">
            {['Bat', 'Bowl'].map((d) => (
              <Choice key={d} label={d} icon={d === 'Bat' ? 'cricket' : 'weather-windy'}
                selected={decision === d} onPress={() => setDecision(d)} />
            ))}
          </View>
          {/* Summary — only once a winner has been recorded */}
          {tossWinner && (
            <View style={s.note}>
              <Icon name="information-outline" size={16} color={c.lime} />
              <AppText variant="footnote" tone="secondary" style={{ flex: 1 }}>
                <AppText variant="footnote" weight="800">{tossWinner}</AppText>
                {' '}won the toss and chose to{' '}
                <AppText variant="footnote" weight="800" tone="accent">{decision.toLowerCase()}</AppText> first.
              </AppText>
            </View>
          )}
        </View>

        {/* ── Ball Intelligence (optional) ──────────── */}
        {/* Offered here because this is the last screen before the first ball,
            and the decision has to be made once, for this match, by the person
            who will actually be doing the tapping. */}
        <View style={s.section}>
          <SectionTitle icon="chart-scatter-plot">Ball intelligence</SectionTitle>
          <AppText variant="footnote" tone="muted" style={{ marginBottom: space.md }}>
            Track shot selection, the wagon wheel and deeper player insights while you score.
          </AppText>
          <View style={s.choiceRow} accessibilityRole="radiogroup">
            <Choice label="Turn on" icon="check-circle-outline" selected={ballIntel} onPress={() => setBallIntel(true)} />
            <Choice label="Skip" icon="close-circle-outline" selected={!ballIntel} onPress={() => setBallIntel(false)} />
          </View>
          {/* Says what it will actually cost them, either way. A scorer deciding
              this thirty seconds before the first ball deserves the honest
              version, not marketing. */}
          <View style={s.note}>
            <Icon name={ballIntel ? 'information-outline' : 'flash-outline'} size={16} color={c.lime} />
            <AppText variant="footnote" tone="secondary" style={{ flex: 1 }}>
              {ballIntel
                ? 'After each ball you\'ll get a quick wagon wheel: one tap, and you can skip it on any delivery.'
                : 'Scoring stays exactly as it is, with no extra taps. You can turn this on later from the scoring screen.'}
            </AppText>
          </View>
        </View>

        {/* ── Playing XIs ───────────────────────────── */}
        <View style={[s.section, s.sectionFlush]}>
          <View style={s.teamTabs} accessibilityRole="tablist">
            {teams.map((t, i) => {
              const active = activeTeam === i;
              return (
                <Pressable key={t} style={[s.teamTab, active && s.teamTabOn]} onPress={() => setActiveTeam(i)}
                  accessibilityRole="tab" accessibilityState={{ selected: active }}
                  accessibilityLabel={`${t}, ${teamXIs[i].length} of ${MAX_XI} picked`}>
                  <AppText variant="subhead" weight="800" tone={active ? 'primary' : 'muted'} numberOfLines={2}>{t}</AppText>
                  <AppText variant="caption" tone="muted" tabular>
                    <AppText variant="caption" weight="800" tone="accent">{teamXIs[i].length}</AppText>/{MAX_XI} picked
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          <View style={{ padding: space.md }}>
            <PlayerList
              key={activeTeam}
              teamId={teamIds[activeTeam]}
              teamName={teams[activeTeam]}
              xi={teamXIs[activeTeam]}
              setXI={setXIs[activeTeam]}
              lead={teamLeads[activeTeam]}
              setLead={setLeads[activeTeam]}
              refresh={refresh}
              onAddPlayers={addPlayers}
              onSearchFocus={revealSearch}
            />
          </View>
        </View>
      </ScrollView>

      {/* ── Sticky bar: both counts, and the way on ───── */}
      <View style={[s.bottomBar, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
        <View style={s.counts} accessible
          accessibilityLabel={`${team1}: ${team1XI.length} picked. ${team2}: ${team2XI.length} picked.`}>
          {teams.map((t, i) => (
            <View key={t} style={s.countRow}>
              <AppText variant="caption" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>{fitTeamName(t, 14)}</AppText>
              <AppText variant="caption" weight="800" tabular tone={teamXIs[i].length ? 'accent' : 'muted'}>
                {teamXIs[i].length}/{MAX_XI}
              </AppText>
            </View>
          ))}
        </View>
        <Button label={canProceed ? 'Confirm squads' : 'Pick both XIs'} icon="arrow-right" iconRight
          loading={loading} disabled={!canProceed} onPress={onProceed} style={{ flex: 1.4 }} />
      </View>
    </View>
  );
}

/* ─── Styles ───────────────────────────────────────────────── */
const makeS = (c) => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  body: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
  steps: { marginTop: space.xs, marginBottom: space.md },
  center: { textAlign: 'center' },

  banner: {
    backgroundColor: c.surfaceLow, borderRadius: radius.md, padding: space.md,
    borderLeftWidth: 3, borderLeftColor: c.lime, marginBottom: space.md,
  },

  section: {
    backgroundColor: c.surfaceLow, borderRadius: radius.lg, padding: space.md, marginBottom: space.md,
    borderWidth: 1, borderColor: c.border,
  },
  sectionFlush: { padding: 0, overflow: 'hidden' },
  choiceRow: { flexDirection: 'row', gap: space.md },
  note: {
    flexDirection: 'row', alignItems: 'flex-start', gap: space.sm, marginTop: space.md,
    backgroundColor: c.surfaceHigh, borderRadius: radius.sm, padding: space.md,
    borderLeftWidth: 3, borderLeftColor: c.lime,
  },

  /* Bat flip toss */
  coinWrap: { alignItems: 'center', gap: space.md, paddingTop: space.sm, paddingBottom: space.lg },
  batStage: { width: 230, height: 140, alignItems: 'center', justifyContent: 'center' },
  batFace: {
    position: 'absolute', top: 0, left: 0, width: 230, height: 140,
    alignItems: 'center', justifyContent: 'center', backfaceVisibility: 'hidden',
  },

  /* Team tabs */
  teamTabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: c.border },
  teamTab: {
    flex: 1, minHeight: 56, justifyContent: 'center', gap: space.xxs,
    paddingHorizontal: space.md, paddingVertical: space.sm,
    borderBottomWidth: 3, borderBottomColor: 'transparent',
  },
  teamTabOn: { borderBottomColor: c.lime },

  /* The side's header */
  hero: { backgroundColor: c.surfaceHigh, borderRadius: radius.md, padding: space.md, marginBottom: space.md },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  leadRow: {
    flexDirection: 'row', gap: space.lg, marginTop: space.md, paddingTop: space.sm,
    borderTopWidth: 1, borderTopColor: c.border,
  },
  leadItem: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.xs + 2 },
  noMatch: { textAlign: 'center', paddingVertical: space.lg },

  /* Player rows */
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingRight: space.md, marginBottom: space.sm,
    backgroundColor: c.surfaceHigh, borderRadius: radius.md, borderWidth: 1, borderColor: c.border,
  },
  rowOn: { backgroundColor: c.tintAccent, borderColor: c.borderAccent },
  rowMain: {
    flex: 1, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md,
    paddingVertical: space.sm, paddingLeft: space.md,
  },
  tick: {
    width: 24, height: 24, borderRadius: radius.sm, borderWidth: 1.5, borderColor: c.textMuted,
    alignItems: 'center', justifyContent: 'center',
  },
  tickOn: { backgroundColor: c.lime, borderColor: c.lime },
  jobs: { flexDirection: 'row', gap: space.sm },

  /* Sticky bar */
  bottomBar: {
    flexDirection: 'row', alignItems: 'center', gap: space.md,
    backgroundColor: c.surfaceLow, paddingHorizontal: space.lg, paddingTop: space.md,
    borderTopWidth: 1, borderTopColor: c.border,
  },
  counts: { flex: 1, gap: space.xxs },
  countRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm },
});
