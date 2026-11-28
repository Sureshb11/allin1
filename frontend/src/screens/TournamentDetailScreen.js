import { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';
import { fitTeamName } from '../utils/names';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl,
  ActivityIndicator, Modal, Alert, TextInput, Image, Linking, Platform, Share
} from 'react-native';
import { tournamentLink } from '../utils/shareLinks';
import { payThroughLink } from '../utils/payments';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import HexAvatar from '../components/HexAvatar';
import { showToast } from '../components/Toast';
import legendsApi from '../services/LegendsApi';
import LeaderboardIndex from '../components/LeaderboardIndex';
import { getSport } from '../sports';
import { joinPolicy, capacity, effectiveStatus } from '../utils/tournamentPolicy';
import FocusedImage from '../components/FocusedImage';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useFocusEffect } from '@react-navigation/native';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { useHideTabBarOnScroll } from '../components/AutoHideTabBar';
import { GestureDetector } from 'react-native-gesture-handler';
import Reanimated, { FadeInRight, FadeInLeft, useSharedValue, useAnimatedStyle, withTiming, Easing } from 'react-native-reanimated';
import useFilterSwipe, { filterEntering } from '../utils/useFilterSwipe';

import KeyboardSafe from '../components/KeyboardSafe';
import EmptyState, { LoadingState } from '../components/EmptyState';
import ScreenHeader from '../components/ScreenHeader';
import { Button, Skeleton } from '../components/ui';
import { space, type, type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fmtDate, fmtTime, fmtMoney, CURRENCY_SIGN, plural } from '../utils/format';
import BoundaryTracker from '../components/BoundaryTracker';
const TABS = ['Overview', 'Points Table', 'Schedule', 'Leaderboard'];
// What the tabs say. The keys stay as they were: routes and push taps pass
// them as initialTab.
const TAB_LABEL = { 'Points Table': 'Points', Schedule: 'Fixtures', Leaderboard: 'Stats' };

// Create Tournament asks for ten sections' worth of detail. This screen showed
// six info cards, the description and the organiser's name — so a logo, a cover
// image, the ground, the registration window, the entry fee, the squad limits,
// the match rules, the points system, the prize breakdown and every way of
// contacting the organiser were all collected, stored, and never shown again.
//
// Everything below renders only when it has something to say, so a tournament
// created with just the twelve required fields looks the same as it did rather
// than sprouting a screenful of dashes.

const RULE_LABELS = {
  wide: 'Wides', noBall: 'No balls', freeHit: 'Free hit', legBye: 'Leg byes', bye: 'Byes',
  dls: 'DLS', superOver: 'Super over', powerplay: 'Powerplay', penaltyRuns: 'Penalty runs',
};
const TIEBREAK_LABELS = {
  points: 'Points', nrr: 'Net Run Rate', h2h: 'Head-to-head', wins: 'Wins', boundaries: 'Boundary count',
};
const REG_TYPE_LABELS = { open: 'Open to any team', invite: 'Invite only', approval: 'Approval required' };

const fmtDay = (d) => fmtDate(d, { year: true });
const joinWith = (...parts) => parts.filter(Boolean).join(', ');

// A titled block of label/value rows that disappears when every row is empty.
function DetailSection({ title, icon, rows, children }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const shown = (rows || []).filter(([, v]) => v !== null && v !== undefined && v !== '' && v !== '—');
  if (!shown.length && !children) return null;
  return (
    <View style={styles.section}>
      <View style={styles.detailHead}>
        <Icon name={icon} size={15} color={DS.lime} />
        <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>{title}</Text>
      </View>
      {shown.map(([k, v]) => (
        <View key={k} style={styles.detailRow}>
          <Text style={styles.detailKey}>{k}</Text>
          <Text style={styles.detailVal} numberOfLines={2}>{String(v)}</Text>
        </View>
      ))}
      {children}
    </View>
  );
}

// Series honours, iconed the same as the post-match awards popup — the same
// award should look the same wherever it's won.
// How many registered teams the Overview shows before it needs a tap.
const TEAMS_COLLAPSED = 5;

const SERIES_AWARD_ICON = { batter: 'cricket', bowler: 'bowling', fielder: 'hand-back-right' };

const captainOf = (team) => team?.captain?.name || team?.captainName || (team?.players && team.players[0]?.name) || 'TBD';
const initials2 = (name) => {
  const w = (name || '').trim().split(/\s+/).filter(Boolean);
  if (w.length === 0) return 'T';
  if (w.length === 1) return w[0].slice(0, 2).toUpperCase();
  return (w[0][0] + w[w.length - 1][0]).toUpperCase();
};

const makeStatusColors = (DS) => ({
  upcoming: { bg: DS.lime + '22', text: DS.lime },
  ongoing: { bg: DS.lime + '22', text: DS.lime },
  completed: { bg: DS.surfaceHigh, text: DS.textMuted },
});

