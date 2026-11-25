import React, { useState, useEffect, useCallback, useMemo, useLayoutEffect, useRef } from 'react';
import { View, StyleSheet, ScrollView, StatusBar, Platform, Pressable } from 'react-native';
import {
  BottomSheetModal, BottomSheetScrollView, BottomSheetBackdrop, BottomSheetFooter, BottomSheetTextInput, BottomSheetFlatList,
} from '@gorhom/bottom-sheet';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';
import { useTheme } from '../theme/ThemeContext';
import { radius, space, radius as radiusScale } from '../theme/tokens';
import { getStartFormat as getSportFormat } from '../sports/start';
import { getSport } from '../sports';
import { getSelectedSport } from '../utils/selectedSport';
import {
  DrawerHeader, PrimaryButton, StickyFooter, useDrawerSheet, DRAWER_BACKDROP,
  useDiscardGuard, FOOTER_CLEARANCE,
} from '../components/create';
import { showToast } from '../components/Toast';
import { useTabBarClearance, useDockLock } from '../components/AutoHideTabBar';
import Reanimated, { useSharedValue, useAnimatedStyle, withRepeat, withTiming, withSequence, Easing } from 'react-native-reanimated';
import { AppText, Avatar, Button, Chip, ListRow, MATCH_STEPS, SearchBar, Sheet, Skeleton, Steps, TextField } from '../components/ui';
import EmptyState from '../components/EmptyState';
import useReducedMotion from '../utils/useReducedMotion';
import { fmtDateTime, plural } from '../utils/format';

/* ─── Match formats (per sport) ──────────────────────────── */
const BALL_TYPES = [
  { id: 'leather', label: 'Leather', icon: 'cricket' },
  { id: 'tennis', label: 'Tennis',  icon: 'tennis-ball' },
  { id: 'indoor', label: 'Box Cricket',  icon: 'stadium' },
];

// Quick fixture slots, computed relative to now. Includes near-term options so
// a scheduled match can be created and start-tested the same day.
const buildSlots = () => {
  const at = (dayOffset, h, m = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    d.setHours(h, m, 0, 0);
    return d;
  };
  const inHrs = (h) => { const d = new Date(); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + h); return d; };
  const now = new Date();
  const todayEve = at(0, 18);
  return [
    { label: 'In 1 hr', date: inHrs(1) },
    // "Today, 6 PM" only if it hasn't passed; otherwise skip to tomorrow slots.
    ...(todayEve > now ? [{ label: 'Today 6 PM', date: todayEve }] : []),
    { label: 'Tmrw 10 AM', date: at(1, 10) },
    { label: 'Tmrw 6 PM', date: at(1, 18) },
    { label: 'Sat 10 AM', date: (() => { const d = at(0, 10); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); return d; })() },
  ];
};

const playerCount = (t) => (t && Array.isArray(t.players)) ? t.players.length
  : (t && typeof t.players === 'number' ? t.players : undefined);

/** A field's label: small and quiet, because the control under it is what's read. */
const Label = ({ children }) => (
  <AppText variant="micro" tone="muted" weight="800" upper style={{ marginBottom: space.xs + 2 }}>{children}</AppText>
);

/* ─── TeamPicker — the shared Sheet ──────────────────────────
   It was a hand-built Modal over this sheet: a spinner while loading, a failed
   load that read "No teams yet", and a search box the keyboard covered. Now it
   is the app's Sheet (80%, drag to close), stacked on the Create sheet, with
   placeholder rows, a Try again, and fields that rise with the keyboard. */