export default function TournamentDetailScreen({ route, navigation }) {
  const DS = useTheme().colors;
  const hideTabBar = useHideTabBarOnScroll();

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);
  const styles = useThemedStyles(makeStyles);
  const STATUS_COLORS = makeStatusColors(DS);
  const { tournamentId } = route.params || {};
  const [tournament, setTournament] = useState(null);
  const [pointsTable, setPointsTable] = useState([]);
  // One table per stage when the API offers them (see lib/standings.js). The
  // flat pointsTable stays for a single-group tournament and for an API that
  // predates stages.
  const [stages, setStages] = useState([]);
  const [schedule, setSchedule] = useState([]);
  const [showAllTeams, setShowAllTeams] = useState(false);
  const [activeTab, setActiveTab] = useState(TABS.includes(route.params?.initialTab) ? route.params.initialTab : 'Overview');

  // Swipe between tabs, the same gesture the team profile and every list screen
  // use. This screen had none — not a dead one, none at all, which is why
  // swiping did nothing here while it worked everywhere else.
  const tabSwipe = useFilterSwipe(TABS, activeTab, setActiveTab);


  // The underline slides rather than blinking from one tab to the next. These
  // four are equal flex:1 widths, so unlike the team profile's word-width tabs
  // there is nothing to measure per tab — one bar width is enough.
  const [barW, setBarW] = useState(0);
  const tabIndex = Math.max(0, TABS.indexOf(activeTab));
  const lineX = useSharedValue(0);
  const linePlaced = useRef(false);
  useEffect(() => {
    if (!barW) return;
    const to = (barW / TABS.length) * tabIndex;
    lineX.value = linePlaced.current
      ? withTiming(to, { duration: 240, easing: Easing.out(Easing.cubic) })
      : to;
    linePlaced.current = true;
  }, [tabIndex, barW, lineX]);
  const lineStyle = useAnimatedStyle(() => ({ transform: [{ translateX: lineX.value }] }));

  // Which way the arriving tab comes in from, so a swipe looks like one.
  const prevTabIndex = useRef(tabIndex);
  const forward = tabIndex >= prevTabIndex.current;
  useEffect(() => { prevTabIndex.current = tabIndex; }, [tabIndex]);
  const [loading, setLoading] = useState(true);
  const [showParticipantPicker, setShowParticipantPicker] = useState(false);
  const [pickerMode, setPickerMode] = useState('add'); // 'add' (organiser) | 'join' (participant request)
  const [selectedParticipantIds, setSelectedParticipantIds] = useState(new Set());
  const [myParticipants, setMyParticipants] = useState([]);
  const [myUserId, setMyUserId] = useState(null);      // to decide organiser vs participant
  const [joinRequests, setJoinRequests] = useState([]); // pending requests (organiser view)
  const [myRequests, setMyRequests] = useState([]);     // the caller's own requests (requester view)
  const [requestNote, setRequestNote] = useState('');   // one-line pitch sent with a join request
  const [processing, setProcessing] = useState(false);
  const [paidTeams, setPaidTeams] = useState(() => new Set()); // entry fee paid in-app
  const [payingTeam, setPayingTeam] = useState(null);
  const [showAutoScheduleModal, setShowAutoScheduleModal] = useState(false);
  const [scheduleFormat, setScheduleFormat] = useState('classic_t20');
  const [autoSplit, setAutoSplit] = useState(true);
  const [manualGroups, setManualGroups] = useState({});
  // Record-result modal state
  const [leaderboard, setLeaderboard] = useState(null); // { batsmen, bowlers, awards }
  const [boards, setBoards] = useState(null);           // the full 35-board set
  const [tourneyTotals, setTourneyTotals] = useState(null); // { fours, sixes } across every fixture
  const [scheduleView, setScheduleView] = useState(route.params?.bracket ? 'bracket' : 'fixtures'); // Schedule tab sub-view
  const [resultFixture, setResultFixture] = useState(null); // fixture being scored
  const [abandoned, setAbandoned] = useState(false);        // washout: no result, no NRR
  const [scoreA, setScoreA] = useState('');
  const [scoreB, setScoreB] = useState('');
  const [oversA, setOversA] = useState('');
  const [oversB, setOversB] = useState('');

  useEffect(() => {
    if (showAutoScheduleModal && tournament?.teams) {
      const initialGroups = {};
      tournament.teams.forEach(t => {
        if (t.group) initialGroups[t.team.id] = t.group;
      });
      setManualGroups(initialGroups);
    }
  }, [showAutoScheduleModal, tournament]);

  const [refreshing, setRefreshing] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  // The whole screen's data. `first` is the mount: only then does the JOIN
  // shortcut open the picker; a pull-to-refresh or a retry just re-reads.
  const loadAll = useCallback(async ({ first = false } = {}) => {
    {
      const [tRes, stRes, ptRes, schRes, meRes] = await Promise.all([
        legendsApi.getTournament(tournamentId),
        legendsApi.getTournamentStandings(tournamentId),   // Module 2 computed table
        legendsApi.getTournamentPointsTable(tournamentId), // fallback (older API)
        legendsApi.getTournamentSchedule(tournamentId),
        legendsApi.getMe(),                                // to tell organiser from participant
      ]);
      if (tRes.success) setTournament(tRes.data);
      // A failed read is not "not found": keep what's on screen and say so.
      setLoadFailed(!tRes.success);
      // Prefer the computed standings; fall back to the legacy points table.
      if (stRes.success && stRes.data.length) setPointsTable(stRes.data);
      else if (ptRes.success) setPointsTable(ptRes.data);
      if (stRes.success) setStages(stRes.stages || []);
      if (schRes.success) setSchedule(schRes.data);

      const myId = meRes.success ? meRes.data?.user?.id : null;
      setMyUserId(myId);

      // Sport isolation: only offer same-sport participants for this tournament.
      const sportId = tRes.success ? tRes.data.sport : undefined;
      const isIndividual = sportId ? getSport(sportId)?.individual : false;
      const myParticipantsRes = isIndividual 
        ? await legendsApi.getPlayers(sportId) 
        : await legendsApi.getTeams(sportId);
      if (myParticipantsRes.success) setMyParticipants(myParticipantsRes.data);

      // Organiser (creator, or any legacy tournament with no recorded organiser)
      // sees the pending join requests to approve/reject.
      const t = tRes.success ? tRes.data : null;
      if (t && (!t.organizerId || t.organizerId === myId)) {
        const jr = await legendsApi.getTournamentJoinRequests(tournamentId);
        if (jr.success) setJoinRequests(jr.data);
      } else {
        // Participant side: their own pending requests, so they can see the
        // status and reach the chat they're half of.
        const mine = await legendsApi.getMyJoinRequests(tournamentId);
        if (mine.success) setMyRequests(mine.data);
      }
      if (Number(t?.registration?.entryFee) > 0) loadPaid();

      setLoading(false);
      if (!first) return;

      // Arrived from the list's JOIN button: open the picker straight away
      // rather than landing on Overview and making them find it again. Not for
      // the organiser — they can't request to join their own tournament — and
      // not once it's over.
      const isOrg = t && (!t.organizerId || t.organizerId === myId);
      if (route.params?.join && !isOrg && joinPolicy(t, (t?.teams || []).length).open) {
        setPickerMode('join');
        setShowParticipantPicker(true);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentId]);
  useEffect(() => { loadAll({ first: true }); }, [loadAll]);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    // The leaderboard is fetched lazily by its tab; dropping it makes that
    // tab read it again.
    setLeaderboard(null); setBoards(null);
    try { await loadAll(); } finally { setRefreshing(false); }
  }, [loadAll]);
  const retry = () => { setLoading(true); loadAll(); };
  const insets = useSafeAreaInsets();

  // Coming back from an edit, the header and every section have to show what
  // was just saved. Mount already loaded, so the first focus is skipped rather
  // than fetching the same thing twice.
  const firstFocus = useRef(true);
  useFocusEffect(useCallback(() => {
    if (firstFocus.current) { firstFocus.current = false; return; }
    legendsApi.getTournament(tournamentId).then((r) => { if (r.success) setTournament(r.data); });
  }, [tournamentId]));

  // The wizard already asked what shape this tournament is. The schedule sheet
  // asked again, under different names, and defaulted to Classic T20 — so a
  // tournament created as Knockout offered to generate a league. The category
  // picks the default; the organiser can still change it, since these four are
  // finer-grained than the six the wizard offers.
  const CATEGORY_TO_FORMAT = {
    'Knockout': 'knockout',
    'Double Elimination': 'knockout',
    'League': 'classic_t20',
    'Round Robin': 'classic_t20',
    'League + Knockout': 'classic_t20',
  };
  useEffect(() => {
    const suggested = CATEGORY_TO_FORMAT[tournament?.category];
    if (suggested) setScheduleFormat(suggested);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournament?.category]);

  // Lazily load the leaderboard the first time the Leaders tab is opened.
  useEffect(() => {
    if (activeTab === 'Leaderboard' && !leaderboard) {
      legendsApi.getTournamentLeaderboard(tournamentId).then(r =>
        setLeaderboard(r.success ? r.data : { batsmen: [], bowlers: [], awards: [] }));
      // The thirty-five boards, same as a team's. Separate call because the two
      // answer different questions: this is the board set, the one above is the
      // series awards that sit at the top of the tab.
      legendsApi.getTournamentStats(tournamentId).then(r => {
        setBoards(r.success ? (r.data.leaderboards || {}) : {});
        if (r.success && r.data.team_stats) setTourneyTotals({ fours: r.data.team_stats.fours || 0, sixes: r.data.team_stats.sixes || 0 });
      });
    }
  }, [activeTab, leaderboard, tournamentId]);

  const toggleParticipantSelection = (id) => {
    const next = new Set(selectedParticipantIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      const currentCount = (tournament?.teams || []).length;
      if (tournament?.maxTeams && currentCount + next.size >= tournament.maxTeams) {
        alert(`Tournament is limited to ${tournament.maxTeams} participants.`);
        return;
      }
      next.add(id);
    }
    setSelectedParticipantIds(next);
  };

  const handleRegisterSelectedParticipants = async () => {
    if (selectedParticipantIds.size === 0) return;
    setProcessing(true);

    const isIndividual = getSport(tournament?.sport)?.individual;
    
    // Filter out participants already in the tournament
    const existingIds = new Set((tournament?.teams || []).map(t => t.team.id));
    const toSubmit = [...selectedParticipantIds].filter(id => !existingIds.has(id));

    let successCount = 0;
    let lastError = '';
    for (const id of toSubmit) {
      const payload = isIndividual 
        ? { participantType: 'PLAYER', playerId: id }
        : { participantType: 'TEAM', teamId: id };
        
      const res = pickerMode === 'join'
        ? await legendsApi.requestToJoinTournament(tournamentId, payload, requestNote)
        : await legendsApi.registerTeamInTournament(tournamentId, payload);
        
      if (res.success) successCount++; else lastError = res.error || lastError;
    }

    // Organiser-added teams show up in the approved list immediately; requests don't.
    if (successCount > 0 && pickerMode === 'add') {
      const tRes = await legendsApi.getTournament(tournamentId);
      if (tRes.success) setTournament(tRes.data);
    }

    setShowParticipantPicker(false);
    setSelectedParticipantIds(new Set());
    setProcessing(false);
    if (pickerMode === 'join' && successCount > 0) {
      alert(`Request sent to the organiser for ${successCount} participant${successCount !== 1 ? 's' : ''}. You'll be notified when it's approved.`);
    } else if (successCount === 0 && lastError) {
      alert(lastError);
    }
  };

  const loadPaid = async () => {
    const r = await legendsApi.getTournamentPayments(tournamentId);
    if (r.success) setPaidTeams(new Set(r.data.map((p) => p.teamId)));
  };

  // Entry fee → Razorpay Payment Link → organiser's UPI (Route). Back in the
  // app, the server re-reads the link, so a closed browser tab still counts.
  const payEntryFee = async (teamId) => {
    if (payingTeam) return;
    setPayingTeam(teamId);
    const r = await payThroughLink(() => legendsApi.payTournamentEntry(tournamentId, teamId));
    setPayingTeam(null);
    if (r.status === 'paid') {
      setPaidTeams((prev) => new Set([...prev, teamId]));
      showToast('The organiser has your entry fee.', 'success', 3200, { title: 'Entry fee paid' });
    } else if (r.status === 'pending') {
      showToast('Payment not completed yet. If you paid, it will show here shortly.', 'info');
      loadPaid();
    } else {
      showToast(r.error || 'Couldn’t start the payment', 'error');
    }
  };

  const reloadRequests = async () => {
    const jr = await legendsApi.getTournamentJoinRequests(tournamentId);
    if (jr.success) setJoinRequests(jr.data);
  };

  const handleApproveRequest = async (teamId) => {
    setProcessing(true);
    const res = await legendsApi.approveJoinRequest(tournamentId, teamId);
    if (res.success) {
      await reloadRequests();
      const tRes = await legendsApi.getTournament(tournamentId);
      if (tRes.success) setTournament(tRes.data);
    } else {
      alert(res.error || 'Failed to approve');
    }
    setProcessing(false);
  };

  const handleRejectRequest = async (teamId) => {
    setProcessing(true);
    const res = await legendsApi.rejectJoinRequest(tournamentId, teamId);
    if (res.success) await reloadRequests();
    else alert(res.error || 'Failed to reject');
    setProcessing(false);
  };

  // Open the requester↔organiser conversation. The room is created server-side
  // on first use, so this works the same whether or not they've talked before.
  const openRequestChat = async (teamId, teamName) => {
    setProcessing(true);
    const res = await legendsApi.openJoinRequestChat(tournamentId, teamId);
    setProcessing(false);
    if (res.success && res.data?.chatRoomId) {
      navigation.navigate('Chat', { chatId: res.data.chatRoomId, chatName: res.data.name || teamName || 'Chat' });
    } else {
      showToast(res.error || 'Could not open the chat', 'error');
    }
  };

  // Has this team played anything that counts? Removing one that has is what
  // the server now refuses (409): the fixture rows survive the delete, so their
  // opponents keep the points while the team vanishes from the table. The check
  // is repeated here only so the trash icon can disappear before it is tapped —
  // the server is the one that decides.
  const hasPlayed = (teamId) =>
    schedule.some((m) => m.status === 'completed' && (m.team1?.id === teamId || m.team2?.id === teamId));

  const handleRemoveTeam = (teamId, teamName) => {
    // Was a bare one-tap delete. A mis-tap on a 20pt icon dropped a team out of
    // a live tournament with no way back.
    Alert.alert(
      'Remove team?',
      `${teamName || 'This team'} will be taken out of the tournament. They can be added again, but any groups or fixtures they're in will need redoing.`,
      [
        { text: 'Keep', style: 'cancel' },
        { text: 'Remove', style: 'destructive', onPress: () => doRemoveTeam(teamId) },
      ],
    );
  };

  const doRemoveTeam = async (teamId) => {
    setProcessing(true);
    const res = await legendsApi.removeTeamFromTournament(tournamentId, teamId);
    if (res.success) {
      const tRes = await legendsApi.getTournament(tournamentId);
      if (tRes.success) setTournament(tRes.data);
    } else {
      showToast(res.error || 'Failed to remove team', 'error');
    }
    setProcessing(false);
  };

  const handleAutoSchedule = async () => {
    setProcessing(true);
    
    // Save manual groups if autoSplit is false
    if (!autoSplit) {
      const assignments = Object.keys(manualGroups).map(teamId => {
        const tTeam = tournament.teams.find(t => t.team.id === teamId);
        return { id: tTeam.id, group: manualGroups[teamId] };
      });
      await legendsApi.assignTournamentGroups(tournamentId, assignments);
    }
    
    const res = await legendsApi.autoScheduleTournament(tournamentId, { format: scheduleFormat, autoSplit });
    if (res.success) {
      const schRes = await legendsApi.getTournamentSchedule(tournamentId);
      if (schRes.success) setSchedule(schRes.data);
      const tRes = await legendsApi.getTournament(tournamentId);
      if (tRes.success) setTournament(tRes.data); // Reload teams for group badges
      setShowAutoScheduleModal(false);
      showToast((res.data?.count != null ? `Generated ${plural(res.data.count, 'fixture')}` : 'Fixtures generated'), 'success');
    } else {
      showToast(res.error || 'Failed to generate schedule', 'error');
    }
    setProcessing(false);
  };

  // Re-fetch schedule + standings + teams (after a result, the bracket may have
  // advanced and the points table changed).
  const reloadData = async () => {
    const [schRes, stRes, tRes] = await Promise.all([
      legendsApi.getTournamentSchedule(tournamentId),
      legendsApi.getTournamentStandings(tournamentId),
      legendsApi.getTournament(tournamentId),
    ]);
    if (schRes.success) setSchedule(schRes.data);
    if (stRes.success && stRes.data.length) setPointsTable(stRes.data);
    if (tRes.success) setTournament(tRes.data);
    setLeaderboard(null); // stale after a result → re-fetch when Leaders tab reopens
    setBoards(null);
  };

  const openResult = (fixture) => {
    setResultFixture(fixture);
    // Re-opening a fixture already filed as a washout should show it as one,
    // not as a blank scoreline.
    setAbandoned(fixture.resultKind === 'noResult');
    const defOvers = tournament?.overs ? String(tournament.overs) : '';
    const s1 = fixture.resultStats?.[fixture.team1?.id];
    const s2 = fixture.resultStats?.[fixture.team2?.id];
    setScoreA(s1?.scored != null ? String(s1.scored) : '');
    setScoreB(s2?.scored != null ? String(s2.scored) : '');
    setOversA(s1?.oversFaced != null ? String(s1.oversFaced) : defOvers);
    setOversB(s2?.oversFaced != null ? String(s2.oversFaced) : defOvers);
  };

  const submitResult = async () => {
    const f = resultFixture;
    if (!f?.team1?.id || !f?.team2?.id) return;

    let resultKind = 'noResult', winnerTeamId = null, stats = {};
    if (!abandoned) {
      const a = parseInt(scoreA, 10), b = parseInt(scoreB, 10);
      if (Number.isNaN(a) || Number.isNaN(b)) return showToast('Enter both scores', 'error');
      const ovA = parseFloat(oversA) || 0, ovB = parseFloat(oversB) || 0;
      resultKind = a === b ? 'tie' : 'win';
      winnerTeamId = a === b ? null : (a > b ? f.team1.id : f.team2.id);
      // An abandoned match sends no stats at all: the standings engine only
      // reads what's here, so an empty payload is what keeps a washout out of
      // Net Run Rate.
      stats = {
        [f.team1.id]: { scored: a, conceded: b, oversFaced: ovA, oversBowled: ovB },
        [f.team2.id]: { scored: b, conceded: a, oversFaced: ovB, oversBowled: ovA },
      };
    }
    setProcessing(true);
    const res = await legendsApi.reportTournamentResult(tournamentId, { tmId: f.id, winnerTeamId, resultKind, stats });
    if (res.success) {
      setResultFixture(null);
      setAbandoned(false);
      await reloadData();
      showToast(res.data?.resolved > 0
        ? 'Result saved — next-round fixtures updated'
        : 'Result saved', 'success');
    } else {
      showToast(res.error || 'Failed to save result', 'error');
    }
    setProcessing(false);
  };

  // Start a real ball-by-ball match for this fixture: create the match (seeded
  // from the tournament + sport-safe), link it to the fixture, then jump into the
  // scoring flow. When that match completes, the fixture auto-finalizes.
  const startFixtureMatch = async (fixture) => {
    if (!fixture?.team1?.id || !fixture?.team2?.id) return;
    setProcessing(true);
    const sportId = tournament.sport || 'cricket';
    const overs = tournament.overs || 20;
    const venue = tournament.venue || fixture.venue || '';
    const res = await legendsApi.createMatch({
      team1Id: fixture.team1.id,
      team2Id: fixture.team2.id,
      overs,
      venue,
      matchType: tournament.format || 'T20',
      // Tournaments store "Leather" / "Tennis"; matches use 'leather' / 'tennis' (the
      // server normalises too). A capitalised one missed My Stats' Leather tab.
      ...(sportId === 'cricket' ? { ballType: String(tournament.ballType || 'leather').toLowerCase() } : {}),
      status: 'scheduled',
      sport: sportId,
    });
    if (!res.success) { setProcessing(false); alert(res.error || 'Could not start match'); return; }
    const matchId = res.data.id;
    await legendsApi.linkTournamentFixtureMatch(tournamentId, fixture.id, matchId);
    await reloadData();
    setProcessing(false);

    const inningsRes = await legendsApi.getMatchInnings(matchId);
    const firstInning = inningsRes.success && inningsRes.data.length > 0 ? inningsRes.data[0] : null;
    // TournamentDetail, TossLineup and Scoring share one stack → navigate directly.
    navigation.navigate('TossLineup', {
      team1: fixture.team1.name, team2: fixture.team2.name,
      overs: String(overs), venue, matchType: tournament.format || 'T20',
      ballType: String(tournament.ballType || 'leather').toLowerCase(),
      matchId, team1Id: fixture.team1.id, team2Id: fixture.team2.id,
      firstInningId: firstInning?.id, sport: getSport(sportId),
    });
  };

  // Any fixture that was played through the app has a real match behind it, and
  // its scorecard was unreachable from here: the card is a plain View, and the
  // only actions were organiser-only AND gated on `!completed`. So the one thing
  // everybody wants after a game — the scorecard — was the one thing a finished
  // fixture would not give you. Not gated on isOrganizer: reading a scorecard is
  // not an organiser's privilege.
  const openFixtureScorecard = (fixture) => {
    if (!fixture?.matchId) return;
    navigation.navigate('Scorecard', { matchId: fixture.matchId });
  };

  const resumeFixtureMatch = (fixture) => {
    if (!fixture?.matchId) return;
    navigation.navigate('Scoring', { resume: true, matchId: fixture.matchId });
  };

  if (loading) {
    // Header stays up while loading so there's always a way back.
    return (
      <View style={{ flex: 1, backgroundColor: DS.bg }}>
        <ScreenHeader title="Tournament" />
        <LoadingState label="Loading tournament…" />
      </View>
    );
  }

  if (!tournament) {
    // Header kept so there's a way back; a failed read offers a retry rather
    // than claiming the tournament doesn't exist.
    return (
      <View style={{ flex: 1, backgroundColor: DS.bg }}>
        <ScreenHeader title="Tournament" />
        {loadFailed
          ? <EmptyState icon="cloud-off-outline" title="Couldn't load this tournament"
              subtitle="Check your connection and try again." action={{ label: 'Try again', onPress: retry }} />
          : <EmptyState icon="trophy-broken" title="Tournament not found"
              subtitle="It may have been deleted by its organiser." />}
      </View>
    );
  }

  const statusColor = STATUS_COLORS[tournament.status] || STATUS_COLORS.upcoming;

  // Only the creator manages the tournament. Legacy tournaments with no recorded
  // organiser stay open (matches the backend's fallback) so old data isn't locked out.
  const isOrganizer = !tournament.organizerId || (!!myUserId && tournament.organizerId === myUserId);
  // Teams this user can enter: ones they own, OR ones they play for. This used
  // to be owner-only, which contradicted the app's own "My Teams" (owned OR
  // played for) — a player saw their team listed as theirs on one screen and was
  // told they owned none on this one. The organiser approves either way.
  const myEntryParticipants = myParticipants.filter(p =>
    p.ownerId === myUserId || (p.players && p.players.some(m => m.userId === myUserId)) || (p.userId === myUserId)
  );

  // The config blocks, each defaulted so a tournament created before these
  // columns existed reads as "nothing to show" rather than throwing.
  const loc     = tournament.location || {};
  const reg     = tournament.regWindow || {};
  const entry   = tournament.registration || {};
  const rules   = tournament.rules || {};
  const pts     = tournament.pointsRules || {};
  const prizes  = tournament.prizes || {};
  const contact = tournament.contact || {};
  const sign    = CURRENCY_SIGN[entry.currency] || '';
  // Fees in rupees can be paid in-app; anything else is settled directly.
  const feeDue  = Number(entry.entryFee) > 0 && (entry.currency || 'INR') === 'INR';
  const enabledRules = Object.keys(RULE_LABELS).filter((k) => rules[k]);
  // Whether a team can ask to join, and why not when it can't.
  const policy = joinPolicy(tournament, (tournament.teams || []).length);
  // Full, and whether it has actually started — the stored status goes stale the
  // moment the start date passes or the last place is taken.
  const cap = capacity(tournament, (tournament.teams || []).length);
  const liveStatus = effectiveStatus(tournament, (tournament.teams || []).length);
  const acceptsTeams = ['upcoming', 'ongoing'].includes(liveStatus) && !cap.full;

  // The add-teams FAB. It used to be gated on the tournament's status ALONE, and
  // its onPress never set pickerMode — so it fell through to the state's default
  // of 'add', the organiser flow. An accepted participant tapping it got the
  // organiser's "Select Teams" picker and could try to add teams to someone
  // else's tournament. The server always refused (POST /:id/teams is behind
  // requireOrganizer), so this was an offer the app could not honour rather than
  // a way in — but offering it at all is the bug.
  //
  // Same rule the "Add More Teams / Request to Join" link below the team list
  // already used: the organiser adds, everyone else may only ask, and only while
  // the tournament is open to asking.
  //
  // One flag, because the tab bodies reserve bottom padding for this button and
  // it is the only thing floating over them now the dock is gone from the route.
  // Requests still pending, plus approved ones whose fee is still owed.
  const yourRequests = myRequests.filter((r) => r.status === 'pending'
    || (feeDue && r.status === 'approved' && !paidTeams.has(r.team?.id)));
  const canAddTeams = isOrganizer && ['upcoming', 'ongoing'].includes(tournament.status);
  const canRequestJoin = !isOrganizer && acceptsTeams && policy.open && myEntryParticipants.length > 0;
  // The one primary action, pinned under the tabs: pay an entry fee that's
  // owed, else ask to join, else (organiser) add teams. It was a bare "+" /
  // person icon floating over the content, with no word on it.
  const owed = !isOrganizer && feeDue ? myRequests.find((r) => r.status === 'approved' && !paidTeams.has(r.team?.id)) : null;
  const showFab = !!owed || canAddTeams || canRequestJoin;
  const refreshCtl = <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={DS.lime} colors={[DS.lime]} />;
  // Anything drawn over the cover photo needs the light treatment; without a
  // cover the header is an ordinary surface and keeps the theme's colours.
  const onCover = !!tournament.banner;

  // "15–16 Aug 2026" rather than two cards. Same month and year collapse; a
  // range spanning either keeps what it needs to stay unambiguous.
  const dateRange = (() => {
    const a = tournament.startDate ? new Date(tournament.startDate) : null;
    const b = tournament.endDate ? new Date(tournament.endDate) : null;
    if (!a && !b) return null;
    const d = (x, opts) => x.toLocaleDateString('en-IN', opts);
    if (!b) return d(a, { day: 'numeric', month: 'short', year: 'numeric' });
    if (!a) return d(b, { day: 'numeric', month: 'short', year: 'numeric' });
    const sameYear = a.getFullYear() === b.getFullYear();
    const sameMonth = sameYear && a.getMonth() === b.getMonth();
    if (a.getTime() === b.getTime()) return d(a, { day: 'numeric', month: 'short', year: 'numeric' });
    if (sameMonth) return `${a.getDate()}–${d(b, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    if (sameYear) return `${d(a, { day: 'numeric', month: 'short' })} – ${d(b, { day: 'numeric', month: 'short', year: 'numeric' })}`;
    return `${d(a, { day: 'numeric', month: 'short', year: 'numeric' })} – ${d(b, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  })();

  const renderOverview = () => (
    <ScrollView {...hideTabBar} refreshControl={refreshCtl} contentContainerStyle={[styles.tabContent, showFab && styles.tabContentFab]}>
      {/* Info Grid */}
      <View style={styles.infoGrid}>
        {[
          { icon: 'trophy-outline', label: 'Format',
            value: tournament.overs ? `${tournament.format} · ${tournament.overs} ov` : tournament.format },
          { icon: 'account-group-outline', label: 'Teams',
            value: `${(tournament.teams || []).length} / ${tournament.maxTeams || '—'}` },
          { icon: 'calendar-range', label: 'Dates', value: dateRange },
          { icon: 'currency-inr', label: 'Prize Pool',
            value: tournament.prizePool ? fmtMoney(tournament.prizePool, entry.currency, String(tournament.prizePool)) : null },
          { icon: 'cricket', label: 'Ball', value: tournament.ballType },
        ].filter((c) => c.value).map(({ icon, label, value }) => (
          <View key={label} style={styles.infoCard}>
            <Icon name={icon} size={20} color={DS.textPrimary} />
            <Text style={styles.infoLabel}>{label}</Text>
            <Text style={styles.infoValue} numberOfLines={2}>{value}</Text>
          </View>
        ))}
      </View>

      {/* About Section */}
      {!!tournament.description && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>About</Text>
          <Text style={styles.descText}>{tournament.description}</Text>
        </View>
      )}

      {/* Details & Schedule Compact Grid */}
      <View style={styles.section}>
        <View style={styles.detailHead}>
          <Icon name="clipboard-text-clock-outline" size={15} color={DS.lime} />
          <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Details & Schedule</Text>
        </View>
        <View style={styles.grid2Col}>
          {!!loc.ground && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>Ground</Text>
              <Text style={styles.gridVal} numberOfLines={1}>{loc.ground}</Text>
            </View>
          )}
          {!!tournament.venue && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>Venue</Text>
              <Text style={styles.gridVal} numberOfLines={1}>{tournament.venue}</Text>
            </View>
          )}
          {!!(tournament.city || loc.state) && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>City</Text>
              <Text style={styles.gridVal} numberOfLines={1}>{joinWith(tournament.city, loc.state, loc.country)}</Text>
            </View>
          )}
          {!!reg.opensAt && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>Reg Opens</Text>
              <Text style={styles.gridVal}>{fmtDay(reg.opensAt)}</Text>
            </View>
          )}
          {!!reg.closesAt && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>Reg Closes</Text>
              <Text style={styles.gridVal}>{fmtDay(reg.closesAt)}</Text>
            </View>
          )}
          {!!tournament.startDate && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>First Ball</Text>
              <Text style={styles.gridVal}>
                {reg.startTime ? `${fmtDay(tournament.startDate)} · ${reg.startTime}` : fmtDay(tournament.startDate)}
              </Text>
            </View>
          )}
          {entry.entryFee != null && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>Entry Fee</Text>
              <Text style={styles.gridVal}>{entry.entryFee === 0 ? 'Free' : `${sign}${entry.entryFee}`}</Text>
            </View>
          )}
          {!!(entry.minPlayers || entry.maxPlayers) && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>Squad Size</Text>
              <Text style={styles.gridVal}>{`${entry.minPlayers || '—'} to ${entry.maxPlayers || '—'} players`}</Text>
            </View>
          )}
          {!!entry.playingXi && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>Playing XI</Text>
              <Text style={styles.gridVal}>{`${entry.playingXi} + ${entry.substitutes || 0} subs`}</Text>
            </View>
          )}
          {!!entry.type && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>Joining</Text>
              <Text style={styles.gridVal}>{REG_TYPE_LABELS[entry.type] || '—'}</Text>
            </View>
          )}
        </View>
      </View>

      {/* Rules & Prizes Consolidated Section */}
      <View style={styles.section}>
        <View style={styles.detailHead}>
          <Icon name="gavel" size={15} color={DS.lime} />
          <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Rules & Prizes</Text>
        </View>

        {/* Points system laid out horizontally */}
        <View style={styles.pointsCompactRow}>
          <View style={styles.pointsCompactItem}>
            <Text style={styles.pointsCompactLabel}>WIN</Text>
            <Text style={styles.pointsCompactVal}>{pts.win != null ? `${pts.win} pts` : '—'}</Text>
          </View>
          <View style={styles.pointsCompactItem}>
            <Text style={styles.pointsCompactLabel}>LOSS</Text>
            <Text style={styles.pointsCompactVal}>{pts.loss != null ? `${pts.loss} pts` : '—'}</Text>
          </View>
          <View style={styles.pointsCompactItem}>
            <Text style={styles.pointsCompactLabel}>TIE</Text>
            <Text style={styles.pointsCompactVal}>{pts.tie != null ? `${pts.tie} pts` : '—'}</Text>
          </View>
          <View style={styles.pointsCompactItem}>
            <Text style={styles.pointsCompactLabel}>N/R</Text>
            <Text style={styles.pointsCompactVal}>{pts.noResult != null ? `${pts.noResult} pts` : '—'}</Text>
          </View>
        </View>

        {/* Tie-breaks */}
        {!!(pts.tieBreak || []).length && (
          <View style={{ marginTop: 8, paddingHorizontal: 4 }}>
            <Text style={styles.gridLabel}>Tie-Breaks</Text>
            <Text style={[styles.gridVal, { fontSize: typeScale.caption.fontSize }]} numberOfLines={1}>
              {(pts.tieBreak || []).map((t) => TIEBREAK_LABELS[t] || t).join(' → ')}
            </Text>
          </View>
        )}

        <View style={styles.divider} />

        {/* Prizes Row (Winner/Runner-up side-by-side) */}
        {(prizes.winner || prizes.runnerUp || prizes.semiFinal) && (
          <>
            <View style={styles.prizesRow}>
              {!!prizes.winner && (
                <View style={styles.prizeCell}>
                  <Icon name="trophy" size={16} color={DS.medalGold} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.prizeLabel}>Winner</Text>
                    <Text style={styles.prizeVal}>{sign}{prizes.winner}</Text>
                  </View>
                </View>
              )}
              {!!prizes.runnerUp && (
                <View style={styles.prizeCell}>
                  <Icon name="trophy-outline" size={16} color={DS.medalSilver} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.prizeLabel}>Runner-Up</Text>
                    <Text style={styles.prizeVal}>{sign}{prizes.runnerUp}</Text>
                  </View>
                </View>
              )}
            </View>
            {!!prizes.semiFinal && (
              <View style={[styles.prizeCell, { marginTop: 8 }]}>
                <Icon name="medal" size={16} color={DS.medalBronze} />
                <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={styles.prizeLabel}>Semi-Finalist</Text>
                  <Text style={styles.prizeVal}>{sign}{prizes.semiFinal}</Text>
                </View>
              </View>
            )}
            <View style={styles.divider} />
          </>
        )}

        {/* Match rules */}
        <View style={styles.grid2Col}>
          {!!rules.maxOversPerBowler && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>Bowler Quota</Text>
              <Text style={styles.gridVal}>{rules.maxOversPerBowler} ov max per bowler</Text>
            </View>
          )}
          {!!(rules.powerplay && rules.powerplayOvers) && (
            <View style={styles.grid2ColCell}>
              <Text style={styles.gridLabel}>Powerplay</Text>
              <Text style={styles.gridVal}>{rules.powerplayOvers} overs</Text>
            </View>
          )}
        </View>

        {enabledRules.length > 0 && (
          <View style={[styles.chipWrap, { marginTop: 6 }]}>
            {enabledRules.map((k) => (
              <View key={k} style={styles.ruleChip}>
                <Icon name="check" size={10} color={DS.lime} />
                <Text style={styles.ruleChipText}>{RULE_LABELS[k]}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Organizer Info */}
      {!!tournament.organizer && (
        <View style={styles.section}>
          <View style={styles.detailHead}>
            <Icon name="account-tie" size={15} color={DS.lime} />
            <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Organizer</Text>
          </View>
          <Text style={styles.organizerText}>{tournament.organizer}</Text>
          <View style={styles.chipWrap}>
            {[
              contact.phone && { icon: 'phone', label: 'Call', url: `tel:${contact.phone}` },
              contact.whatsapp && { icon: 'whatsapp', label: 'WhatsApp', url: `https://wa.me/${contact.whatsapp}` },
              contact.email && !/@otp\.local$/.test(contact.email) && { icon: 'email-outline', label: 'Email', url: `mailto:${contact.email}` },
              contact.website && { icon: 'web', label: 'Website', url: /^https?:/.test(contact.website) ? contact.website : `https://${contact.website}` },
            ].filter(Boolean).map((c) => (
              <TouchableOpacity accessibilityRole="button" key={c.label} style={styles.contactChip} activeOpacity={0.85}
                onPress={() => Linking.openURL(c.url).catch(() => showToast('Nothing on this device can open that', 'error'))}>
                <Icon name={c.icon} size={13} color={DS.lime} />
                <Text style={styles.contactChipText}>{c.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      {/* There was a "Resources" section here: a Gallery card that always said
          nothing had been uploaded, and a Rulebook card that opened a dummy PDF
          from w3.org for every tournament. Neither had anything behind it — the
          real rules are listed under Match rules above. */}
      {/* Registered Teams */}
      {((tournament.teams || []).length > 0 || ['upcoming', 'ongoing'].includes(tournament.status)) && (
        <View style={styles.section}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Registered Teams</Text>
              <View style={styles.countBadge}>
                <Text style={styles.countBadgeText}>{(tournament.teams || []).length}</Text>
              </View>
            </View>
            {/* Full is full. The organiser set the maximum; silently letting a
                17th into a 16-team draw breaks the fixtures they'll generate
                from it. */}
            {cap.full ? (
              <View style={styles.fullChip}>
                <Icon name="check-circle" size={12} color={DS.lime} />
                <Text style={styles.fullChipText}>Full · {cap.taken}/{cap.max}</Text>
              </View>
            ) : ['upcoming', 'ongoing'].includes(liveStatus) && (
              isOrganizer ? (
                <TouchableOpacity accessibilityRole="button" style={styles.addBtn} onPress={() => { setPickerMode('add'); setShowParticipantPicker(true); }}>
                  <Text style={styles.addBtnText}>+ Add Team</Text>
                </TouchableOpacity>
              ) : policy.open ? (
                <TouchableOpacity accessibilityRole="button" style={styles.addBtn} onPress={() => { setPickerMode('join'); setShowParticipantPicker(true); }}>
                  <Text style={styles.addBtnText}>Request to Join</Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.policyNote}>{policy.reason}</Text>
              )
            )}
          </View>
          {/* The count badge above says 16 while this listed 5 — the slice had no
              "show the rest" anywhere, so eleven teams simply weren't in the UI.
              Still collapsed by default (a 20-team overview is a wall), but now
              it says how many it's holding back and opens. */}
          {(showAllTeams ? (tournament.teams || []) : (tournament.teams || []).slice(0, TEAMS_COLLAPSED)).map(({ team, group }, idx) => (
            <View key={team.id} style={styles.teamRow}>
              {/* Position in the list. With sixteen near-identical rows, "which
                  one was Mumbai again" is a counting exercise without it. */}
              <Text style={styles.teamSno}>{idx + 1}</Text>
              <HexAvatar size={38} color={DS.limeDark}>
                <Text style={styles.teamAvatarText}>{team.name?.charAt(0).toUpperCase()}</Text>
              </HexAvatar>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={styles.teamName}>{team.name}</Text>
                <Text style={styles.teamCaptain}>Captain: {captainOf(team)}</Text>
              </View>
              {isOrganizer && feeDue && (
                <View style={[styles.pendingPill, paidTeams.has(team.id) && styles.paidPill, { marginRight: 8 }]}>
                  <Text style={[styles.pendingPillText, paidTeams.has(team.id) && styles.paidPillText]}>
                    {paidTeams.has(team.id) ? 'PAID' : 'UNPAID'}
                  </Text>
                </View>
              )}
              <View style={styles.groupBadge}>
                <Text style={styles.groupText}>Grp {group}</Text>
              </View>
              {isOrganizer && ['upcoming', 'ongoing'].includes(tournament.status) && !hasPlayed(team.id) && (
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete" hitSlop={8} onPress={() => handleRemoveTeam(team.id, team.name)} disabled={processing} style={{ marginLeft: 12 }}>
                  <Icon name="trash-can-outline" size={20} color={DS.coral} />
                </TouchableOpacity>
              )}
            </View>
          ))}
          {(tournament.teams || []).length > TEAMS_COLLAPSED && (
            <TouchableOpacity accessibilityRole="button"
              onPress={() => setShowAllTeams((v) => !v)}
              style={styles.showAllRow}
              activeOpacity={0.7}>
              <Text style={styles.viewAllText}>
                {showAllTeams
                  ? 'Show fewer'
                  : `Show all ${(tournament.teams || []).length} teams`}
              </Text>
              <Icon name={showAllTeams ? 'chevron-up' : 'chevron-down'} size={18} color={DS.lime} />
            </TouchableOpacity>
          )}
          {(tournament.teams || []).length > 0 && acceptsTeams && (isOrganizer || policy.open) && (
            <TouchableOpacity accessibilityRole="button" onPress={() => { setPickerMode(isOrganizer ? 'add' : 'join'); setShowParticipantPicker(true); }} style={{ paddingTop: 14, alignItems: 'center' }}>
              <Text style={styles.viewAllText}>{isOrganizer ? 'Add More Teams' : 'Request to Join'}</Text>
            </TouchableOpacity>
          )}
          {cap.full && (
            <Text style={styles.fullNote}>
              Every place is taken. Remove a team to make room, or raise the maximum in Edit.
            </Text>
          )}
        </View>
      )}

      {/* Pending Join Requests — organiser only */}
      {isOrganizer && joinRequests.length > 0 && (
        <View style={styles.section}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
            <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Pending Requests</Text>
            <View style={styles.countBadge}>
              <Text style={styles.countBadgeText}>{joinRequests.length}</Text>
            </View>
          </View>
          {joinRequests.map(({ team, requester, squadSize, record, unread, requestNote: note }) => (
            <View key={team.id} style={styles.requestCard}>
              <View style={styles.teamRow}>
                <HexAvatar size={38} color={DS.limeDark}>
                  <Text style={styles.teamAvatarText}>{team.name?.charAt(0).toUpperCase()}</Text>
                </HexAvatar>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={styles.teamName}>{team.name}</Text>
                  {/* Who you're actually approving. Older requests predate the
                      requester being recorded, so fall back to the captain. */}
                  <Text style={styles.teamCaptain} numberOfLines={1}>
                    {requester?.name
                      ? `Requested by ${requester.name}`
                      : `Captain: ${captainOf(team)}`}
                    {squadSize ? ` · ${plural(squadSize, 'player')}` : ''}
                  </Text>
                  {feeDue && (
                    <Text style={[styles.teamRecord, paidTeams.has(team.id) && { color: DS.lime, fontWeight: '800' }]}>
                      {paidTeams.has(team.id) ? `Entry fee paid · ${sign}${entry.entryFee}` : 'Entry fee not paid yet'}
                    </Text>
                  )}
                  {/* Their record, so you can judge without having to ask. */}
                  {record?.matches > 0 && (
                    <Text style={styles.teamRecord}>
                      {record.wins}W–{record.losses}L in {record.matches} · {Math.round((record.wins / record.matches) * 100)}% win
                    </Text>
                  )}
                </View>
              </View>
              {!!note && <Text style={styles.requestNote} numberOfLines={3}>“{note}”</Text>}
              <View style={styles.requestActions}>
                {/* Ask before you decide — the whole point of the chat. */}
                <TouchableOpacity accessibilityRole="button" onPress={() => openRequestChat(team.id, team.name)}
                                  disabled={processing || !requester}
                                  style={[styles.msgBtn, !requester && { opacity: 0.4 }]}>
                  <Icon name="message-text-outline" size={15} color={DS.textPrimary} />
                  <Text style={styles.msgBtnText}>Message</Text>
                  {unread > 0 && (
                    <View style={styles.unreadDot}>
                      <Text style={styles.unreadDotText}>{unread > 9 ? '9+' : unread}</Text>
                    </View>
                  )}
                </TouchableOpacity>
                <View style={{ flex: 1 }} />
                <TouchableOpacity accessibilityRole="button" onPress={() => handleRejectRequest(team.id)} disabled={processing} style={styles.rejectBtn}>
                  <Text style={styles.rejectBtnText}>Decline</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" onPress={() => handleApproveRequest(team.id)} disabled={processing} style={styles.approveBtn}>
                  <Icon name="check" size={16} color={DS.bg} />
                  <Text style={styles.approveBtnText}>Approve</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      {/* Your pending request — participant side — participant side. Mirrors the organiser's card
          so both halves of the conversation can reach the same room. */}
      {!isOrganizer && yourRequests.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Your Request</Text>
          {yourRequests.map((r) => (
            <View key={r.id} style={styles.requestCard}>
              <View style={styles.teamRow}>
                <HexAvatar size={38} color={DS.limeDark}>
                  <Text style={styles.teamAvatarText}>{r.team?.name?.charAt(0).toUpperCase()}</Text>
                </HexAvatar>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={styles.teamName}>{r.team?.name}</Text>
                  <Text style={styles.teamCaptain}>
                    {r.status === 'pending' ? 'Waiting for the organiser to approve' : 'In the tournament'}
                    {feeDue && paidTeams.has(r.team?.id) ? ' · entry fee paid' : ''}
                  </Text>
                </View>
                <View style={[styles.pendingPill, r.status !== 'pending' && styles.paidPill]}>
                  <Text style={[styles.pendingPillText, r.status !== 'pending' && styles.paidPillText]}>
                    {r.status === 'pending' ? 'PENDING' : 'APPROVED'}
                  </Text>
                </View>
              </View>
              {feeDue && !paidTeams.has(r.team?.id) && (
                <TouchableOpacity onPress={() => payEntryFee(r.team?.id)} disabled={!!payingTeam}
                                  style={[styles.payBtn, payingTeam && { opacity: 0.6 }]} accessibilityRole="button">
                  <Icon name="credit-card-outline" size={16} color={DS.onLime} />
                  <Text style={styles.payBtnText}>
                    {payingTeam === r.team?.id ? 'Opening payment…' : `Pay entry fee ${fmtMoney(Number(entry.entryFee), 'INR')}`}
                  </Text>
                </TouchableOpacity>
              )}
              <View style={styles.requestActions}>
                <TouchableOpacity accessibilityRole="button" onPress={() => openRequestChat(r.team?.id, r.team?.name)}
                                  disabled={processing} style={styles.msgBtn}>
                  <Icon name="message-text-outline" size={15} color={DS.textPrimary} />
                  <Text style={styles.msgBtnText}>Message organiser</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );

  // Tiebreaker column is sport-aware: cricket shows Net Run Rate, goal sports
  // show Goal Difference, everything else a generic Difference.
  const GOAL_SPORTS = ['football', 'hockey', 'handball'];
  const tbKey = tournament?.sport === 'cricket' ? 'NRR'
              : GOAL_SPORTS.includes(tournament?.sport) ? 'GD' : 'DIFF';
  const tbValue = (row) => {
    // computed-standings row has `stats`; legacy row has flat `nrr`.
    const s = row.stats;
    if (tbKey === 'NRR') { const v = s ? s.nrr : row.nrr; return `${v >= 0 ? '+' : ''}${(v || 0).toFixed(3)}`; }
    const v = s ? s.goalDifference : 0;
    return `${v > 0 ? '+' : ''}${v || 0}`;
  };
  const tbPositive = (row) => (row.stats ? (tbKey === 'NRR' ? row.stats.nrr : row.stats.goalDifference) : row.nrr) >= 0;

  // Recent form (last 5, newest first) from completed group/league fixtures.
  const formFor = (teamId) => {
    const played = schedule
      .filter(m => m.status === 'completed' && (m.team1?.id === teamId || m.team2?.id === teamId))
      .sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt))
      .slice(0, 5);
    return played.map(m => {
      // A no-result has no winner, so "did this team win?" answered L and every
      // washed-out match showed in the form guide as a defeat.
      if (m.resultKind === 'noResult') return 'N';
      if (m.resultKind === 'tie' || m.resultKind === 'draw') return 'T';
      return m.winnerTeamId === teamId ? 'W' : 'L';
    });
  };
  const FORM_C = { W: DS.success, L: DS.coral, T: DS.textMuted, N: DS.textMuted };

  const renderPointsTable = () => {
    // Prefer the per-stage tables. Grouping the flat table by row.group carries
    // each team's FIRST-ROUND group letter for the whole tournament, so a
    // 20-team World Cup showed a "Group A" holding India's Super 8 and knockout
    // matches too — 9 played, against teams from three other groups.
    const groups = {};
    if (stages.length) {
      stages.forEach((st) => { groups[st.name] = st.rows; });
    } else {
      pointsTable.forEach(row => {
        const g = row.group || 'Unassigned';
        if (!groups[g]) groups[g] = [];
        groups[g].push(row);
      });
    }

    // Stages arrive in playing order; group letters sort alphabetically.
    const sortedGroups = stages.length ? stages.map((st) => st.name) : Object.keys(groups).sort();
    // How many advance per group: with multiple groups, top 2 each is the norm
    // (Classic T20); a single group table highlights the top 2 as well.
    // How many advance, per stage, counted by the server from who actually
    // appears in a later stage — not the flat 2 this assumed, which is right
    // for a World Cup group and wrong for a four-team group where one goes
    // through, or an IPL-style top four. null means nothing after this stage
    // has been drawn yet, so nothing is highlighted rather than guessed.
    const qualifyFor = (name) => {
      const st = stages.find((x) => x.name === name);
      return stages.length ? (st ? st.advancing : null) : 2;
    };

    return (
      <ScrollView {...hideTabBar} refreshControl={refreshCtl} contentContainerStyle={[styles.tabContent, showFab && styles.tabContentFab]}>
        {pointsTable.length === 0 ? (
          <EmptyState icon="table-large" title="No results recorded yet" subtitle="The table fills in as fixtures are scored." />
        ) : (
          sortedGroups.map(groupName => (
            <View key={groupName} style={{ marginBottom: 24 }}>
              {groupName !== 'Unassigned' && (
                <Text style={{ fontSize: typeScale.body.fontSize, fontWeight: '700', color: DS.textPrimary, marginBottom: 8, marginLeft: 4 }}>
                  {/* A stage names itself ("Group A", "Super 8 Group 1"); a bare
                      group letter needs the word in front of it. */}
                  {stages.length ? groupName : `Group ${groupName}`}
                </Text>
              )}
              {/* Table Header */}
              <View style={[styles.ptRow, styles.ptHeader]}>
                <Text style={[styles.ptCell, styles.ptTeamCell, styles.ptHeaderText]}>#  Team</Text>
                <Text style={[styles.ptNum, styles.ptHeaderText]}>P</Text>
                <Text style={[styles.ptNum, styles.ptHeaderText]}>W</Text>
                <Text style={[styles.ptNum, styles.ptHeaderText]}>L</Text>
                <Text style={[styles.ptNum, styles.ptHeaderText]}>Pts</Text>
                <Text style={[styles.ptNum, styles.ptTb, styles.ptHeaderText]}>{tbKey}</Text>
              </View>
              
              {groups[groupName].map((row, idx) => {
                const qualifyN = qualifyFor(groupName);
                const qualifies = qualifyN != null && idx < qualifyN && (row.played || 0) > 0;
                const form = formFor(row.teamId);
                return (
                <View key={row.teamId} style={[styles.ptRow, idx % 2 === 0 && styles.ptRowAlt, qualifies && styles.ptRowQualified]}>
                  <View style={[styles.ptCell, styles.ptTeamCell]}>
                    <Text style={[styles.ptNum, { color: qualifies ? DS.lime : DS.textMuted, width: 20, fontWeight: qualifies ? '800' : '400' }]}>{idx + 1}</Text>
                    <View style={styles.ptAvatar}>
                      <Text style={styles.ptAvatarText}>{row.team?.name?.charAt(0).toUpperCase()}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.ptTeamName} numberOfLines={1}>{fitTeamName(row.team, 16)}</Text>
                      {form.length > 0 && (
                        <View style={styles.formRow}>
                          {form.map((r, i) => (
                            <View key={i} style={[styles.formDot, { backgroundColor: FORM_C[r] }]}>
                              <Text style={styles.formDotText}>{r}</Text>
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  </View>
                  <Text style={styles.ptNum}>{row.played}</Text>
                  <Text style={styles.ptNum}>{row.won}</Text>
                  <Text style={styles.ptNum}>{row.lost}</Text>
                  <Text style={[styles.ptNum, { fontWeight: '700', color: DS.textPrimary }]}>{row.points}</Text>
                  <Text numberOfLines={1} style={[styles.ptNum, styles.ptTb, { color: tbPositive(row) ? DS.lime : DS.coral }]}>
                    {tbValue(row)}
                  </Text>
                </View>
              );})}
              {groups[groupName].some((r) => (r.played || 0) > 0) && qualifyFor(groupName) != null && (
                <View style={styles.qualLegend}>
                  <View style={[styles.formDot, { backgroundColor: DS.lime, width: 8, height: 8, borderRadius: radiusScale.full }]} />
                  <Text style={styles.qualLegendText}>Top {qualifyFor(groupName)} advance</Text>
                </View>
              )}
            </View>
          ))
        )}
      </ScrollView>
    );
  };

  const renderFixture = (item, index) => {
    // Red is reserved for LIVE; upcoming VS is neutral slate, completed FT is success.
    const STATUS_C = { scheduled: DS.textVariant, live: DS.live, completed: DS.success };
    const completed = item.status === 'completed';
    const isLive = item.status === 'live';
    const bothKnown = !!item.team1?.id && !!item.team2?.id;
    // Only the organiser can start/score/record fixtures.
    const actionable = isOrganizer && bothKnown && !completed && ['upcoming', 'ongoing'].includes(tournament.status);
    const isCricket = (tournament.sport || 'cricket') === 'cricket';
    const s1 = item.resultStats?.[item.team1?.id]?.scored;
    const s2 = item.resultStats?.[item.team2?.id]?.scored;
    // Overs to SHOW, in cricket's notation. resultStats now carries the exact
    // legal-ball count as well as the decimal overs the standings divide by:
    // 51 balls is "8.3" on a card and 8.5 in a run rate, and printing the
    // decimal as if it were the notation is how 8.3 becomes 8.5 on screen.
    // Older rows have no ball count, so the decimal is the fallback.
    const b1 = item.resultStats?.[item.team1?.id]?.ballsFaced;
    const b2 = item.resultStats?.[item.team2?.id]?.ballsFaced;
    const notation = (balls) => `${Math.floor(balls / 6)}.${balls % 6}`;
    const ov1 = b1 != null ? notation(b1) : item.resultStats?.[item.team1?.id]?.oversFaced;
    const ov2 = b2 != null ? notation(b2) : item.resultStats?.[item.team2?.id]?.oversFaced;
    const totalOv = tournament.overs;
    const oversLabel = (ov) => ov != null ? ` (${ov}${totalOv ? `/${totalOv}` : ''})` : (totalOv ? ` (${totalOv} ov)` : '');
    const win1 = completed && item.winnerTeamId && item.winnerTeamId === item.team1?.id;
    const win2 = completed && item.winnerTeamId && item.winnerTeamId === item.team2?.id;
    // A card that opens something should be the thing you press, but a tappable
    // card with no cue is just a secret — hence the explicit row at the bottom.
    const hasScorecard = !!item.matchId;
    const Card = hasScorecard ? TouchableOpacity : View;
    return (
      <Card
        key={item.id}
        style={styles.fixtureCard}
        {...(hasScorecard ? {
          onPress: () => openFixtureScorecard(item),
          activeOpacity: 0.85,
          accessibilityRole: 'button',
          accessibilityLabel: `Scorecard, ${item.team1?.name || 'TBD'} versus ${item.team2?.name || 'TBD'}`,
        } : {})}>
        <View style={styles.fixtureMeta}>
          <Text style={styles.roundText}>Match {index + 1}</Text>
          {!!item.scheduledAt && (
            <Text style={styles.dateText}>
              {fmtDate(item.scheduledAt)}
              {'  '}
              {fmtTime(item.scheduledAt)}
            </Text>
          )}
        </View>
        <View style={styles.fixtureTeams}>
          <View style={styles.fixtureTeamCol}>
            <HexAvatar size={52} color={DS.surfaceHigh}>
              <Text style={[styles.fixtureAvatarText, { color: DS.textPrimary }]}>{initials2(item.team1?.name || item.placeholder1)}</Text>
            </HexAvatar>
            <Text style={[styles.fixtureTeamName, win1 && styles.winnerName]} numberOfLines={2}>
              {item.team1?.name || item.placeholder1 || 'TBD'}
            </Text>
            {completed && s1 != null && <Text style={styles.fixtureScore}>{s1}<Text style={styles.fixtureScoreOvers}>{oversLabel(ov1)}</Text></Text>}
          </View>
          <View style={[styles.vsChip, { backgroundColor: STATUS_C[item.status] || DS.textVariant }]}>
            <Text style={styles.vsText}>{completed ? 'FT' : isLive ? 'LIVE' : 'VS'}</Text>
          </View>
          <View style={styles.fixtureTeamCol}>
            <HexAvatar size={52} color={DS.surfaceHigh}>
              <Text style={[styles.fixtureAvatarText, { color: DS.lime }]}>{initials2(item.team2?.name || item.placeholder2)}</Text>
            </HexAvatar>
            <Text style={[styles.fixtureTeamName, win2 && styles.winnerName]} numberOfLines={2}>
              {item.team2?.name || item.placeholder2 || 'TBD'}
            </Text>
            {completed && s2 != null && <Text style={styles.fixtureScore}>{s2}<Text style={styles.fixtureScoreOvers}>{oversLabel(ov2)}</Text></Text>}
          </View>
        </View>
        {!!item.venue && (
          <View style={styles.venueRow}>
            <Icon name="map-marker-outline" size={12} color={DS.textMuted} />
            <Text style={styles.venueText}>{item.venue}</Text>
          </View>
        )}
        {actionable && (
          <View style={styles.fixtureActions}>
            {isLive ? (
              <TouchableOpacity accessibilityRole="button" style={styles.startBtn} onPress={() => resumeFixtureMatch(item)} disabled={processing} activeOpacity={0.85}>
                <Icon name="play-circle" size={16} color={DS.white} />
                <Text style={styles.startBtnText}>Resume Scoring</Text>
              </TouchableOpacity>
            ) : isCricket ? (
              <>
                <TouchableOpacity accessibilityRole="button" style={styles.startBtn} onPress={() => startFixtureMatch(item)} disabled={processing} activeOpacity={0.85}>
                  <Icon name="cricket" size={16} color={DS.white} />
                  <Text style={styles.startBtnText}>{processing ? 'Starting…' : 'Start Match & Score'}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" onPress={() => openResult(item)} disabled={processing} activeOpacity={0.7}>
                  <Text style={styles.manualLink}>Enter result manually</Text>
                </TouchableOpacity>
              </>
            ) : (
              <TouchableOpacity accessibilityRole="button" style={styles.scoreCta} onPress={() => openResult(item)} disabled={processing} activeOpacity={0.7}>
                <Icon name="whistle-outline" size={13} color={DS.lime} />
                <Text style={styles.scoreCtaText}>Tap to record result</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {hasScorecard && !actionable && (
          <View style={styles.scorecardRow}>
            <Icon name="clipboard-text-outline" size={14} color={DS.lime} />
            <Text style={styles.scorecardRowText}>
              {completed ? 'View scorecard' : 'Watch live scorecard'}
            </Text>
            <Icon name="chevron-right" size={16} color={DS.lime} />
          </View>
        )}
      </Card>
    );
  };

  const renderSchedule = () => {
    if (schedule.length === 0) {
      return (
        <View style={styles.empty}>
          <Icon name="calendar-blank-outline" size={36} color={DS.textMuted} />
          <Text style={styles.emptyText}>No fixtures scheduled</Text>
          {isOrganizer && ['upcoming', 'ongoing'].includes(tournament.status) && (tournament.teams || []).length >= 2 && (
            <TouchableOpacity accessibilityRole="button" style={styles.primaryBtn} onPress={() => setShowAutoScheduleModal(true)} disabled={processing}>
              <Text style={styles.primaryBtnText}>{processing ? 'Scheduling...' : 'Auto-Generate Schedule'}</Text>
            </TouchableOpacity>
          )}
        </View>
      );
    }
    // Group fixtures by round (preserving first-appearance order) so the list
    // reads as a bracket: Group A/B → Quarter/Semi-Final → Final.
    const rounds = [];
    const byRound = {};
    let globalIdx = 0;
    for (const f of schedule) {
      const r = f.round || 'Fixtures';
      if (!byRound[r]) { byRound[r] = []; rounds.push(r); }
      byRound[r].push({ f, idx: globalIdx++ });
    }
    // Same rule as the bracket: the phase decides, the label is the fallback.
    const knockoutRounds = new Set(
      schedule.filter((m) => m.phase?.type === 'knockout').map((m) => m.round));
    const isKnockout = (r) => (knockoutRounds.size
      ? knockoutRounds.has(r)
      : !r.startsWith('Group ') && r !== 'Fixtures');
    const hasBracket = rounds.some(isKnockout);
    const toggle = hasBracket && (
      <View style={styles.segment}>
        {['fixtures', 'bracket'].map((v) => (
          <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(scheduleView === v) }} key={v} style={[styles.segmentBtn, scheduleView === v && styles.segmentBtnActive]}
            onPress={() => setScheduleView(v)} activeOpacity={0.85}>
            <Icon name={v === 'bracket' ? 'tournament' : 'format-list-bulleted'} size={14} color={scheduleView === v ? DS.bg : DS.textMuted} />
            <Text style={[styles.segmentTxt, scheduleView === v && styles.segmentTxtActive]}>{v === 'bracket' ? 'Bracket' : 'Fixtures'}</Text>
          </TouchableOpacity>
        ))}
      </View>
    );
    if (hasBracket && scheduleView === 'bracket') {
      return (
        <View style={{ flex: 1 }}>
          <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>{toggle}</View>
          {renderBracket()}
        </View>
      );
    }
    return (
      <ScrollView {...hideTabBar} refreshControl={refreshCtl} contentContainerStyle={[styles.tabContent, showFab && styles.tabContentFab]}>
        {toggle}
        {rounds.map((r) => {
          const done = byRound[r].every(({ f }) => f.status === 'completed');
          return (
            <View key={r} style={styles.roundSection}>
              <View style={styles.roundHeader}>
                {isKnockout(r) && <Icon name="tournament" size={15} color={DS.lime} />}
                <Text style={styles.roundHeaderText}>{r}</Text>
                <View style={{ flex: 1 }} />
                {done && <Icon name="check-circle" size={14} color={DS.lime} />}
              </View>
              {byRound[r].map(({ f, idx }) => renderFixture(f, idx))}
            </View>
          );
        })}
      </ScrollView>
    );
  };

  // Visual knockout bracket: rounds as columns (QF → SF → Final), later rounds
  // vertically centered so it reads as a tree. Group-stage matches are excluded.
  const renderBracket = () => {
    // A fixture is a knockout one because its PHASE says so, not because its
    // round label happens not to begin with "Group ". That test read
    // "Super 8 Group 1" as a knockout round and drew twelve round-robin
    // fixtures into the bracket alongside the semis and the final.
    // The label test stays as the fallback for tournaments with no phases.
    const ko = schedule.filter((m) =>
      m.phase ? m.phase.type === 'knockout'
        : m.round && !m.round.startsWith('Group ') && m.round !== 'Fixtures');
    if (!ko.length) {
      return (
        <EmptyState icon="tournament" title="No knockout bracket yet" subtitle="Generate a knockout schedule to see the bracket." />
      );
    }
    const byRound = {};
    for (const m of ko) (byRound[m.round] ||= []).push(m);
    const roundNames = Object.keys(byRound).sort((a, b) => {
      const ta = Math.min(...byRound[a].map((m) => new Date(m.scheduledAt || 0).getTime()));
      const tb = Math.min(...byRound[b].map((m) => new Date(m.scheduledAt || 0).getTime()));
      return ta - tb;
    });
    const SLOT = 92;
    const colHeight = Math.max(byRound[roundNames[0]].length, 1) * SLOT;

    const bracketBox = (m) => {
      const s1 = m.resultStats?.[m.team1?.id]?.scored;
      const s2 = m.resultStats?.[m.team2?.id]?.scored;
      const done = m.status === 'completed';
      const win1 = done && m.winnerTeamId && m.winnerTeamId === m.team1?.id;
      const win2 = done && m.winnerTeamId && m.winnerTeamId === m.team2?.id;
      const side = (name, score, win, isTop) => (
        <View style={[styles.brSide, isTop && styles.brSideTop, win && styles.brSideWin]}>
          <Text style={[styles.brName, win && styles.brNameWin]} numberOfLines={1}>{name}</Text>
          {done && score != null && <Text style={[styles.brScore, win && styles.brNameWin]}>{score}</Text>}
        </View>
      );
      return (
        <View key={m.id} style={styles.brBox}>
          {/* A bracket box holds ~12 characters: a long name becomes its short form, not "Royal Challe…". */}
          {side(m.team1 ? fitTeamName(m.team1, 12) : (m.placeholder1 || 'TBD'), s1, win1, true)}
          {side(m.team2 ? fitTeamName(m.team2, 12) : (m.placeholder2 || 'TBD'), s2, win2, false)}
        </View>
      );
    };

    return (
      <ScrollView refreshControl={refreshCtl}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ padding: 16 }}>
          <View style={{ flexDirection: 'row', height: colHeight }}>
            {roundNames.map((r) => (
              <View key={r} style={styles.brCol}>
                <Text style={styles.brRoundHead} numberOfLines={1}>{r}</Text>
                <View style={{ flex: 1, justifyContent: 'space-around' }}>
                  {byRound[r].map((m) => bracketBox(m))}
                </View>
              </View>
            ))}
          </View>
        </ScrollView>
      </ScrollView>
    );
  };

  const renderLeaders = () => {
    if (!leaderboard) {
      return <Skeleton.List rows={6} avatar={38} />;
    }
    // `awards` are the real honours — Player of the Series and the best batter /
    // bowler / fielder, on the same MVP points that decide Man of the Match, so
    // a series award means what a match award means. `mvp` is the older
    // fantasy-points list (runs + boundaries + 20/wicket) that used to fill the
    // hero card and disagreed with the awards the scorer had just handed out.
    const { batsmen, bowlers, awards = [] } = leaderboard;
    const series = awards.find((a) => a.kind === 'series');
    // Boundary tracker. The server sends every side's count (boundaries); an API
    // that predates it only has the top-20 batsmen, so the split falls back to
    // grouping those — and the totals to the stats call, which sees every ball.
    const boundaryData = leaderboard.boundaries || (() => {
      const byTeam = {};
      batsmen.forEach((b) => {
        const t = (byTeam[b.team || 'Team'] ||= { name: b.team || 'Team', fours: 0, sixes: 0 });
        t.fours += b.fours || 0; t.sixes += b.sixes || 0;
      });
      const teams = Object.values(byTeam).filter((t) => t.fours + t.sixes > 0)
        .sort((x, y) => (y.fours + y.sixes) - (x.fours + x.sixes));
      return {
        fours: tourneyTotals?.fours ?? teams.reduce((n, t) => n + t.fours, 0),
        sixes: tourneyTotals?.sixes ?? teams.reduce((n, t) => n + t.sixes, 0),
        teams,
      };
    })();
    const minorAwards = awards.filter((a) => a.kind !== 'series');
    if (!batsmen.length && !bowlers.length) {
      return (
        <EmptyState icon="chart-box-outline" title="No stats yet" subtitle="Play a fixture through “Start Match & Score” to build the leaderboard." />
      );
    }
    return (
      <ScrollView {...hideTabBar} refreshControl={refreshCtl} contentContainerStyle={[styles.tabContent, showFab && styles.tabContentFab]}>
        {series && (
          <View style={styles.mvpCard}>
            <Icon name="trophy-variant" size={22} color={DS.bg} />
            <View style={{ flex: 1 }}>
              <Text style={styles.mvpLabel}>Player of the Series</Text>
              <Text style={styles.mvpName} numberOfLines={1}>{series.playerName}</Text>
              {!!series.teamName && <Text style={styles.mvpSub} numberOfLines={1}>{series.teamName} · {series.detail}</Text>}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={styles.mvpStat}>{series.points}</Text>
              <Text style={styles.mvpLabel}>MVP pts</Text>
            </View>
          </View>
        )}

        {/* Best batter / bowler / fielder of the series, alongside the caps
            below: the caps rank on raw runs and wickets, these on MVP points,
            so a 30-ball 40 that won a game can beat a slow 60 that didn't. */}
        {minorAwards.length > 0 && (
          <View style={styles.awardRow}>
            {minorAwards.map((a) => (
              <View key={a.kind} style={styles.awardCard}>
                <Icon name={SERIES_AWARD_ICON[a.kind] || 'medal'} size={15} color={DS.lime} />
                <Text style={styles.awardLabel} numberOfLines={1}>{a.label}</Text>
                <Text style={styles.awardName} numberOfLines={1}>{a.playerName}</Text>
                <Text style={styles.awardPts}>{a.points} pts</Text>
              </View>
            ))}
          </View>
        )}

        <BoundaryTracker
          boundaries={boundaryData}
          sixesBoard={boards?.sixes}
          foursBoard={boards?.fours}
          onOpenBoard={(key) => navigation.navigate('TeamStatLeaderboard', { tournamentId, boardKey: key, category: 'BATTING' })}
        />

        {/* The full board set, the same index the team page shows — two flat
            top-20 lists were the only leaderboards a tournament had, so a
            tournament's best fielder, highest score or most sixes had nowhere
            to be seen. Scoped to this tournament's fixtures and unfiltered:
            a tournament is already the filter. */}
        <Text style={styles.leaderTitle}>All Leaderboards</Text>
        <View style={styles.boardsWrap}>
          <LeaderboardIndex
            leaderboards={boards}
            emptyHint="Boards fill in once a fixture has been scored."
            contentContainerStyle={{ paddingBottom: 0 }}
            onOpen={(board, category) => navigation.navigate('TeamStatLeaderboard', {
              tournamentId, boardKey: board.key, category,
            })}
          />
        </View>
      </ScrollView>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header. The cover image and the logo are uploaded on the create screen
          and were never drawn anywhere — the banner sits behind the title, the
          logo beside it. Without either, this is the same header as before. */}
      <View style={styles.header}>
        {!!tournament.banner && (
          <>
            <FocusedImage uri={tournament.banner} focus={tournament.media?.bannerFocus} style={styles.coverImg} />
            {/* A gradient, not a flat wash. This was #000000a6 across the whole
                cover — 65% black over every pixel — which kept the title legible
                by blacking out the photograph the organiser chose. The text all
                sits in the lower half, so that is the only part that needs
                protecting: clear at the top, deepening to 78% at the very
                bottom where the name and chips are. */}
            <Svg style={styles.coverScrim} pointerEvents="none">
              <Defs>
                <LinearGradient id="coverFade" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={fixed.black} stopOpacity="0.10" />
                  <Stop offset="0.42" stopColor={fixed.black} stopOpacity="0.24" />
                  <Stop offset="0.75" stopColor={fixed.black} stopOpacity="0.58" />
                  <Stop offset="1" stopColor={fixed.black} stopOpacity="0.78" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill="url(#coverFade)" />
            </Svg>
          </>
        )}

        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Icon name="arrow-left" size={24} color={onCover ? DS.white : DS.textPrimary} />
        </TouchableOpacity>
        {/* The link opens the table, results and fixtures for anyone, app or
            not — what organisers drop into the teams' WhatsApp groups. */}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share tournament" hitSlop={8}
          onPress={() => Share.share({ message: `🏆 ${tournament.name}\n${tournamentLink(tournament.id || tournamentId)}\nvia Local Legends` }).catch(() => {})}
          style={styles.shareBtn}>
          <Icon name="share-variant" size={21} color={onCover ? DS.white : DS.textPrimary} />
        </TouchableOpacity>

        <View style={styles.headerInner}>
          <View style={styles.headerMain}>
            {!!tournament.logoUrl && (
              <Image source={{ uri: tournament.logoUrl }} style={styles.logoImg} resizeMode="cover" />
            )}
            <View style={{ flex: 1 }}>
              <View style={styles.titleRow}>
                <Text style={[styles.headerTitle, onCover && { color: DS.white }]} numberOfLines={2}>
                  {tournament.name}
                </Text>
                {isOrganizer && (
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="Edit" hitSlop={8}
                    style={[styles.editIconBtn]}
                    onPress={() => navigation.navigate('CreateTournament', { tournamentId })}
                    activeOpacity={0.85}>
                    <Icon name="pencil-outline" size={18} color={onCover ? DS.white : DS.lime} />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>

          {/* Chips row */}
          <View style={styles.headerChips}>
            <View style={[styles.statusChip, onCover
              ? { backgroundColor: statusColor.text }
              : { backgroundColor: statusColor.bg }]}>
              <Text style={[styles.statusText, { color: onCover ? DS.white : statusColor.text }]}>
                {liveStatus.toUpperCase()}
              </Text>
            </View>
            {!!tournament.category && (
              <View style={[styles.metaChip, onCover && styles.metaChipOnCover]}>
                <Icon name="sitemap-outline" size={11} color={onCover ? DS.white : DS.textVariant} />
                <Text style={[styles.metaChipText, onCover && { color: DS.white }]}>{tournament.category}</Text>
              </View>
            )}
            {!!(tournament.city || tournament.venue) && (
              <View style={[styles.metaChip, onCover && styles.metaChipOnCover]}>
                <Icon name="map-marker" size={11} color={onCover ? DS.white : DS.textVariant} />
                <Text style={[styles.metaChipText, onCover && { color: DS.white }]} numberOfLines={1}>
                  {tournament.city || tournament.venue}
                </Text>
              </View>
            )}
          </View>
        </View>
      </View>

      {/* Champion banner (once completed) */}
      {tournament.status === 'completed' && tournament.championId && (
        <View style={styles.championBanner}>
          <Icon name="trophy" size={18} color={DS.white} />
          <Text style={styles.championText}>
            Champions: {(tournament.teams || []).find(t => t.team?.id === tournament.championId)?.team?.name || 'TBD'}
          </Text>
        </View>
      )}

      {/* Tabs */}
      <View style={styles.tabs} accessibilityRole="tablist" onLayout={(e) => setBarW(e.nativeEvent.layout.width)}>
        {TABS.map(t => (
          <TouchableOpacity key={t} style={styles.tab} onPress={() => setActiveTab(t)}
            accessibilityRole="tab" accessibilityState={{ selected: activeTab === t }}>
            <Text style={[styles.tabText, activeTab === t && styles.tabTextActive]} numberOfLines={1}>{TAB_LABEL[t] || t}</Text>
          </TouchableOpacity>
        ))}
        {barW > 0 && (
          <Reanimated.View pointerEvents="none"
            style={[styles.tabUnderline, { width: barW / TABS.length }, lineStyle]} />
        )}
      </View>

      <GestureDetector gesture={tabSwipe}>
        <Reanimated.View style={[{ flex: 1 }, tabSwipe.contentStyle]}>
        <Reanimated.View
          key={activeTab}
          entering={filterEntering((forward ? 1 : -1))}
          style={styles.tabBody}>
          {activeTab === 'Overview' && renderOverview()}
          {activeTab === 'Points Table' && renderPointsTable()}
          {activeTab === 'Schedule' && renderSchedule()}
          {activeTab === 'Leaderboard' && renderLeaders()}
        </Reanimated.View>
        </Reanimated.View>
      </GestureDetector>

      {showFab && (
        <View style={[styles.actionBar, { paddingBottom: Math.max(insets.bottom, space.md) }]}>
          {owed ? (
            <Button fullWidth icon="credit-card-outline" loading={payingTeam === owed.team?.id}
              label={`Pay entry fee ${fmtMoney(Number(entry.entryFee), 'INR')}${myRequests.filter((r) => r.status === 'approved').length > 1 ? ` · ${owed.team?.name}` : ''}`}
              onPress={() => payEntryFee(owed.team?.id)} />
          ) : (
            <Button fullWidth icon={isOrganizer ? 'plus' : 'account-plus-outline'}
              label={isOrganizer ? (getSport(tournament?.sport)?.individual ? 'Add players' : 'Add teams') : 'Request to join'}
              onPress={() => { setPickerMode(isOrganizer ? 'add' : 'join'); setShowParticipantPicker(true); }} />
          )}
        </View>
      )}

      {showParticipantPicker && (
        <Modal transparent animationType="slide"><KeyboardSafe>
          <View style={styles.modalBg}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {pickerMode === 'join' ? 'Request to Join' : (getSport(tournament?.sport)?.individual ? 'Select Players' : 'Select Teams')} {pickerMode === 'add' && tournament?.maxTeams ? `(${(tournament?.teams || []).length + selectedParticipantIds.size}/${tournament.maxTeams})` : ''}
                </Text>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => setShowParticipantPicker(false)}>
                  <Icon name="close" size={24} color={DS.textPrimary} />
                </TouchableOpacity>
              </View>
              {pickerMode === 'join' && (
                <Text style={[styles.emptyText, { textAlign: 'left', marginBottom: 8 }]}>
                  {getSport(tournament?.sport)?.individual 
                    ? "Pick one of your player profiles to request entry. The organiser approves it before you're in."
                    : "Pick one of your teams to request entry. The organiser approves it before you're in."}
                </Text>
              )}
              {(() => {
                // Organiser adds any same-sport team directly (approved on the
                // spot); a participant requests with a team they own or play for,
                // and the organiser approves each request individually.
                const pickable = pickerMode === 'join' ? myEntryParticipants : myParticipants;
                if (pickable.length === 0) {
                  const s = getSport(tournament?.sport);
                  if (s?.individual) {
                    return <Text style={styles.emptyText}>{pickerMode === 'join' ? `No player profile found for ${s.name || 'this sport'}.` : 'No players available.'}</Text>;
                  }
                  return <Text style={styles.emptyText}>{pickerMode === 'join' ? "You're not in any teams for this sport yet." : 'No teams available.'}</Text>;
                }
                // Teams the caller has already asked about. The tournament
                // payload only carries APPROVED teams, so a pending request was
                // invisible here: you could tap Request again and get an error
                // toast instead of seeing the row disabled.
                const pendingIds = new Set(myRequests.filter(r => r.status === 'pending').map(r => r.team?.id || r.player?.id));
                return (
                <>
                  <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
                    {pickable.map(t => {
                      const isRegistered = (tournament?.teams || []).some(rt => (rt.team?.id === t.id) || (rt.player?.id === t.id));
                      const isPending = pickerMode === 'join' && pendingIds.has(t.id);
                      const blocked = isRegistered || isPending;
                      const isSelected = selectedParticipantIds.has(t.id);
                      return (
                        <TouchableOpacity accessibilityRole="button" key={t.id} style={[styles.teamSelectRow, blocked && { opacity: 0.5 }]}
                                          onPress={() => !blocked && toggleParticipantSelection(t.id)}
                                          disabled={processing || blocked}>
                          <View style={styles.teamAvatar}><Text style={styles.teamAvatarText}>{t.name?.charAt(0).toUpperCase()}</Text></View>
                          <Text style={styles.teamSelectName}>
                            {t.name} {isRegistered ? '(Registered)' : isPending ? '(Requested)' : ''}
                          </Text>
                          <View style={{ flex: 1 }} />
                          {isSelected && <Icon name="check-circle" size={20} color={DS.lime} />}
                          {!isSelected && !blocked && <Icon name="circle-outline" size={20} color={DS.textMuted} />}
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                  {/* A line of context, so the organiser doesn't have to open a
                      chat just to find out who you are. */}
                  {pickerMode === 'join' && (
                    <TextInput
                      style={styles.noteInput}
                      placeholder="Add a note for the organiser (optional)"
                      placeholderTextColor={DS.textMuted}
                      value={requestNote}
                      onChangeText={setRequestNote}
                      maxLength={280}
                      multiline
                    />
                  )}
                  <TouchableOpacity accessibilityRole="button"
                    style={[styles.primaryBtn, { marginTop: 16 }, selectedParticipantIds.size === 0 && { opacity: 0.5 }]}
                    onPress={handleRegisterSelectedParticipants}
                    disabled={processing || selectedParticipantIds.size === 0}>
                    <Text style={styles.primaryBtnText}>
                      {processing
                        ? (pickerMode === 'join' ? 'Sending…' : 'Registering...')
                        : pickerMode === 'join'
                          ? `Request to Join (${selectedParticipantIds.size})`
                          : `Register ${selectedParticipantIds.size} ${getSport(tournament?.sport)?.individual ? 'Player' : 'Team'}${selectedParticipantIds.size !== 1 ? 's' : ''}`}
                    </Text>
                  </TouchableOpacity>
                </>
                );
              })()}
            </View>
          </View>
        </KeyboardSafe></Modal>
      )}

      {/* Auto-Schedule Modal */}
      <Modal visible={showAutoScheduleModal} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Auto-Generate Schedule</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => setShowAutoScheduleModal(false)}>
                <Icon name="close" size={24} color={DS.textPrimary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.infoLabel}>Format</Text>
            <View style={{ gap: 10, marginTop: 8, marginBottom: 16 }}>
              {[
                { id: 'sudden_death', name: 'Sudden-Death Semi', rules: 'League matches followed by Semi-Finals.\nOnly the 1st Place team from each group advances.' },
                { id: 'classic_t20', name: 'Classic T20', rules: 'League matches followed by Quarter-Finals.\nThe 1st and 2nd Place teams from each group advance.' },
                { id: 'ipl_style', name: 'IPL-Style Marathon', rules: 'Big League followed by Page Playoffs.\nTop 2 advance to Q1, Eliminator, and Q2.' },
                { id: 'knockout', name: 'Pure Knockout', rules: 'Standard bracket. Losers are eliminated immediately.\nByes are automatically calculated.' }
              ].map(fmt => (
                <View key={fmt.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(scheduleFormat === fmt.id) }} style={[styles.formatBtn, scheduleFormat === fmt.id && styles.formatBtnActive]} onPress={() => setScheduleFormat(fmt.id)}>
                    <Text numberOfLines={1} style={[styles.formatBtnText, scheduleFormat === fmt.id && styles.formatBtnTextActive]}>
                      {fmt.name}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel="More info" hitSlop={8} onPress={() => Alert.alert(fmt.name, fmt.rules)} style={styles.infoBtn}>
                    <Icon name="information-outline" size={24} color={DS.textMuted} />
                  </TouchableOpacity>
                </View>
              ))}
            </View>

            {scheduleFormat !== 'knockout' && (
              <>
                <Text style={styles.infoLabel}>Group Assignment</Text>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 8, marginBottom: 16 }}>
                  <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(autoSplit) }} style={[styles.formatBtn, autoSplit && styles.formatBtnActive]} onPress={() => setAutoSplit(true)}>
                    <Text style={[styles.formatBtnText, autoSplit && styles.formatBtnTextActive]}>Auto Split</Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(!autoSplit) }} style={[styles.formatBtn, !autoSplit && styles.formatBtnActive]} onPress={() => setAutoSplit(false)}>
                    <Text style={[styles.formatBtnText, !autoSplit && styles.formatBtnTextActive]}>Manual Assign</Text>
                  </TouchableOpacity>
                </View>

                {!autoSplit && (
                  <View style={{ maxHeight: 200, marginBottom: 16, backgroundColor: DS.surfaceLow, borderRadius: radiusScale.sm, padding: 8 }}>
                    <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" nestedScrollEnabled>
                      {(tournament?.teams || []).map(t => (
                        <View key={t.team.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, backgroundColor: DS.surfaceMedium, padding: 8, borderRadius: radiusScale.sm }}>
                          <Text style={{ color: DS.textPrimary, fontWeight: '600', flex: 1 }} numberOfLines={1}>{t.team.name}</Text>
                          <View style={{ flexDirection: 'row', gap: 4 }}>
                            {['A', 'B', 'C', 'D'].map(grp => (
                              <TouchableOpacity accessibilityRole="button" key={grp} 
                                style={{ paddingHorizontal: 10, paddingVertical: 6, backgroundColor: manualGroups[t.team.id] === grp ? DS.lime : DS.surfaceHighest, borderRadius: radiusScale.xs }}
                                onPress={() => setManualGroups(prev => ({ ...prev, [t.team.id]: grp }))}>
                                <Text style={{ color: manualGroups[t.team.id] === grp ? DS.bg : DS.textPrimary, fontSize: typeScale.caption.fontSize, fontWeight: '700' }}>{grp}</Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        </View>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </>
            )}

            <TouchableOpacity accessibilityRole="button" 
              style={styles.primaryBtn} 
              onPress={() => { setShowAutoScheduleModal(false); handleAutoSchedule(); }} 
              disabled={processing}>
              <Text style={styles.primaryBtnText}>
                {processing ? 'Generating...' : 'Generate Schedule'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Record Result Modal */}
      <Modal visible={!!resultFixture} transparent animationType="slide" onRequestClose={() => setResultFixture(null)}><KeyboardSafe>
        <View style={styles.modalBg}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Record Result</Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close" hitSlop={8} onPress={() => setResultFixture(null)}>
                <Icon name="close" size={24} color={DS.textPrimary} />
              </TouchableOpacity>
            </View>
            {!!resultFixture?.round && <Text style={styles.infoLabel}>{resultFixture.round}</Text>}

            <View style={styles.resultRow}>
              <Text style={styles.resultTeam} numberOfLines={1}>{resultFixture?.team1?.name}</Text>
              <TextInput
                style={styles.resultScoreInput} value={scoreA} onChangeText={setScoreA}
                keyboardType="number-pad" placeholder="0" placeholderTextColor={DS.textMuted} maxLength={4} />
              <TextInput
                style={styles.resultOversInput} value={oversA} onChangeText={setOversA}
                keyboardType="decimal-pad" placeholder="ov" placeholderTextColor={DS.textMuted} maxLength={4} />
            </View>
            <View style={styles.resultRow}>
              <Text style={styles.resultTeam} numberOfLines={1}>{resultFixture?.team2?.name}</Text>
              <TextInput
                style={styles.resultScoreInput} value={scoreB} onChangeText={setScoreB}
                keyboardType="number-pad" placeholder="0" placeholderTextColor={DS.textMuted} maxLength={4} />
              <TextInput
                style={styles.resultOversInput} value={oversB} onChangeText={setOversB}
                keyboardType="decimal-pad" placeholder="ov" placeholderTextColor={DS.textMuted} maxLength={4} />
            </View>
            <Text style={styles.resultHint}>Score and overs (overs optional — used for Net Run Rate). Higher score wins; equal = tie.</Text>

            {/* Abandoned matches had nowhere to go. The API has accepted a
                noResult since it was written and the table scores it — a point
                each, and no Net Run Rate, because a match that didn't finish
                shouldn't move a run rate. Without this the only way to file a
                washout was to type equal scores, which records a TIE: the same
                points in cricket, but it drags NRR with runs nobody made and
                shows as T in the form guide instead of N. */}
            <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: !!abandoned }}
              style={[styles.abandonRow, abandoned && styles.abandonRowOn]}
              onPress={() => setAbandoned((v) => !v)}
              activeOpacity={0.85}>
              <Icon name={abandoned ? 'checkbox-marked' : 'checkbox-blank-outline'}
                    size={18} color={abandoned ? DS.lime : DS.textMuted} />
              <View style={{ flex: 1 }}>
                <Text style={styles.abandonLabel}>No result — abandoned</Text>
                <Text style={styles.abandonHint}>Rain, bad light, or never started. A point each, no NRR.</Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity accessibilityRole="button" style={styles.primaryBtn} onPress={submitResult} disabled={processing}>
              <Text style={styles.primaryBtnText}>
                {processing ? 'Saving...' : abandoned ? 'Save as No Result' : 'Save Result'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardSafe></Modal>

    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.bg },
  errorText: { fontSize: typeScale.headline.fontSize, fontWeight: '700', color: DS.coral, marginTop: 12 },
  header: { backgroundColor: DS.bg, overflow: 'hidden' },
  headerInner: { paddingTop: Platform.OS === 'ios' ? 88 : 64, paddingBottom: 14, paddingHorizontal: 16 },
  headerMain: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  editIconBtn: { paddingLeft: 2 },
  coverImg: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  coverScrim: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  logoImg: { width: 46, height: 46, borderRadius: radiusScale.lg, backgroundColor: DS.surfaceHigh, borderWidth: 1.5, borderColor: DS.lime },
  headerChips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 12 },
  metaChipOnCover: { backgroundColor: fixed.whiteA(0.18) }, // ui-guard: allow (frosted chip on the cover photo, any theme)
  editBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 11, paddingVertical: 7, borderRadius: radiusScale.full, borderWidth: 1.5, borderColor: DS.textPrimary },
  editBtnText: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textPrimary },
  teamSno: { width: 20, fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textMuted, fontVariant: ['tabular-nums'] },
  fullChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radiusScale.full, backgroundColor: DS.lime + '1f' },
  fullChipText: { fontSize: typeScale.micro.fontSize, fontWeight: '800', color: DS.lime },
  fullNote: { fontSize: typeScale.caption.fontSize, fontWeight: '600', color: DS.textMuted, textAlign: 'center', paddingTop: 12 },
  abandonRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radiusScale.md, borderWidth: 1, borderColor: DS.border, marginTop: 4, marginBottom: 12 },
  abandonRowOn: { borderColor: DS.lime, backgroundColor: DS.lime + '14' },
  abandonLabel: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.textPrimary },
  abandonHint: { fontSize: typeScale.micro.fontSize, fontWeight: '600', color: DS.textMuted, marginTop: 2 },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHigh },
  metaChipText: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textVariant, letterSpacing: 0.3 },
  policyNote: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: DS.textMuted, maxWidth: 150, textAlign: 'right' },
  detailHead: { flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 10 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 10 },
  ruleChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHigh, borderWidth: 1, borderColor: DS.border },
  ruleChipText: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: DS.textVariant },
  contactChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 12, paddingVertical: 8, borderRadius: radiusScale.full, borderWidth: 1.5, borderColor: DS.lime },
  contactChipText: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.lime },
  backBtn: { position: 'absolute', top: Platform.OS === 'ios' ? 44 : 20, left: 16, zIndex: 10, width: 36, height: 36, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center' },
  shareBtn: { position: 'absolute', top: Platform.OS === 'ios' ? 44 : 20, right: 16, zIndex: 10, width: 36, height: 36, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center' },
  
  // Grid and Compact styles
  grid2Col: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6, marginTop: 4 },
  grid2ColCell: { width: '50%', paddingHorizontal: 6, paddingVertical: 6 },
  gridLabel: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.textMuted, textTransform: 'uppercase', letterSpacing: 0.3 },
  gridVal: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textPrimary, marginTop: 2 },
  pointsCompactRow: { flexDirection: 'row', justifyContent: 'space-between', backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, paddingVertical: 10, paddingHorizontal: 12, marginTop: 4 },
  pointsCompactItem: { alignItems: 'center', flex: 1 },
  pointsCompactLabel: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 0.5 },
  pointsCompactVal: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.textPrimary, marginTop: 2 },
  divider: { height: 1, backgroundColor: DS.border, marginVertical: 12, opacity: 0.5 },
  prizesRow: { flexDirection: 'row', gap: 12 },
  prizeCell: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: DS.surfaceHigh, padding: 10, borderRadius: radiusScale.md },
  prizeLabel: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, textTransform: 'uppercase', letterSpacing: 0.3 },
  prizeVal: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.textPrimary, marginTop: 1 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 },
  eyebrowText: { fontSize: typeScale.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 1.2 },
  headerTitle: { fontSize: typeScale.title1.fontSize, fontWeight: '900', color: DS.textPrimary, letterSpacing: -0.3 },
  statusChip: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: radiusScale.full },
  championBanner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: DS.success, marginHorizontal: 16, marginBottom: 8, paddingVertical: 10, borderRadius: radiusScale.md },
  championText: { fontSize: type.callout.fontSize, fontWeight: '800', color: DS.white, letterSpacing: 0.3 },
  leaderTitle: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.textPrimary, marginBottom: 8, marginLeft: 4 },
  // The index draws its own full-width bands, so it gets its own card
  // rather than sitting loose inside the tab's horizontal padding.
  boardsWrap: { marginHorizontal: -16, borderRadius: 0, overflow: 'hidden' },
  leaderTeam: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, marginTop: 1 },
  leaderSub: { fontSize: type.micro.fontSize, color: DS.textMuted, marginTop: 2 },
  leaderMain: { fontSize: typeScale.headline.fontSize, fontWeight: '800', color: DS.textPrimary, minWidth: 42, textAlign: 'right', fontVariant: ['tabular-nums'] },
  mvpCard: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: DS.lime, borderRadius: radiusScale.lg, padding: 14, marginBottom: 12 },
  mvpLabel: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.onLime, opacity: 0.75, letterSpacing: 0.5, textTransform: 'uppercase' },
  mvpName: { fontSize: typeScale.headline.fontSize, fontWeight: '800', color: DS.onLime },
  mvpSub: { fontSize: typeScale.micro.fontSize, fontWeight: '600', color: DS.onLime, opacity: 0.8, marginTop: 1 },
  mvpStat: { fontSize: typeScale.headline.fontSize, fontWeight: '900', color: DS.onLime, fontVariant: ['tabular-nums'] },
  /* The other three series honours, three across under the hero card. */
  awardRow: { flexDirection: 'row', gap: 8, marginBottom: 20 },
  awardCard: { flex: 1, gap: 3, backgroundColor: DS.surface, borderRadius: radiusScale.md, borderWidth: 1, borderColor: DS.border, paddingHorizontal: 10, paddingVertical: 10 },
  awardLabel: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 0.4, textTransform: 'uppercase' },
  awardName: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.textPrimary },
  awardPts: { fontSize: type.micro.fontSize, fontWeight: '700', color: DS.textMuted, fontVariant: ['tabular-nums'] },
  statusText: { fontSize: type.micro.fontSize, fontWeight: '800', letterSpacing: 0.3 },
  tabs: { flexDirection: 'row', backgroundColor: DS.bg, borderBottomWidth: 1, borderBottomColor: DS.faint },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  // One line that slides, not a border per tab that blinks on and off.
  tabUnderline: { position: 'absolute', left: 0, bottom: 0, height: 2, borderRadius: radiusScale.xs, backgroundColor: DS.lime },
  // The bodies are ScrollViews; without flex:1 here they get no height inside
  // the animated wrapper and the tab renders blank.
  tabBody: { flex: 1 },
  tabText: { fontSize: typeScale.footnote.fontSize, fontWeight: '600', color: DS.textMuted },
  tabTextActive: { color: DS.lime, fontWeight: '700' },
  // 96 of paddingBottom used to clear the dock. There is no dock on this route
  // now (GlassDock's FULLSCREEN list), so that would be a blank band under the
  // last row — the same "still bottom empty space" as the drawer footers. What
  // is left to clear is the FAB, and only when the FAB is drawn.
  tabContent: { padding: 16, gap: 12, paddingBottom: 24 },
  tabContentFab: { paddingBottom: space.xl },

  // Overview
  infoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  infoCard: { width: '47%', backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, padding: 16, alignItems: 'center' },
  infoLabel: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, marginTop: 4 },
  infoValue: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textPrimary, marginTop: 2, textAlign: 'center' },
  section: { backgroundColor: DS.surface, borderRadius: radiusScale.lg, padding: 16 },
  sectionTitle: { fontSize: typeScale.body.fontSize, fontWeight: '700', color: DS.textPrimary, marginBottom: 10 },
  descText: { fontSize: typeScale.callout.fontSize, color: DS.textVariant, lineHeight: 20 },
  organizerText: { fontSize: typeScale.callout.fontSize, fontWeight: '600', color: DS.textPrimary },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: DS.faint },
  teamAvatar: { width: 38, height: 38, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center' },
  teamAvatarText: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.white },
  teamName: { fontSize: typeScale.subhead.fontSize, fontWeight: '700', color: DS.textPrimary },
  teamCaptain: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, marginTop: 2 },
  groupBadge: { backgroundColor: DS.surfaceHigh, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radiusScale.sm },
  groupText: { fontSize: typeScale.micro.fontSize, color: DS.textVariant, fontWeight: '700' },
  countBadge: { backgroundColor: DS.surfaceHigh, minWidth: 26, paddingHorizontal: 7, paddingVertical: 2, borderRadius: radiusScale.sm, alignItems: 'center' },
  countBadgeText: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.textVariant },
  showAllRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingTop: 14 },
  viewAllText: { fontSize: typeScale.callout.fontSize, fontWeight: '700', color: DS.textPrimary },
  mediaCard: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, padding: 14, marginTop: 4 },
  mediaThumb: { width: 72, height: 72, borderRadius: radiusScale.md, backgroundColor: DS.lime, alignItems: 'center', justifyContent: 'center' },
  mediaTitle: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.textPrimary },
  mediaSub: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, marginTop: 3, lineHeight: 17 },
  mediaLinkRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 8 },
  mediaLink: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textPrimary },
  actionBar: { paddingHorizontal: space.lg, paddingTop: space.md, backgroundColor: DS.surfaceLow, borderTopWidth: 1, borderTopColor: DS.border },

  // Points Table
  ptRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, paddingHorizontal: 4 },
  ptRowAlt: { backgroundColor: DS.surfaceLow },
  ptHeader: { backgroundColor: DS.surfaceHighest, borderRadius: radiusScale.sm },
  ptHeaderText: { color: DS.textPrimary, fontWeight: '700' },
  ptCell: { flexDirection: 'row', alignItems: 'center' },
  ptTeamCell: { flex: 1, gap: 6 },
  ptAvatar: { width: 26, height: 26, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHighest, alignItems: 'center', justifyContent: 'center' },
  ptAvatarText: { fontSize: typeScale.micro.fontSize, color: DS.lime, fontWeight: '700' },
  ptTeamName: { fontSize: typeScale.caption.fontSize, color: DS.textPrimary },
  ptNum: { width: 36, textAlign: 'center', fontSize: typeScale.caption.fontSize, color: DS.textPrimary, fontVariant: ['tabular-nums'] },
  ptBold: { fontWeight: '700', color: DS.lime },
  // The tie-break column holds "+1.498" — wider than the 36pt count columns, or it wraps.
  ptTb: { width: 50 },
  ptRowQualified: { borderLeftWidth: 3, borderLeftColor: DS.lime },
  formRow: { flexDirection: 'row', gap: 3, marginTop: 3 },
  formDot: { width: 14, height: 14, borderRadius: radiusScale.xs, alignItems: 'center', justifyContent: 'center' },
  formDotText: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.bg },
  qualLegend: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, marginLeft: 4 },
  qualLegendText: { fontSize: type.micro.fontSize, color: DS.textMuted },

  // Schedule
  segment: { flexDirection: 'row', backgroundColor: DS.surfaceLow, borderRadius: radiusScale.md, padding: 3, marginBottom: 16 },
  segmentBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 8, borderRadius: radiusScale.sm },
  segmentBtnActive: { backgroundColor: DS.lime },
  segmentTxt: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textMuted },
  segmentTxtActive: { color: DS.bg },
  brCol: { width: 148, marginRight: 26, justifyContent: 'flex-start' },
  brRoundHead: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.lime, marginBottom: 8, letterSpacing: 0.3 },
  brBox: { backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, overflow: 'hidden', borderWidth: 1, borderColor: DS.line },
  brSide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  brSideTop: { borderBottomWidth: 1, borderBottomColor: DS.line },
  brSideWin: { backgroundColor: DS.tintAccentStrong },
  brName: { flex: 1, fontSize: typeScale.caption.fontSize, fontWeight: '600', color: DS.textPrimary },
  brNameWin: { color: DS.lime, fontWeight: '800' },
  brScore: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textMuted },
  roundSection: { marginBottom: 20, gap: 10 },
  roundHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 },
  roundHeaderText: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.textPrimary, letterSpacing: 0.3 },
  fixtureCard: { backgroundColor: DS.surface, borderRadius: radiusScale.lg, padding: 16, borderWidth: 1, borderColor: DS.faint, shadowColor: fixed.shadow, shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  fixtureMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: DS.faint },
  roundText: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase' },
  dateText: { fontSize: typeScale.micro.fontSize, color: DS.textVariant, fontWeight: '600' },
  fixtureTeams: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 14 },
  fixtureTeamCol: { flex: 1, alignItems: 'center', gap: 8 },
  fixtureAvatar: { width: 52, height: 52, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHigh, alignItems: 'center', justifyContent: 'center' },
  fixtureAvatarText: { fontSize: typeScale.body.fontSize, fontWeight: '900' },
  fixtureTeamName: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textPrimary, textAlign: 'center' },
  fixtureScore: { fontSize: typeScale.subhead.fontSize, fontWeight: '900', color: DS.textPrimary, fontVariant: ['tabular-nums'] },
  fixtureScoreOvers: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: DS.textMuted, fontVariant: ['tabular-nums'] },
  winnerName: { color: DS.success },
  vsChip: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: radiusScale.sm, marginTop: 16, transform: [{ rotate: '-12deg' }] },
  vsText: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.white },
  venueRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  venueText: { fontSize: typeScale.caption.fontSize, color: DS.textMuted },
  scoreCta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 4 },
  scoreCtaText: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: DS.lime },
  fixtureActions: { alignItems: 'center', gap: 10, marginTop: 0 },
  // Sits under the fixture on its own hairline, so a finished match reads as
  // something you can open rather than a result you can only look at.
  scorecardRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    marginTop: 10, paddingTop: 10,
    borderTopWidth: 1, borderTopColor: DS.faint,
  },
  scorecardRowText: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.lime, letterSpacing: 0.3 },
  startBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'stretch', backgroundColor: DS.lime, paddingVertical: 14, borderRadius: radiusScale.md },
  startBtnText: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.onLime },
  manualLink: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.lime, textDecorationLine: 'underline' },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  resultTeam: { flex: 1, fontSize: typeScale.callout.fontSize, fontWeight: '700', color: DS.textPrimary },
  resultScoreInput: { width: 64, backgroundColor: DS.surfaceLow, borderRadius: radiusScale.sm, paddingVertical: 8, textAlign: 'center', fontSize: typeScale.body.fontSize, fontWeight: '800', color: DS.textPrimary },
  resultOversInput: { width: 48, backgroundColor: DS.surfaceLow, borderRadius: radiusScale.sm, paddingVertical: 8, textAlign: 'center', fontSize: typeScale.footnote.fontSize, color: DS.textPrimary },
  resultHint: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, marginTop: 10 },
  addBtn: { backgroundColor: DS.lime, paddingHorizontal: 16, paddingVertical: 9, borderRadius: radiusScale.md },
  addBtnText: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', color: DS.onLime },
  approveBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: DS.lime, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radiusScale.md },
  approveBtnText: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: DS.onLime },

  // Join-request card: the team row plus its own action strip, so Message /
  // Decline / Approve get real hit targets instead of being crammed inline.
  requestCard: { marginBottom: 4 },
  requestActions: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 10, paddingBottom: 4 },
  teamRecord: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, marginTop: 2 },
  // The requester's own words — quoted and indented so it reads as theirs,
  // not as UI copy.
  requestNote: {
    fontSize: typeScale.caption.fontSize, color: DS.textVariant, fontStyle: 'italic',
    marginTop: 8, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: DS.border,
  },
  noteInput: {
    marginTop: 12, minHeight: 44, maxHeight: 88,
    backgroundColor: DS.surfaceLow, borderRadius: radiusScale.md,
    paddingHorizontal: 12, paddingVertical: 10,
    fontSize: typeScale.footnote.fontSize, color: DS.textPrimary,
    borderWidth: 1, borderColor: DS.border, textAlignVertical: 'top',
  },
  unreadDot: {
    minWidth: 16, height: 16, borderRadius: radiusScale.full, paddingHorizontal: 4,
    backgroundColor: DS.live, alignItems: 'center', justifyContent: 'center', marginLeft: 2,
  },
  unreadDotText: { fontSize: type.micro.fontSize, fontWeight: '900', color: DS.white },
  msgBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: radiusScale.md,
    backgroundColor: DS.surfaceHigh, borderWidth: 1, borderColor: DS.border,
  },
  msgBtnText: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.textPrimary },
  // Decline is a quiet text button: it shouldn't carry the same visual weight
  // as Approve on a card whose default outcome is letting the team in.
  rejectBtn: { paddingHorizontal: 10, paddingVertical: 7 },
  rejectBtnText: { fontSize: typeScale.caption.fontSize, fontWeight: '700', color: DS.coral },
  pendingPill: { backgroundColor: DS.surfaceHigh, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radiusScale.sm },
  pendingPillText: { fontSize: type.micro.fontSize, fontWeight: '800', color: DS.textMuted, letterSpacing: 0.8 },
  paidPill: { backgroundColor: DS.lime + '22' },
  paidPillText: { color: DS.lime },
  payBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12,
    backgroundColor: DS.lime, borderRadius: radiusScale.md, paddingVertical: 11,
  },
  payBtnText: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.onLime },
  primaryBtn: { backgroundColor: DS.lime, paddingHorizontal: 20, paddingVertical: 12, borderRadius: radiusScale.lg, marginTop: 20 },
  primaryBtnText: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.bg },
  modalBg: { flex: 1, backgroundColor: DS.overlay, justifyContent: 'flex-end' },
  modalContent: { backgroundColor: DS.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, maxHeight: '80%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 },
  modalTitle: { fontSize: typeScale.headline.fontSize, fontWeight: '800', color: DS.textPrimary },
  teamSelectRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: DS.line },
  teamSelectName: { fontSize: typeScale.body.fontSize, fontWeight: '700', color: DS.textPrimary },
  empty: { alignItems: 'center', paddingTop: 40 },
  emptyText: { fontSize: typeScale.callout.fontSize, fontWeight: '600', color: DS.textMuted, marginTop: 10, textAlign: 'center' },
  formatBtn: { flex: 1, backgroundColor: DS.surfaceHighest, paddingVertical: 12, borderRadius: radiusScale.md, alignItems: 'center' },
  formatBtnActive: { backgroundColor: DS.lime },
  formatBtnText: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textPrimary },
  formatBtnTextActive: { color: DS.bg },
  infoBtn: { padding: 4 }
});