const TeamPicker = ({ open, onClose, onSelect, excludeId, title, sport = 'cricket', indiv = false }) => {
  const ref = useRef(null);
  const noun = indiv ? 'player' : 'team';
  const [teams, setTeams]       = useState([]);
  const [state, setState]       = useState('loading');   // loading | failed | ready
  const [query, setQuery]       = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName]   = useState('');
  const [saving, setSaving]     = useState(false);
  // Rows already on screen stay there when a refetch fails.
  const shown = useRef(0);
  shown.current = teams.length;

  const load = useCallback(() => {
    setState('loading');
    const req = indiv ? legendsApi.getPlayers({ sport }) : legendsApi.getTeams(sport);
    const failed = () => setState(shown.current ? 'ready' : 'failed');
    req.then((res) => {
      if (!res?.success) return failed();
      setTeams(res.data || []);
      setState('ready');
    }).catch(failed);
  }, [sport, indiv]);

  useEffect(() => {
    if (!open) { ref.current?.dismiss(); return; }
    setQuery('');
    setCreating(false);
    setNewName('');
    ref.current?.present();
    load();
  }, [open, load]);

  const q = query.trim().toLowerCase();
  const filtered = teams.filter((t) => t.id !== excludeId && (t.name || '').toLowerCase().includes(q));

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name || saving) return;
    setSaving(true);
    // Creating a player from this picker is hidden for individual sports; teams only.
    const res = await legendsApi.createTeam({ name, sport });
    setSaving(false);
    if (res.success && res.data) {
      // A brand-new team has no players yet. Keep `players` defined (default [])
      // so the empty-squad guard sees 0 — otherwise the create response omits it,
      // the count reads "unknown", and START SCORING stays enabled only to be
      // rejected by the server. res.data wins if it already carries players.
      onSelect({ players: [], ...res.data });
    } else {
      showToast(res.error || 'Could not create the team. Try again.', 'error');
    }
  };

  const renderRow = ({ item }) => {
    const n = playerCount(item);
    return (
      <ListRow
        avatar={{ name: item.name, uri: item.logoUrl || item.avatarUrl, shape: indiv ? 'circle' : 'rounded' }}
        title={item.name || 'Unnamed'} numberOfLines={2}
        subtitle={n === undefined ? undefined : n === 0 ? 'No players yet' : plural(n, 'player')}
        chevron onPress={() => onSelect(item)} />
    );
  };

  return (
    <Sheet ref={ref} title={title} snapPoints={['80%']} onDismiss={onClose}>
      {creating ? (
        <View style={{ paddingHorizontal: space.xl, gap: space.lg }}>
          <TextField
            label="Team name" required value={newName} onChangeText={setNewName}
            placeholder="e.g. Mumbai Warriors" maxLength={40} autoFocus autoCapitalize="words"
            returnKeyType="done" onSubmitEditing={handleCreate} inputComponent={BottomSheetTextInput}
            helper="You'll add its players before the toss." />
          <View style={{ flexDirection: 'row', gap: space.md }}>
            <Button label="Back" variant="secondary" onPress={() => setCreating(false)} style={{ flex: 1 }} />
            <Button label="Create & select" icon="check" loading={saving} disabled={!newName.trim()}
              onPress={handleCreate} style={{ flex: 2 }} />
          </View>
        </View>
      ) : (
        <>
          <View style={{ paddingHorizontal: space.xl, paddingBottom: space.sm }}>
            <SearchBar value={query} onChangeText={setQuery} placeholder={`Search ${noun}s`}
              inputComponent={BottomSheetTextInput} />
          </View>
          {!indiv && (
            <ListRow icon="plus" title="Create a new team" chevron divider onPress={() => setCreating(true)} />
          )}
          <BottomSheetFlatList
            style={{ flex: 1 }}
            data={filtered}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderRow}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            ListEmptyComponent={
              state === 'loading' ? <Skeleton.List rows={6} />
                : state === 'failed' ? (
                  <EmptyState compact icon="cloud-off-outline" title={`Couldn't load ${noun}s`}
                    subtitle="Check your connection and try again." action={{ label: 'Try again', onPress: load }} />
                ) : (
                  <EmptyState compact icon={indiv ? 'account-outline' : 'account-group-outline'}
                    title={q ? `No ${noun}s match "${query.trim()}"` : `No ${noun}s yet`}
                    subtitle={!indiv && !q ? 'Create one above to get started.' : undefined} />
                )
            }
          />
        </>
      )}
    </Sheet>
  );
};

const StartMatchScreen = ({ navigation, route }) => {
  const { colors: c, isDark } = useTheme();
  const s = useMemo(() => makeS(c), [c]);
  const tabClear = useTabBarClearance();   // keep CREATE clear of the floating dock
  const drawerSheet = useDrawerSheet();

  // The dock stands down for the whole of this flow: a pushed, full-screen form
  // with its own header and its own submit, and the app's bottom navigation
  // floating over it is chrome between you and the keyboard. Locked rather than
  // scroll-hidden, so a scroll cannot bring it back mid-form; released on blur,
  // so backing out restores it.
  const lockDock = useDockLock();
  useFocusEffect(useCallback(() => {
    lockDock(true);
    return () => lockDock(false);
  }, [lockDock]));

  // Fall back to the sport the user is actually in, not cricket: the dock's
  // create-match button navigates here without params, which otherwise showed
  // a football player T20 formats, overs and cricket ball types.
  const sport = route.params?.sport || getSelectedSport().sport
    || { id: 'cricket', name: 'Cricket', icon: 'cricket' };
  const sportDef = getSport(sport.id);
  const indiv = !!sportDef?.individual;          // 1v1 sports → "Player" not "Team"
  const COMP = sportDef?.competitorLabel || 'Team';
  const sportFmt = getSportFormat(sport.id);
  const FORMATS = sportFmt.formats;
  const isCricket = sport.id === 'cricket';
  const [format, setFormat]     = useState(FORMATS[0]);
  const [overs, setOvers]       = useState(String(FORMATS[0].value));
  const [ballType, setBallType] = useState('leather');
  const [venue, setVenue]       = useState('');
  // 'now' → toss & score immediately; a Date → schedule as an Upcoming fixture.
  // The Create sheet's "Schedule" opens with the first upcoming slot picked.
  // Built when the screen opens, not when the app loads: "In 1 hr" from a
  // bundle loaded this morning was this morning plus an hour.
  const SCHEDULE_SLOTS = useMemo(buildSlots, []);
  const [scheduleAt, setScheduleAt] = useState(route.params?.schedule ? SCHEDULE_SLOTS[0].date : null);
  
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [tempDate, setTempDate] = useState(new Date());

  const [team1, setTeam1]       = useState(null);

  // The empty team slots breathe gently to say "start here" — still under Reduce Motion.
  const reduced = useReducedMotion();
  const pulseAnim = useSharedValue(1);
  useEffect(() => {
    if (reduced) { pulseAnim.value = 1; return; }
    pulseAnim.value = withRepeat(
      withSequence(
        withTiming(1.05, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseAnim.value }]
  }));

  useLayoutEffect(() => {
    // No nav header: it read "Start Match" directly above this screen's own
    // "CREATE NEW MATCH" headline — the same thing twice, costing the top third
    // of the screen. The back arrow moves into the body (as on TournamentDetail),
    // so losing the header doesn't strand anyone.
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const [team2, setTeam2]       = useState(null);
  const [loading, setLoading]   = useState(false);
  const [picker, setPicker]     = useState(null); // 'team1' | 'team2' | null

  const selectTeam = (team) => {
    if (picker === 'team1') setTeam1(team);
    else setTeam2(team);
    setPicker(null);
  };

  // Only Custom lets you type a length; every other format owns its own.
  const isCustomFormat = format.label === 'Custom';

  const handleFormatPress = (f) => {
    setFormat(f);
    // Leaving Custom snaps back to the chosen format's length. Coming INTO
    // Custom keeps whatever is on screen as the starting point, which is
    // friendlier than resetting to 10 the moment you ask to choose.
    if (f.label !== 'Custom') setOvers(String(f.value));
  };

  const onCreate = async () => {
    if (!team1) return showToast(`Select ${COMP} 1`, 'error');
    if (!team2) return showToast(`Select ${COMP} 2`, 'error');
    if (team1.id === team2.id) return showToast(`${COMP}s must be different`, 'error');
    
    // A match needs a squad for team sports — individual sports don't have squads
    const pc = (t) => Array.isArray(t.players) ? t.players.length : (typeof t.players === 'number' ? t.players : null);
    if (!indiv && (pc(team1) === 0 || pc(team2) === 0)) return;
    
    const parsedOvers = parseInt(overs, 10);
    if (isCricket && (!parsedOvers || parsedOvers < 1)) return showToast(`Enter valid ${sportFmt.unit.toLowerCase()}`, 'error');

    setLoading(true);
    try {
      const matchRes = await legendsApi.createMatch({
        participantType: indiv ? 'PLAYER' : 'TEAM',
        ...(indiv ? { player1Id: team1.id, player2Id: team2.id } : { team1Id: team1.id, team2Id: team2.id }),
        ...(isCricket ? { overs: parsedOvers, ballType } : {}),
        venue: venue.trim(),
        matchType: format.label,
        status: 'scheduled',
        ...(scheduleAt ? { startTime: scheduleAt.toISOString() } : {}),
        sport: sport.id,
      });

      if (!matchRes.success) {
        showToast(matchRes.error || 'Failed to create match', 'error');
        return;
      }

      showToast(scheduleAt ? 'Match scheduled ✓' : 'Match created ✓', 'success');
      // Hold the tick for a beat before leaving, so the drawer confirms rather
      // than the screen simply changing under you — the same beat the other
      // four take.
      setCreated(true);
      await new Promise((r) => setTimeout(r, 450));
      
      // Return to My Matches so the scorer can start the match (and toss/lineup)
      // from there when ready, rather than forcing an instant start.
      //
      // LEAVE THE MODAL FIRST, then navigate — do not reset the stack from
      // inside it. This screen is presented as a `transparentModal` with a
      // transparent cardStyle, and resetting rebuilds the route state
      // *underneath* a card that is still presented and still see-through,
      // which is how creating a match ended on a blank screen. Every other
      // create drawer in the app leaves with goBack(); this was the only one
      // reaching for reset, and the only one presented this way.
      //
      // The end state is identical — feed underneath, My Matches on top — but
      // reached by dismissing and pushing rather than by replacing the world.
      // "Now" means now. Scheduled fixtures wait in My Matches; a match you
      // said starts now goes straight to the toss — it used to land in the
      // list as "Upcoming" and need a second START MATCH tap. My Matches opens
      // the toss itself (autoStart): a third navigate fired from this closing
      // sheet left the sheet stuck on screen over the toss.
      const m = matchRes.data;
      const autoStart = !scheduleAt && !indiv && m?.id ? {
        id: m.id,
        team1: { id: team1.id, name: team1.name }, team2: { id: team2.id, name: team2.name },
        overs: m.overs || parsedOvers || 20,
        venue: m.venue || venue.trim(),
        matchType: m.matchType || format.label,
        sport: m.sport || sport.id,
      } : undefined;
      // Put the sheet away FIRST and leave from its onDismiss. It lives in the
      // app-root portal, so goBack() alone unmounted this screen and left the
      // sheet drawn over the toss with its spinner still turning.
      leaveAfterCreate.current = { params: autoStart ? { autoStart } : undefined };
      sheetRef.current?.dismiss();
      // If the dismiss callback never comes (sheet already closing), go anyway.
      setTimeout(() => finishLeaving(), 700);
    } catch {
      showToast('Something went wrong. Please try again.', 'error');
    } finally {
      setLoading(false);
    }
  };

  /* ── Section Header helper ─────────────────────────────── */

  /* ── Render ─────────────────────────────────────────────── */
  // Selected teams that have no players yet (a squad is required to start).
  const emptyTeams = [team1, team2].filter((t) => playerCount(t) === 0);
  const [created, setCreated] = useState(false);
  // The last of the five to get the guard. Picking two teams, a ground and a
  // date and then losing it to a stray back tap is the same loss as any of the
  // other drawers.
  const matchDirty = !!(team1 || team2 || venue || scheduleAt);
  const closeMatch = useDiscardGuard(
    matchDirty,
    useCallback(() => navigation.goBack(), [navigation]),
    { title: 'Discard this match?' },
  );

  // Pinned by the sheet, not merely placed after the scroll view — inside a
  // bottom sheet a trailing View drifts with the content. Same footerComponent
  // as the other four drawers.
  const renderMatchFooter = useCallback((props) => (
    <BottomSheetFooter {...props} bottomInset={0}>
      <StickyFooter>
        {/* The design system's button, not a local copy of one. This footer
            hand-rolled its own pair — which is why it sat out the pass that
            made every other drawer's submit black and brought it down to the
            48pt touch minimum: PrimaryButton was already imported here and
            never used.

            Cancel is gone. The drawer has a back arrow, a swipe-down and a
            backdrop tap, all of which already leave — a fourth way to go
            nowhere was taking a third of the footer from the one control the
            screen is for. */}
        <PrimaryButton
          label={scheduleAt ? 'Schedule' : 'Create'}
          icon={scheduleAt ? 'calendar-check' : 'check'}
          onPress={onCreate}
          loading={loading}
          done={created}
          disabled={!team1 || !team2 || emptyTeams.length > 0}
        />
      </StickyFooter>
    </BottomSheetFooter>
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [scheduleAt, loading, created, team1, team2, emptyTeams, tabClear, onCreate]);


  const sheetRef = useRef(null);
  // Bring a focused field into view. The sheet's content area ends at the
  // footer above the keyboard, but nothing scrolled — Venue, the last field,
  // was typed into behind CREATE. Same reveal as the form kit's DrawerScroll.
  const scrollRef = useRef(null);
  const revealRef = useRef({});
  const reveal = (key) => () => setTimeout(() => {
    const node = revealRef.current[key];
    const scroll = scrollRef.current;
    const inner = scroll?.getInnerViewNode?.();
    if (!node?.measureLayout || !inner) return;
    node.measureLayout(inner, (x, y) => scroll.scrollTo?.({ y: Math.max(0, y - 56), animated: true }), () => {});
  }, Platform.OS === 'ios' ? 320 : 120);
  useEffect(() => {
    const timer = setTimeout(() => {
      sheetRef.current?.present();
    }, 100);
    return () => clearTimeout(timer);
  }, []);

  // The sheet reports onDismiss for EVERY close — including the ones that
  // already navigated (the ✕ / discard guard call goBack() themselves). A second
  // goBack() then fired on a screen that was gone: "The action 'GO_BACK' was not
  // handled". Only navigate when the drawer was swiped/backdrop-dismissed while
  // this screen is still the focused one.
  // Set by a successful create: where to go once the sheet has closed.
  const leaveAfterCreate = useRef(null);
  const finishLeaving = useCallback(() => {
    const leave = leaveAfterCreate.current;
    if (!leave) return false;
    leaveAfterCreate.current = null;   // once, whichever of dismiss/timeout gets here first
    if (navigation.isFocused()) navigation.goBack();
    navigation.navigate('MyMatches', leave.params);
    return true;
  }, [navigation]);

  const handleDismiss = useCallback(() => {
    if (finishLeaving()) return;
    if (navigation.isFocused()) navigation.goBack();
  }, [navigation, finishLeaving]);

  // "Add" on the empty-squad warning. The sheet lives in the app-root portal,
  // so a screen pushed from here opened BEHIND it — Add looked like it did
  // nothing. Put the sheet away, open the empty team's squad, and on the way
  // back bring the sheet up again with fresh player counts, so the warning
  // clears once the squad is in.
  const leftForSquad = useRef(false);
  const teamsRef = useRef({ team1, team2 });
  teamsRef.current = { team1, team2 };
  const openSquad = () => {
    const t = emptyTeams[0];
    if (!t?.id) return;
    leftForSquad.current = true;
    navigation.navigate('TeamProfile', { teamId: t.id, initialTab: 'squad' });
    sheetRef.current?.dismiss();
  };
  useFocusEffect(useCallback(() => {
    if (!leftForSquad.current) return;
    leftForSquad.current = false;
    sheetRef.current?.present();
    const { team1: a, team2: b } = teamsRef.current;
    [[a, setTeam1], [b, setTeam2]].forEach(([t, set]) => {
      if (!t?.id) return;
      legendsApi.getTeam(t.id).then((res) => {
        if (res.success && res.data) set((cur) => (cur?.id === t.id ? { ...cur, players: res.data.players || [] } : cur));
      });
    });
  }, []));

  // With anything picked, a swipe down or a tap outside asks first, the same as
  // the X — they used to dismiss straight to nothing.
  const renderBackdrop = useCallback(
    (props) => (matchDirty
      ? <BottomSheetBackdrop {...props} {...DRAWER_BACKDROP} pressBehavior="none" onPress={closeMatch} />
      : <BottomSheetBackdrop {...props} {...DRAWER_BACKDROP} />),
    [matchDirty, closeMatch]
  );

  const ballOn = (id) => id === ballType;
  const customWhen = scheduleAt && !SCHEDULE_SLOTS.some((sl) => sl.date.getTime() === scheduleAt.getTime());

  return (
    <View style={s.root}>
      <BottomSheetModal
        {...drawerSheet}
        enablePanDownToClose={!matchDirty}
        ref={sheetRef}
        onDismiss={handleDismiss}
        backdropComponent={renderBackdrop}
        footerComponent={renderMatchFooter}
      >
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={c.bg} />
      <BottomSheetScrollView
        ref={scrollRef}
        contentContainerStyle={[s.scroll, { paddingBottom: FOOTER_CLEARANCE }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <DrawerHeader
          icon={sportDef?.icon || 'cricket'}
          title="Create New Match"
          subtitle={`${sport.name || 'Match'} · set up and start scoring`}
          onClose={closeMatch}
        />

        {/* Where this sits in starting a match. The toss and openers screens
            carry the same strip, so the four steps read as one flow. */}
        {isCricket && <Steps steps={MATCH_STEPS} current={0} style={s.steps} />}

        {/* Teams — the only decision that has to be made here. Two required
            choices get the room; everything below has a default. */}
        <View style={s.vsContainer}>
          {[['team1', team1, indiv ? 'Player 1' : 'Team A'],
            ['team2', team2, indiv ? 'Player 2' : 'Team B']].map(([slot, team, tag], i) => (
            <React.Fragment key={slot}>
              {i === 1 && (
                <View style={s.vsBadgeWrapper} pointerEvents="none">
                  <View style={s.vsBadge}>
                    <AppText variant="footnote" weight="900" color={c.onLime} maxFontSizeMultiplier={1}
                      style={{ fontStyle: 'italic' }}>VS</AppText>
                  </View>
                </View>
              )}
              <Pressable
                style={({ pressed }) => [s.teamCard, team && s.teamCardFilled, pressed && { opacity: 0.8 }]}
                onPress={() => setPicker(slot)}
                accessibilityRole="button"
                accessibilityLabel={team ? `${tag}: ${team.name}. Change` : `Choose ${tag}`}>
                {team ? (
                  <>
                    <Avatar name={team.name} uri={team.logoUrl || team.avatarUrl} size={40} shape={indiv ? 'circle' : 'rounded'} />
                    <AppText variant="subhead" weight="800" numberOfLines={2} style={s.center}>{team.name}</AppText>
                  </>
                ) : (
                  <Reanimated.View style={[s.teamEmpty, pulseStyle]}>
                    <View style={s.plusDisc}><Icon name="plus" size={20} color={c.lime} /></View>
                    <AppText variant="footnote" weight="700" tone="muted">{tag}</AppText>
                  </Reanimated.View>
                )}
              </Pressable>
            </React.Fragment>
          ))}
        </View>

        {/* Squad warning — which side is empty, and the way to fix it. */}
        {emptyTeams.length > 0 && (
          <Pressable
            style={({ pressed }) => [s.squadWarn, pressed && { opacity: 0.8 }]}
            onPress={openSquad}
            accessibilityRole="button"
            accessibilityLabel={`${emptyTeams.map((t) => t.name).join(' and ')} ${emptyTeams.length > 1 ? 'have' : 'has'} no players. Add players`}>
            <Icon name="account-alert-outline" size={18} color={c.warn} />
            <AppText variant="footnote" tone="secondary" numberOfLines={2} style={{ flex: 1 }}>
              {emptyTeams.map((t) => t.name).join(' & ')} {emptyTeams.length > 1 ? 'have' : 'has'} no players
            </AppText>
            <AppText variant="footnote" weight="800" tone="warn">Add players</AppText>
          </Pressable>
        )}

        {/* Format — a named format also fixes its own length, so the length
            box is only editable for Custom. */}
        <View style={s.row}>
          <Label>Format</Label>
          <View style={s.chipRow}>
            {FORMATS.map((f) => (
              <Chip key={f.label} label={f.label} selected={f.label === format.label} onPress={() => handleFormatPress(f)} />
            ))}
          </View>
        </View>

        {/* Overs / scoring unit, and the ball, on one line. */}
        <View style={s.inlineRow} ref={(r) => { revealRef.current.overs = r; }} collapsable={false}>
          <View style={s.oversCell}>
            <Label>{sportFmt.unit}</Label>
            {isCustomFormat ? (
              // The sheet's own input, so the drawer rises with the keyboard and
              // CREATE stays above it — a plain TextInput left it covered.
              <TextField
                // Digits only, three at most — capped here rather than with
                // maxLength, which would draw a character counter under the box.
                value={overs} onChangeText={(t) => setOvers(t.replace(/\D/g, '').slice(0, 3))}
                keyboardType="number-pad" onFocus={reveal('overs')}
                placeholder={String(FORMATS[0].value)}
                inputStyle={s.oversInput}
                inputComponent={BottomSheetTextInput}
                accessibilityLabel={`${sportFmt.unit}, editable`} />
            ) : (
              // The same number in the same place, just not a text box: a format
              // that owns its length should read as a fact, not an invitation.
              <View style={s.oversFixed}
                accessible accessibilityLabel={`${sportFmt.unit}: ${overs}, set by the ${format.label} format`}>
                <AppText variant="headline" tone="secondary" tabular>{overs}</AppText>
              </View>
            )}
          </View>
          {isCricket && (
            <View style={{ flex: 1 }}>
              <Label>Ball</Label>
              <View style={s.chipRow}>
                {BALL_TYPES.map((b) => (
                  <Chip key={b.id} label={b.label} selected={ballOn(b.id)} onPress={() => setBallType(b.id)} />
                ))}
              </View>
            </View>
          )}
        </View>

        {/* Venue — optional, so a single field. */}
        <View style={s.row} ref={(r) => { revealRef.current.venue = r; }} collapsable={false}>
          <Label>Venue</Label>
          <TextField
            icon="map-marker-outline"
            value={venue} onChangeText={setVenue}
            placeholder="Where is it being played?"
            autoCapitalize="words" returnKeyType="done" onFocus={reveal('venue')}
            inputComponent={BottomSheetTextInput}
            accessibilityLabel="Venue" />
        </View>

        {/* When — defaults to now, so it is the last and lightest row. */}
        <View style={s.row}>
          <Label>When</Label>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}
            style={s.whenScroll} contentContainerStyle={s.whenRow}>
            <Chip label="Now" icon="play-circle-outline" selected={!scheduleAt} onPress={() => setScheduleAt(null)} />
            {SCHEDULE_SLOTS.map((slot) => (
              <Chip key={slot.label} label={slot.label}
                selected={!!scheduleAt && scheduleAt.getTime() === slot.date.getTime()}
                onPress={() => setScheduleAt(slot.date)} />
            ))}
            <Chip label={customWhen ? 'Custom' : 'Pick date'} icon="calendar" selected={!!customWhen}
              onPress={() => { setTempDate(scheduleAt || new Date()); setShowDatePicker(true); }} />
          </ScrollView>
        </View>
        {scheduleAt && (
          <AppText variant="footnote" weight="700" tone="accent" style={{ marginTop: space.sm }}>
            {fmtDateTime(scheduleAt)}
          </AppText>
        )}

      </BottomSheetScrollView>

      {/* Team picker — a Sheet stacked on this one. */}
      <TeamPicker
        open={picker !== null}
        onClose={() => setPicker(null)}
        onSelect={selectTeam}
        excludeId={picker === 'team2' ? team1?.id : team2?.id}
        title={`Choose ${indiv ? 'player' : 'team'} ${picker === 'team1' ? '1' : '2'}`}
        sport={sport.id}
        indiv={indiv}
      />

      {/* Date & Time Pickers */}
      {showDatePicker && (
        <DateTimePicker
          value={tempDate}
          mode="date"
          display="default"
          onChange={(event, selectedDate) => {
            setShowDatePicker(false);
            if (event.type === 'set' && selectedDate) {
              setTempDate(selectedDate);
              setTimeout(() => setShowTimePicker(true), 100);
            }
          }}
        />
      )}

      {showTimePicker && (
        <DateTimePicker
          value={tempDate}
          mode="time"
          display="default"
          onChange={(event, selectedTime) => {
            setShowTimePicker(false);
            if (event.type === 'set' && selectedTime) {
              setScheduleAt(selectedTime);
            }
          }}
        />
      )}
    </BottomSheetModal>
    </View>
  );
};

/* ─── Styles ─────────────────────────────────────────────── */
const makeS = (c) => StyleSheet.create({
  root: { flex: 1, backgroundColor: c.bg },
  scroll: { paddingHorizontal: space.lg, paddingBottom: space.xl },
  steps: { marginTop: space.xs, marginBottom: space.md },
  center: { textAlign: 'center' },

  // A label and its control, stacked, is the unit this form is built from.
  row: { marginTop: space.md },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  inlineRow: { flexDirection: 'row', gap: space.md, marginTop: space.md },

  oversCell: { width: 88 },
  oversInput: { textAlign: 'center', fontWeight: '800' },
  oversFixed: {
    minHeight: 48, borderRadius: radius.md, backgroundColor: c.surfaceHigh,
    alignItems: 'center', justifyContent: 'center',
  },

  /* ── Teams ─────────────────────────────────── */
  vsContainer: {
    // The gap is the VS badge's room, so a picked team's card stops short of it.
    flexDirection: 'row', alignItems: 'stretch', gap: space['5xl'],
    backgroundColor: c.surfaceLow, borderRadius: radius.xxl, padding: space.xs + 2,
    borderWidth: 1, borderColor: c.surfaceHigh,
  },
  teamCard: {
    flex: 1, minHeight: 96, borderRadius: radius.xl,
    alignItems: 'center', justifyContent: 'center',
    paddingVertical: space.sm, paddingHorizontal: space.lg, gap: space.xs + 2,
  },
  teamCardFilled: { backgroundColor: c.surfaceHigh },
  teamEmpty: { alignItems: 'center', gap: space.xs + 2 },
  plusDisc: {
    width: 40, height: 40, borderRadius: radius.md, backgroundColor: c.surfaceHigh,
    alignItems: 'center', justifyContent: 'center',
  },
  vsBadgeWrapper: {
    position: 'absolute', left: '50%', top: '50%',
    transform: [{ translateX: -22 }, { translateY: -22 }],
    zIndex: 10, width: 44, height: 44, borderRadius: radiusScale.full,
    backgroundColor: c.tintAccent, justifyContent: 'center', alignItems: 'center',
  },
  vsBadge: {
    width: 32, height: 32, borderRadius: radiusScale.full, backgroundColor: c.lime,
    justifyContent: 'center', alignItems: 'center',
  },

  /* ── Squad-required warning ────────────────── */
  squadWarn: {
    flexDirection: 'row', alignItems: 'center', gap: space.sm,
    marginTop: space.md, minHeight: 44, paddingHorizontal: space.md, paddingVertical: space.sm,
    borderRadius: radius.md, borderWidth: 1, borderColor: c.warn,
  },

  /* ── When (schedule) ───────────────────────── */
  whenScroll: { flexGrow: 0, flexShrink: 0 },
  whenRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingRight: space.xs },
});

export default StartMatchScreen;
