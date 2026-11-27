import { useTheme, useThemedStyles } from "../theme/ThemeContext";import { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import {
  View, Text, Alert, Share, StatusBar, BackHandler, Animated, PanResponder, ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useScoringOrientation } from '../utils/useScoringOrientation';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { sortSquad } from '../utils/squadOrder';
import legendsApi from '../services/LegendsApi';
import { haptic } from '../utils/haptics';
import { activateKeepAwake, deactivateKeepAwake } from '../utils/keepAwake';
import { showToast } from '../components/Toast';
import InningsBreakScreen from '../components/InningsBreakScreen';
import MatchAwardsModal from "../components/MatchAwardsModal";
import BallIntelligenceSheet from "../components/BallIntelligenceSheet";
import { enqueueShot, loadShotQueue, flushShotQueue, setShotDropHandler } from '../utils/shotQueue';
import { handOf } from '../sports/cricket/wagonWheel';
import { cricketColors } from '../theme/cricketColors';
import { isBowlerWicket } from '../utils/cricketRules';
import { BRAND_NAME, BRAND_TAGLINE } from "../components/BrandLogo";
import { matchLink } from '../utils/shareLinks';
import StreamSheet from '../components/StreamSheet';
import { Scoreboard } from './scoring/Scoreboard';
import { ScoringBody, CreasePanel, ScoringControls } from './scoring/ScoringBody';
import { BatterPicker, BowlerPicker, ExitSheet, SquadAddSheet } from './scoring/PlayerSheets';
import { OverCompleteSheet } from './scoring/OverCompleteSheet';
import { ExtraRunsSheet, OtherRunsSheet, PenaltySheets, ShortRunSheet } from './scoring/RunsSheets';
import { CatchSheets, RetiredSheets, StumpedSheet, WicketTypeSheet } from './scoring/WicketSheets';
import { RunOutSheets } from './scoring/RunOutSheets';
import { DroppedCatchSheets } from './scoring/DroppedCatchSheets';
import { LevelSheet, MoreOptionsSheet, SettingsSheets } from './scoring/MatchSheets';
import { SetupScreen } from './scoring/SetupScreen';
import { RainSheet } from './scoring/RainSheet';
import { makeStyles, makeSetup, landscapeStyles } from './scoring/styles';
import { runsInOver, isKeeperRole, SUN_KEY, CAP } from './scoring/helpers';
import {
  resolveRunOut, resolveEnds, isWicketChip, ballChip,
  DELIVERY, RUNS, END,
} from '../utils/runOutEngine';


export default function ScoringScreen({ route, navigation }) {const { colors: DS, isDark, mode: themeMode, setMode } = useTheme();const styles = useThemedStyles(makeStyles);const setup = useThemedStyles(makeSetup);
  const { match, resume, matchId: resumeId } = route.params || {};
  const [matchData, setMatchData] = useState(match || {});

  // The one screen that may turn sideways (phone on a tripod at the boundary).
  // Unlocked while focused, portrait again on leaving; see useScoringOrientation.
  const { landscape, toggle: toggleOrientation } = useScoringOrientation();
  const insets = useSafeAreaInsets();

  useLayoutEffect(() => {
    // Full-screen console — hide the stack "Scoring" header; the scoreboard's own
    // back button + brand replace it, reclaiming the top of the screen.
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  // ── Sunlight mode ─────────────────────────────────────────────────────────
  // A scoring-console mode, NOT an app theme. It is turned on because the scorer
  // is standing in direct sun holding the phone for three hours; the feed and
  // profile they open afterwards should look the way they always do. So the
  // preference lives here and the palette is applied only while this screen is
  // focused — leaving restores whatever theme the app was on, coming back
  // re-applies it. That is why this is a ref-and-listener dance rather than a
  // plain `setMode('sunlight')`: the mode has to be borrowed, not adopted.
  const [sunOn, setSunOn] = useState(false);
  const sunOnRef = useRef(false);
  const themeModeRef = useRef(themeMode);
  const baseModeRef = useRef(null);   // the theme to hand back on the way out
  themeModeRef.current = themeMode;

  const applySun = useCallback((on) => {
    if (on) {
      // Capture the real theme once. Re-capturing on a second call would record
      // 'sunlight' as the base and strand the user in it.
      if (baseModeRef.current == null && themeModeRef.current !== 'sunlight') {
        baseModeRef.current = themeModeRef.current;
      }
      setMode('sunlight');
    } else {
      if (baseModeRef.current) setMode(baseModeRef.current);
      baseModeRef.current = null;
    }
  }, [setMode]);

  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(SUN_KEY).then((v) => {
      if (!alive || v !== '1') return;
      setSunOn(true);
      sunOnRef.current = true;
      applySun(true);
    }).catch(() => {});
    return () => {
      alive = false;
      // Unmount must always hand the theme back, even if the screen is being
      // torn down by a match ending rather than by a back press.
      if (baseModeRef.current) setMode(baseModeRef.current);
    };
  }, [applySun, setMode]);

  useEffect(() => {
    // Blur restores but deliberately KEEPS baseModeRef, so a return to the
    // console re-applies sunlight without asking again.
    const off = navigation.addListener('blur', () => {
      if (sunOnRef.current && baseModeRef.current) setMode(baseModeRef.current);
    });
    const on = navigation.addListener('focus', () => {
      if (sunOnRef.current) setMode('sunlight');
    });
    return () => { off(); on(); };
  }, [navigation, setMode]);

  const toggleSunlight = useCallback(() => {
    haptic.tick();
    const next = !sunOnRef.current;
    sunOnRef.current = next;
    setSunOn(next);
    AsyncStorage.setItem(SUN_KEY, next ? '1' : '0').catch(() => {});
    applySun(next);
  }, [applySun]);

  const [currentScore, setCurrentScore] = useState({ runs: 0, wickets: 0, overs: 0, balls: 0 });
  const [firstInningsScore, setFirstInningsScore] = useState({ runs: 0, wickets: 0, overs: 0 });
  const [striker, setStriker] = useState(null);
  const [nonStriker, setNonStriker] = useState(null);
  // Current partnership: team runs when this pair came together, + legal balls
  // they've faced since. Runs = currentScore.runs - pnrStartRuns. Reset on each
  // new batter (a wicket ends the stand).
  const [pnrStartRuns, setPnrStartRuns] = useState(0);
  const [pnrBalls, setPnrBalls] = useState(0);
  const [currentBowler, setCurrentBowler] = useState(null);
  const [currentOver, setCurrentOver] = useState([]);
  // The over that just finished, kept on screen (as "LAST OVER") until the next
  // ball is bowled — otherwise the strip blanks the instant an over ends and the
  // scorer can't see, or confirm an undo of, that over's final ball.
  const [lastOverBalls, setLastOverBalls] = useState([]);
  const [isInnings2, setIsInnings2] = useState(false);
  // Super Over: null, or { round, leg, levelScore }. A tied chase can be decided
  // by one over a side (2 wickets), the side that batted second batting first.
  // Its innings are numbered from 101 server-side so its runs count towards
  // nothing but the result. Leg 2 reuses the chase logic (isInnings2 = true).
  const [superOver, setSuperOver] = useState(null);
  // A chase that finished level: ask whether to play a Super Over.
  const [levelPrompt, setLevelPrompt] = useState(null);   // { score }
  // The innings break. Set when the 1st innings ends, cleared when the scorer
  // chooses to carry on — it's what the break screen renders from, and it has to
  // be captured BEFORE finishInnings resets batStats/bowlStats for the 2nd.
  const [inningsBreak, setInningsBreak] = useState(null);
  // The state as it stood the instant before the first innings was ended, so an
  // accidental end can be walked back. See resumeFirstInnings.
  const undoInningsRef = useRef(null);
  const [battingTeamName, setBattingTeamName] = useState('');
  const [bowlingTeamName, setBowlingTeamName] = useState('');
  const [battingXI, setBattingXI] = useState([]);
  const [bowlingXI, setBowlingXI] = useState([]);
  const [battingTeamId, setBattingTeamId] = useState('');
  const [bowlingTeamId, setBowlingTeamId] = useState('');
  const [showPlayerModal, setShowPlayerModal] = useState(false);
  const [setupSelecting, setSetupSelecting] = useState(null); // 'striker' | 'nonstriker' | 'bowler'
  const [showBowlerModal, setShowBowlerModal] = useState(false);
  // At over-end the bowler MUST change (no consecutive overs) → mandatory, non-
  // dismissable picker. A manual mid-over swap stays optional/cancellable.
  const [mustPickBowler, setMustPickBowler] = useState(false);
  const [matchComplete, setMatchComplete] = useState(false);
  const [matchResult, setMatchResult] = useState('');
  // Post-match awards popup (MVP): fetched when the match completes.
  const [showAwards, setShowAwards] = useState(false);
  const [awards, setAwards] = useState(null);
  const [awardsLoading, setAwardsLoading] = useState(false);
  const awardsFetched = useRef(false);
  const [currentInningId, setCurrentInningId] = useState('');
  const [ballCount, setBallCount] = useState(0);
  const [scoringReady, setScoringReady] = useState(false);
  // Bowling spell tracking → per-bowler over limit + no consecutive overs.
  const [bowlerOvers, setBowlerOvers] = useState({});      // bowlerId -> overs bowled
  const [lastOverBowlerId, setLastOverBowlerId] = useState(null);
  // bowlerId -> the over number they last finished. Powers the bowler picker's
  // order: picking for over 3, over 2's bowler is barred by the no-consecutive
  // rule, so over 1's bowler is the one you almost always want — and they were
  // sitting wherever the XI happened to list them.
  const [bowlerLastOver, setBowlerLastOver] = useState({});
  // Real per-player figures for the live cards (not team totals):
  //   batStats:  playerId -> { runs, balls, fours, sixes }
  //   bowlStats: playerId -> { balls, runs, wickets, maidens, overRuns }
  const [batStats, setBatStats] = useState({});
  const [bowlStats, setBowlStats] = useState({});
  const [extraPrompt, setExtraPrompt] = useState(null);    // 'wide'|'noball'|'bye'|'legbye' → +runs sheet
  // Runs the 0/1/2/3/4/6 pad can't express — 5 off the bat (batters run one, the
  // throw goes to the boundary) and 7. Reached by long-pressing any run button,
  // or from More Options. Without it these get fudged into a wrong figure.
  const [runsPrompt, setRunsPrompt] = useState(false);
  const [wicketPrompt, setWicketPrompt] = useState(false); // WICKET → dismissal-type sheet
  const [penaltyPrompt, setPenaltyPrompt] = useState(false); // PEN 5 → reason sheet (Helmet Hit)
  const [penaltyDeliveryPrompt, setPenaltyDeliveryPrompt] = useState(false); // after Helmet Hit → which delivery?
  // ── Run out — four questions, asked in the order a scorer sees them happen.
  // A run out is the only dismissal that can arrive on ANY delivery (legal, wide,
  // no ball, or before the ball is even bowled) and the only one where runs are
  // scored on the ball that took the wicket — so it can't be recorded from a
  // dismissal type alone. The answers gather in one draft and are resolved by
  // src/utils/runOutEngine.js when the last sheet commits.
  const [runOutDeliveryPrompt, setRunOutDeliveryPrompt] = useState(false); // 1 · what was bowled + runs completed
  const [runOutPrompt, setRunOutPrompt] = useState(false);                 // 2 · which batter is out?
  const [runOutEndPrompt, setRunOutEndPrompt] = useState(false);           // 3 · which end did the wicket fall at?
  const [runOutFielderPrompt, setRunOutFielderPrompt] = useState(false);   // 4 · which fielder?
  const [runOutDraft, setRunOutDraft] = useState(null);
  // Direct hit? Asked on the fielder sheet rather than as a fifth question —
  // the flow is already four deep, and the scorer is looking at the fielders
  // when they remember how it happened. Defaults to off: a shy of the stumps
  // relay is the common run out, and a direct hit is the thing worth claiming.
  const [runOutDirectHit, setRunOutDirectHit] = useState(false);

  // ── Dropped catch — three questions, then the runs, which commits the ball.
  // A drop is not a wicket and scores nothing: CricHeroes' algorithm has no
  // notion of a chance missed, and every update they've published has REMOVED a
  // penalty rather than added one. This is a record, so the commentary can say
  // it happened and the spectator knows why the batter is still there.
  const [dropFielderPrompt, setDropFielderPrompt] = useState(false);   // 1 · who put it down?
  const [dropDifficultyPrompt, setDropDifficultyPrompt] = useState(false); // 2 · sitter or screamer?
  const [dropRunsPrompt, setDropRunsPrompt] = useState(false);         // 3 · runs off the ball → commits
  const [dropDraft, setDropDraft] = useState(null);                    // { by, difficulty }
  const [catchPrompt, setCatchPrompt] = useState(false);   // caught → who took the catch?
  // Caught behind credits the fielding side's keeper without hunting the fielder
  // list. The keeper is read off the XI roles; when the XI doesn't name one the
  // scorer picks them once and that choice sticks for the innings.
  const [keeperPrompt, setKeeperPrompt] = useState(false); // caught behind → who's keeping?
  const [stumpDeliveryPrompt, setStumpDeliveryPrompt] = useState(false); // stumped → off what?
  const [keeperId, setKeeperId] = useState(null);          // scorer-picked keeper for the bowling side
  // Why the keeper sheet is open: 'catch' | 'stumped' | 'change'. A ref, not
  // state — it's read inside the sheet's own handlers, and a re-render between
  // opening and tapping would be a race for something this small.
  const keeperFor = useRef('catch');
  // teamId → the keeper that side named at the toss. Not one value: the second
  // innings puts the other team in the field, and their keeper is a different
  // person. Only a starting point — `keeperId` is the scorer's live answer and
  // always wins.
  const tossKeepers = useRef({});
  // Which delivery a pending stumping came off, held across the keeper sheet.
  const stumpExtra = useRef(null);
  // Armed-but-not-recorded catcher — { kind: 'cb'|'keeper'|'fielder', name, id }.
  // Same arm-then-confirm as the batter/bowler pickers: a wicket against the wrong
  // fielder can only be taken back by undoing the whole delivery.
  const [pendingCatcher, setPendingCatcher] = useState(null);
  const [newBatterFor, setNewBatterFor] = useState('striker'); // which crease slot the new batter fills
  // Tapping a name in the batsman/bowler pickers only ARMS the pick — it's committed
  // by the "Continue scoring" button. A single stray tap in a scrolling list used to
  // put the wrong player on the crease (or the wrong bowler on for the over) with no
  // clean way back, so the pick now gets a confirmation step.
  const [pendingBatter, setPendingBatter] = useState(null);
  const [pendingBowler, setPendingBowler] = useState(null);
  // Same arm-then-confirm for the two actions UNDO can't take back: ending the
  // innings/match, and retiring a batter out (a wicket) vs hurt (not out).
  const [pendingEndReason, setPendingEndReason] = useState(null);
  const [pendingRetireKind, setPendingRetireKind] = useState(null);   // 'hurt' | 'out'
  // Between-overs break: a snapshot of the over that just closed (its chips can't
  // be read live — currentOver is cleared the moment the over ends).
  const [overComplete, setOverComplete] = useState(null);
  // A wicket on the LAST ball of an over: the ends change, but only AFTER the new
  // batter walks in — so the not-out batter is on strike next over. We defer that
  // swap until the replacement is picked (see the New Batsman modal).
  const [pendingCreaseSwap, setPendingCreaseSwap] = useState(false);
  const [outBatters, setOutBatters] = useState([]);        // player IDs dismissed this innings (can't re-bat)
  const [squadAddFor, setSquadAddFor] = useState(null);    // 'bat' | 'bowl' → add-from-roster sheet
  const [roster, setRoster] = useState([]);                // the team's full roster for the add sheet
  const [freeHit, setFreeHit] = useState(false);           // next legal ball is a free hit (post no-ball)
  const [retiredPrompt, setRetiredPrompt] = useState(false); // Retired → which batter left
  const [retiredKindPrompt, setRetiredKindPrompt] = useState(false); // hurt (return) vs out (wicket)
  const [retiredSlot, setRetiredSlot] = useState('striker'); // which batter is retiring
  const [retiredBatters, setRetiredBatters] = useState([]);  // ids retired hurt (can return to bat)
  const [mvp, setMvp] = useState(null);                    // Player of the Match (computed on completion)
  const [showSettings, setShowSettings] = useState(false); // top-bar settings sheet (End Innings/Match lives here)
  const [morePrompt, setMorePrompt] = useState(false);     // bottom "More options" sheet (Change bowler, Retire)
  const [shortRunPrompt, setShortRunPrompt] = useState(false); // "Short Run?" confirm dialog
  const [lastBallShort, setLastBallShort] = useState(false);   // last ball already docked → block a second short run
  const [showExitModal, setShowExitModal] = useState(false);
  // Swipe-down-to-dismiss for the Pause/Leave drawer: drag the top of the sheet
  // down past a threshold (or flick) to close; otherwise it springs back.
  const exitDragY = useRef(new Animated.Value(0)).current;
  const closeExitDrawer = () => {
    Animated.timing(exitDragY, { toValue: 600, duration: 180, useNativeDriver: true })
      .start(() => { setShowExitModal(false); exitDragY.setValue(0); });
  };
  const exitPan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_, g) => { if (g.dy > 0) exitDragY.setValue(g.dy); },
    onPanResponderRelease: (_, g) => {
      if (g.dy > 120 || g.vy > 0.8) closeExitDrawer();
      else Animated.spring(exitDragY, { toValue: 0, useNativeDriver: true }).start();
    },
  })).current;
  const [transferPrompt, setTransferPrompt] = useState(false);   // transfer-scorer sheet
  const [transferCandidates, setTransferCandidates] = useState([]);
  const [endPrompt, setEndPrompt] = useState(false);       // reason picker before ending innings/match
  // Rain. `revision` is THIS innings' cut: the overs it was reduced to and
  // whether its target came from a rain rule ("DLS"). The app records the
  // revised target the scorer gets from the official ICC calculator — it does
  // not compute DLS (ICC-licensed software; see backend Inning.revisedBy).
  const [revision, setRevision] = useState({ oversLimit: null, revisedBy: null });
  const [rainOpen, setRainOpen] = useState(false);
  const [streamOpen, setStreamOpen] = useState(false);   // bring-your-own stream link + overlay
  const [rainOvers, setRainOvers] = useState('');
  const [rainTarget, setRainTarget] = useState('');
  const [rainBusy, setRainBusy] = useState(false);
  // Undo: snapshot of everything a ball mutates, pushed before each delivery.
  const [history, setHistory] = useState([]);
  const [undoing, setUndoing] = useState(false);
  const savingRef = useRef(false);   // true while a ball is being persisted (debounces rapid taps)
  // Per-ball sync state, surfaced to the scorer. Every delivery is a blocking
  // server write, so success used to be silent and failure a blocking alert —
  // the scorer had no standing answer to "did that ball actually go through?".
  // 'saving' also explains the dead moment while savingRef is dropping taps.
  const [syncState, setSyncState] = useState({ status: 'idle', error: null }); // idle|saving|synced|failed
  const retryRef = useRef(null);     // args of the ball that failed, so Retry can replay it
  // Idempotency base for the delivery in flight, HELD ACROSS RETRIES: a ball the
  // server stored but whose response was lost must dedupe on retry (the server
  // matches on clientEventId) instead of being counted twice.
  // `done` marks which of this delivery's writes already landed, so a Retry that
  // follows a PARTIAL failure (delivery stored, its penalty rejected) re-sends
  // only the missing one instead of leaning on server-side dedupe.
  const idemRef = useRef({ base: null, n: 0, done: {} });

  // ── Ball Intelligence ──────────────────────────────────────────────────────
  // Chosen at the toss and stored on the match, so it comes back on resume via
  // /live-state rather than living only in this navigation param.
  const [biEnabled, setBiEnabled] = useState(!!matchData?.ballIntelligenceEnabled);
  // "Pause" is deliberately local and NOT persisted: it means "not for the next
  // few balls, I'm busy", which is a state of the scorer, not of the match.
  const [biPaused, setBiPaused] = useState(false);
  // The delivery waiting to be asked about. Held as data rather than shown
  // immediately so it can queue behind the new-batter / new-bowler prompts
  // instead of stacking a second modal on top of them.
  const [pendingShot, setPendingShot] = useState(null);
  // The last delivery that COULD carry a shot, kept after its sheet is dismissed
  // so it can be reopened. The realistic correction is "I tapped the wrong wedge
  // and closed it" — without this the only way to fix a shot was to undo a
  // perfectly good ball and rescore it. Re-recording upserts onto the same
  // delivery, so correcting is the same write as capturing.
  const [lastShot, setLastShot] = useState(null);

  // Flush anything left over from a previous session — a scorer who lost signal
  // and closed the app still has shots sitting in the queue.
  useEffect(() => { loadShotQueue().then(() => flushShotQueue()); }, []);

  // Say something ONCE if shots are being thrown away for a reason the scorer
  // could act on. Once, not per ball: if the session has expired, every
  // remaining delivery will fail the same way, and a toast per ball would bury
  // the scoring screen under a warning they have already read. The wording says
  // what is safe — the score itself is never at risk here — because the point
  // is to stop them capturing into a void, not to make them doubt the match.
  const shotWarnedRef = useRef(false);
  useEffect(() => {
    setShotDropHandler((res) => {
      if (shotWarnedRef.current) return;
      shotWarnedRef.current = true;
      showToast(`Shots aren't being saved — ${res?.error || 'the server refused them'}. Scoring is unaffected.`, 'error', 4000);
    });
    return () => setShotDropHandler(null);
  }, []);

  const milestoneRef = useRef({ bat: {}, bowl: {}, streak: { id: null, n: 0 } });   // announced milestones + hat-trick streak
  // A COPY, for snapshots. `streak` is mutated in place as wickets fall, so
  // storing the ref itself hands a snapshot something that keeps changing under
  // it — which is what the innings-undo path was doing: it saved
  // milestoneRef.current and restored it, i.e. restored the object to itself.
  const copyMilestones = () => ({
    bat: { ...milestoneRef.current.bat },
    bowl: { ...milestoneRef.current.bowl },
    streak: { ...milestoneRef.current.streak },
  });
  const overScrollRef = useRef(null);   // "this over" tracker — auto-scrolled to the latest ball

  // Keep the just-scored ball in view: once an over runs past 6 balls (wides/
  // no-balls) or the strip overflows the header width, scroll to the end so the
  // current delivery is always visible without a manual swipe.
  useEffect(() => {
    overScrollRef.current?.scrollToEnd({ animated: true });
  }, [currentOver, lastOverBalls]);

  // Disarm on close. The pickers are also closed from elsewhere (match end, undo,
  // the hardware back button), so clearing only in the Cancel/Confirm handlers
  // would leave a stale pick armed the next time one opens.
  useEffect(() => { if (!showPlayerModal) setPendingBatter(null); }, [showPlayerModal]);
  useEffect(() => { if (!showBowlerModal) setPendingBowler(null); }, [showBowlerModal]);
  // Hold the screen on for the live session only. A scorer watches far longer
  // than they tap, so the lock timeout kept firing between balls and every
  // delivery cost an unlock. Released on unmount and the moment the match ends,
  // so nothing else in the app pays for it.
  useEffect(() => {
    if (scoringReady && !matchComplete) activateKeepAwake();
    else deactivateKeepAwake();
    return deactivateKeepAwake;
  }, [scoringReady, matchComplete]);

  useEffect(() => { if (!endPrompt) setPendingEndReason(null); }, [endPrompt]);
  useEffect(() => { if (!retiredKindPrompt) setPendingRetireKind(null); }, [retiredKindPrompt]);

  // When the match finishes, compute the MVP awards once and pop the winner
  // sheet for the scorer. Dismissing it redirects to the Home feed.
  useEffect(() => {
    if (!matchComplete || awardsFetched.current || !matchData?.id) return;
    awardsFetched.current = true;
    setShowAwards(true);
    setAwardsLoading(true);
    legendsApi.getMatchAwards(matchData.id)
      .then((res) => { if (res.success) setAwards(res.data.awards); })
      .catch(() => {})
      .finally(() => setAwardsLoading(false));
  }, [matchComplete, matchData?.id]);

  const closeAwards = () => {
    setShowAwards(false);
    // Match's over → Home feed with a CLEAN stack. A fresh Toss & Play match
    // leaves StartMatch → TossLineup → Scoring stacked here; a plain navigate/back
    // would drop the user onto the create/schedule screen. Reset wipes that trail.
    navigation.reset({
      index: 0,
      routes: [{ name: 'Feed' }],
    });
  };

  useEffect(() => {
    if (matchData) {
      setBattingTeamName(matchData.battingTeamName || '');
      setBowlingTeamName(matchData.bowlingTeamName || '');
      // Sorted once, here, rather than at each of the pickers that read them:
      // captain, vice, keepers, batters, all-rounders, bowlers. The batting XI
      // is a SQUAD list in the pickers — who is available to come in — not a
      // batting order, so the same rule applies to both.
      setBattingXI(sortSquad(matchData.battingXI || []));
      setBowlingXI(sortSquad(matchData.bowlingXI || []));
      tossKeepers.current = {
        [matchData.team1Id]: matchData.team1KeeperId || null,
        [matchData.team2Id]: matchData.team2KeeperId || null,
      };
      setBattingTeamId(matchData.battingTeamId || '');
      setBowlingTeamId(matchData.bowlingTeamId || '');
      setCurrentInningId(matchData.firstInningId || '');
      // Do NOT auto-assign — user picks on setup screen
    }
  }, [matchData]);

  // ── Scorer gate: check as soon as the match id is known (fresh match or resume),
  // BEFORE the player-picker/scoring UI is interactable. Anyone can still open a
  // match from My Matches (visibility ≠ scoring rights) — spectators (team members,
  // followers) are sent straight to the live-updating Scorecard instead, same as
  // watching on Cricbuzz/Cricinfo. No interruption, no "ask them to transfer" message.
  useEffect(() => {
    const id = matchData?.id;
    if (!id) return;
    let live = true;
    legendsApi.getScorerInfo(id).then((res) => {
      if (!live || !res.success) return;
      if (!res.isScorer) {
        navigation.replace('Scorecard', { matchId: id });
      }
    });
    return () => { live = false; };
  }, [matchData?.id, navigation]);

  // ── Apply a server live-state projection to the entire scoring surface.
  // Shared by TWO callers that need to rebuild identical state from the DB:
  // resuming a match on a fresh mount, and Undo once the in-memory snapshot
  // stack is exhausted (see undoLastBall — that's what lets Undo keep walking
  // back through an innings scored in an earlier session).
  const applyLiveState = (d, mode = 'resume') => {
      setMatchData({
        id: d.matchId, overs: String(d.totalOvers), sport: 'cricket',
        battingTeamName: d.battingTeam, bowlingTeamName: d.bowlingTeam,
        battingXI: d.battingXI, bowlingXI: d.bowlingXI,
        battingTeamId: d.battingTeamId, bowlingTeamId: d.bowlingTeamId,
        // team1/team2 identity is needed to map the batting score onto the correct
        // summary field (score1 = team1, score2 = team2) on resume too.
        team1Id: d.team1, team2Id: d.team2,
        firstInningId: d.inningId,
        ballIntelligenceEnabled: d.ballIntelligenceEnabled,
      });
      // The flag lives on the match, so reopening the app mid-innings restores
      // the shot prompt instead of silently dropping the rest of the wheel.
      setBiEnabled(!!d.ballIntelligenceEnabled);
      setIsInnings2(!!d.isInnings2);
      setSuperOver(d.superOver ? { ...d.superOver, levelScore: d.levelScore } : null);
      if (d.isInnings2 && d.target) setFirstInningsScore({ runs: d.target - 1, wickets: 0, overs: 0 });
      setRevision({ oversLimit: d.oversLimit || null, revisedBy: d.revisedBy || null });
      setCurrentScore({ runs: d.totalRuns, wickets: d.wickets, overs: d.completedOvers, balls: d.ballInOver });
      // Partnership isn't persisted ball-by-ball; anchor it to the rebuilt total so
      // it reads 0 (0) now and grows from here. Self-corrects on the next wicket.
      setPnrStartRuns(d.totalRuns || 0);
      setPnrBalls(0);
      setBallCount(d.ballInOver || 0);
      setCurrentOver(d.currentOverBalls || []);
      // Live-state doesn't carry the previous over's balls, so the "LAST OVER"
      // view isn't reconstructable across a resume/server-undo — clear it.
      setLastOverBalls([]);
      setCurrentInningId(d.inningId);
      setBowlerOvers(d.bowlerOvers || {});
      setLastOverBowlerId(d.lastOverBowlerId || null);
      // Rehydrate real per-player figures so the striker/bowler cards resume with
      // correct O-M-R-W and runs(balls) — not zeros or team totals.
      setBatStats(d.battingFigures || {});
      setBowlStats(Object.fromEntries(
        Object.entries(d.bowlingFigures || {}).map(([id, f]) => [id, { ...f, overRuns: 0 }])
      ));
      // Seed the milestone tracker with whatever's already been reached — a fresh
      // mount's milestoneRef starts empty while batStats/bowlStats come back at
      // their full accumulated totals, so without this every resume replays the
      // "FIFTY!"/"HUNDRED!"/5-wicket-haul toast for any player already past the
      // mark, dismissed or not.
      milestoneRef.current.bat = Object.fromEntries(
        Object.entries(d.battingFigures || {}).map(([id, f]) => [id, f.runs])
      );
      milestoneRef.current.bowl = Object.fromEntries(
        Object.entries(d.bowlingFigures || {}).map(([id, f]) => [id, f.wickets])
      );
      setOutBatters(d.dismissedBatters || []);   // dismissed players can't re-bat after resume
      // A batter is "known" only if the last ball wasn't a wicket; bowler only
      // if we're mid-over. Pre-fill what we know and, if anything's missing,
      // drop to the setup screen so the scorer re-picks (this is why batters
      // looked empty before — with no balls yet, the crease can't be recovered).
      const knownStriker = d.needsNewBatter ? null : d.striker;
      const knownBowler = d.needsNewBowler ? null : d.bowler;
      setStriker(knownStriker || null);
      setNonStriker(d.nonStriker || null);
      setCurrentBowler(knownBowler || null);
      const fullyKnown = knownStriker && d.nonStriker && knownBowler;
      setScoringReady(!!fullyKnown);
      // Undo winds back to its own toast; only resume announces itself. If undoing
      // emptied the crease (back past the first ball, or past a wicket), the same
      // "confirm the players" path applies — the crease genuinely isn't knowable.
      if (mode === 'resume') {
        showToast(fullyKnown ? 'Resumed scoring' : 'Resumed — confirm the players', 'success', 1600);
      } else if (!fullyKnown) {
        showToast('Undone — confirm the players', 'success', 1600);
      }
      return fullyKnown;
  };

  // ── Resume an in-progress match: rehydrate the full scoring state from the
  // server (Module 7 live-state projection) and skip the toss/setup screen.
  useEffect(() => {
    if (!resume || !resumeId) return;
    (async () => {
      const res = await legendsApi.getLiveState(resumeId);
      const d = res.data;
      if (!res.success || !d?.resumable) { showToast('Could not resume this match', 'error'); return; }
      applyLiveState(d, 'resume');
    })();
  }, [resume, resumeId]);

  // ── Prevent accidental exit
  useEffect(() => {
    const backAction = () => {
      // The Scorecard is pushed on top of this screen; while it's up, this
      // listener is still mounted underneath. Don't hijack its back press —
      // let it fall through so the Scorecard pops back here as expected.
      if (!navigation.isFocused()) return false;
      setShowExitModal(true);
      return true;
    };
    const backHandler = BackHandler.addEventListener('hardwareBackPress', backAction);
    return () => backHandler.remove();
  }, [navigation]);

  // Persist the crease whenever it changes (opening pick, strike rotation, new
  // batter, new bowler) so a back-out + resume restores the exact pair/bowler and
  // never re-prompts "Select player". Only once scoring is live and the inning is known.
  useEffect(() => {
    if (!scoringReady) return;
    const mId = matchData?.id;
    if (!mId || !currentInningId) return;
    legendsApi.saveCrease(mId, {
      inningId: currentInningId,
      strikerId: striker?.id || null,
      nonStrikerId: nonStriker?.id || null,
      currentBowlerId: currentBowler?.id || null,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scoringReady, striker, nonStriker, currentBowler, matchData?.id, currentInningId]);

  // Live milestones: 50/100 for batters, 5-wicket haul for bowlers. Announced once
  // each (tracked in milestoneRef) when the figure is crossed.
  useEffect(() => {
    if (!scoringReady) return;
    const nameOf = (id) => (battingXI.find((p) => p.id === id) || bowlingXI.find((p) => p.id === id) || {}).name || 'Player';
    Object.entries(batStats).forEach(([id, s]) => {
      const prev = milestoneRef.current.bat[id] || 0;
      const hit = s.runs >= 100 && prev < 100 ? 100 : (s.runs >= 50 && prev < 50 ? 50 : null);
      if (hit) { haptic.success(); showToast(`🎉 ${nameOf(id)} ${hit === 100 ? 'HUNDRED' : 'FIFTY'}! ${s.runs}(${s.balls})`, 'success', 2600, { haptic: false }); }
      // Track the HIGHEST runs ever seen, not the latest — an UNDO can drop
      // s.runs back below 50 without un-announcing the milestone; if we stored
      // the raw value here, re-crossing 50 on the same innings would re-fire
      // the toast every time the scorer undoes and re-scores past it.
      milestoneRef.current.bat[id] = Math.max(prev, s.runs);
    });
    Object.entries(bowlStats).forEach(([id, s]) => {
      const prev = milestoneRef.current.bowl[id] || 0;
      if (s.wickets >= 5 && prev < 5) { haptic.success(); showToast(`🔥 ${nameOf(id)} — 5-wicket haul!`, 'success', 2600, { haptic: false }); }
      milestoneRef.current.bowl[id] = Math.max(prev, s.wickets);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batStats, bowlStats]);

  const overStr = `${currentScore.overs}.${currentScore.balls}`;
  // Short team code for the compact header (e.g. "Mumbai Indians" → "MUM").
  // Multi-word/hyphenated names abbreviate to initials (e.g. "Deccan Vipers Inc"
  // → "DVI", "D-Vigo-S" → "DVS"); a single word falls back to its first 3
  // letters (e.g. "Mavericks" → "MAV"). Splits on any run of non-letters, so
  // spaces, hyphens, underscores, etc. all count as word breaks.
  const shortCode = (n) => {
    const words = (n || '').split(/[^A-Za-z]+/).filter(Boolean);
    if (words.length > 1) return words.map((w) => w[0]).join('').slice(0, 3).toUpperCase() || '—';
    return (words[0] || '').slice(0, 3).toUpperCase() || '—';
  };
  // Two names that start alike ("Chennai Super Kings" / "Chennai Strikers XI",
  // "QA Test XI A" / "QA Test XI B") came out identical — "CSK v CSK" tells the
  // scorer nothing. On a clash, end each code on its own last word instead.
  const teamCodes = (a, b) => {
    const ca = shortCode(a), cb = shortCode(b);
    if (ca !== cb) return [ca, cb];
    const tail = (n, c) => {
      const w = (n || '').split(/[^A-Za-z0-9]+/).filter(Boolean);
      return w.length > 1 ? (c.slice(0, 2) + w[w.length - 1][0]).toUpperCase() : c;
    };
    return [tail(a, ca), tail(b, cb)];
  };
  const matchOvers = parseInt(matchData.overs, 10) || 20;
  // A Super Over is one over; rain can cut an innings short of the match's overs.
  const totalOvers = superOver ? 1 : (revision.oversLimit || matchOvers);
  // Results decided against a rain-revised target say so, as ICC results do.
  const dlsTag = isInnings2 && !superOver && revision.revisedBy ? ` (${revision.revisedBy})` : '';
  // How far back Undo can reach. The old cap of 50 snapshots couldn't wind back
  // a whole innings — a T20 is 120+ deliveries — so a scorer who spotted a
  // mistake early had no way to reach it. History is cleared at the innings
  // break, so the stack is already bounded by one innings; size it to that,
  // with headroom for extras (which are balls but don't advance the over).
  const UNDO_DEPTH = totalOvers * 6 + 120;
  const maxOversPerBowler = Math.ceil(totalOvers / 5);   // T20 → 4, ODI → 10
  // "Change Bowler" is only valid mid-over: scoring live, a bowler is set, and the
  // next-over bowler pick isn't already up (the modal auto-opens at over's end).
  const canChangeBowler = scoringReady && !matchComplete && !mustPickBowler && !!currentBowler;
  const target = isInnings2 ? firstInningsScore.runs + 1 : 0;
  // The figures as of the last render. The innings can end inside the same
  // handler that scored its last ball, before those figures re-render, so the
  // break card and its undo snapshot read from here after a tick — they were
  // reading the closure and always missed the final delivery.
  const liveRef = useRef({});
  liveRef.current = {
    batStats, bowlStats, bowlerOvers, lastOverBowlerId, bowlerLastOver,
    outBatters, retiredBatters, history, currentOver, lastOverBalls, ballCount, overComplete,
    pendingCreaseSwap, pnrStartRuns, pnrBalls, striker, nonStriker, currentBowler,
  };
  const inningsLabel = superOver
    ? `Super Over${superOver.round > 1 ? ` ${superOver.round}` : ''}`
    : (isInnings2 ? '2nd Innings' : '1st Innings');
  const need = isInnings2 ? Math.max(0, target - currentScore.runs) : 0;
  const ballsLeft = isInnings2 ? Math.max(1, totalOvers * 6 - (currentScore.overs * 6 + currentScore.balls)) : 1;
  // Live run rates: current (CRR) always; required (RRR) during a chase.
  const ballsBowled = currentScore.overs * 6 + currentScore.balls;
  // Undo reaches back to the first ball of the INNINGS, not just this session.
  // With a snapshot we restore locally; without one (post-resume) we let the
  // server delete the ball and rebuild from its projection. So the button is live
  // whenever the innings has had any delivery at all — a lone wide leaves
  // ballsBowled at 0 but puts a run on the board, hence the runs/wickets checks.
  const inningsHasBalls = ballsBowled > 0 || currentScore.runs > 0 || currentScore.wickets > 0;
  const canUndo = !matchComplete && (history.length > 0 || inningsHasBalls);

  // Is a delivery still being written? handleScore and undoLastBall BOTH ignore
  // taps while one is, and until now they did it invisibly: on a slow ground
  // network the scorer pressed FOUR, nothing happened, and the only clue was a
  // small SAVING pill in a different band of the screen. So they pressed it
  // again, and wondered whether they had just scored eight.
  //
  // This changes no behaviour — those taps were already being dropped. It makes
  // the drop legible, which is the difference between a moment's wait and
  // losing confidence in the app mid-over.
  const saving = syncState.status === 'saving';
  const crr = ballsBowled > 0 ? (currentScore.runs / (ballsBowled / 6)).toFixed(2) : '0.00';
  const rrr = isInnings2 && ballsLeft > 0 ? (need / (ballsLeft / 6)).toFixed(2) : null;
  // Where this innings lands if the current rate holds. 1st innings only: in a
  // chase the target is what matters, and it already sits in the chase pill.
  const projected = !isInnings2 && ballsBowled > 0
    ? Math.round(currentScore.runs + (currentScore.runs / ballsBowled) * (totalOvers * 6 - ballsBowled))
    : null;

  // Strike rate / economy — the two figures a captain asks for mid-over, and the
  // only ones the crease panel was missing.
  // (economy rides along in figFor below, where the bowler's figures are built)
  const srOf = (id) => {
    const s = batStats[id];
    return s?.balls ? ((s.runs / s.balls) * 100).toFixed(0) : null;
  };

  // countsAsBall=false for penalty runs — they're a team award, not a delivery,
  // so the over/ball count must not advance.
  // Throws if the server rejects the ball (e.g. 403 — not the assigned scorer) so
  // callers stop mutating local state instead of silently drifting from the server.
  //
  // EVERY persistBall caller must open an idempotency scope first (a Retry reuses
  // the open one instead of starting a new one). Reusing a finished scope would
  // hand out a clientEventId that's already stored — the server dedupes on it, so
  // the write would be dropped while local state still applied it.
  const beginBallAttempt = () => {
    idemRef.current = { base: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, n: 0, done: {} };
  };

  // ALL OUT IS ONE SHORT OF THE XI — not ten.
  //
  // Ten was hardcoded in six places, and this app lets a squad be anything from
  // 1 to 15 (MAX_XI on the toss screen), which local cricket uses: eight-a-side
  // is an ordinary Sunday. Both directions were wrong.
  //
  //   · Eight a side — all out is 7. The app kept asking for a ninth batter,
  //     from an empty list, and never ended the innings. The scorer's only way
  //     out was Cancel and End Innings by hand.
  //   · Fifteen a side — all out is 14. The app declared "All out" at 10 with
  //     four batters still padded up, ending the innings four wickets early.
  //
  // Computed live, not frozen: "Add from squad" can grow the XI mid-innings.
  // The floor of 1 is for a degenerate squad, so nothing can end an innings
  // before a ball is bowled.
  // A Super Over ends at two wickets.
  const allOutAt = superOver ? Math.min(2, Math.max(1, battingXI.length - 1)) : Math.max(1, battingXI.length - 1);

  const persistBall = async (runs, extras, extraType, isWicket, wicketType, countsAsBall = true, dismissedId = null, catcher = null, directHit = null, dropped = null) => {
    // Never skip the save silently: the local score would keep advancing (and
    // syncMatchSummary would keep updating the headline score) while the
    // ball-by-ball record stops — spectators then see totals move with no
    // deliveries behind them. Throw so handleScore alerts and doesn't apply
    // the ball locally.
    if (!striker || !nonStriker) throw new Error('Pick the new batsman before scoring the next ball');
    if (!currentInningId || !currentBowler) throw new Error('Match state is still loading — try again in a moment');
    // One slot per write this delivery makes, stable across retries.
    const seq = idemRef.current.n++;
    if (idemRef.current.done[seq]) return;   // already stored on an earlier attempt
    const overNumber = currentScore.overs + 1;
    const newBallCount = countsAsBall ? ballCount + 1 : ballCount;
    const res = await legendsApi.updateScore(matchData.id, {
      inningId: currentInningId, overNumber, ballNumber: newBallCount,
      bowlerId: currentBowler.id, batterId: striker.id, nonStrikerId: nonStriker.id,
      runs, extras, extraType: extraType || null,
      isWicket, wicketType: wicketType || null,
      // Usually the striker is out; a run-out can dismiss the non-striker.
      dismissedPlayerId: isWicket ? (dismissedId || striker.id) : null,
      wicketAssists: catcher || null,   // catcher / keeper / run-out fielder name
      // Run outs only, and only when a fielder was named. null = not recorded.
      directHit,
      // A chance put down on this delivery. Scores nothing; it's the record.
      droppedBy: dropped?.by ?? null,
      dropDifficulty: dropped?.difficulty ?? null,
      // Idempotency key — if a retry re-sends a ball that actually landed, the
      // server dedupes instead of double-counting. The base is per-delivery and
      // survives a manual Retry; the counter separates the two writes a single
      // tap can make (the delivery plus a penalty riding along with it).
      clientEventId: `${idemRef.current.base}-${seq}`,
    });
    if (!res.success) throw new Error(res.error || 'Could not save this ball');
    idemRef.current.done[seq] = true;

    // ── Ball Intelligence ────────────────────────────────────────────────────
    // Hooked HERE, after the delivery is confirmed stored, because this one
    // function is the single door every one of the eleven scoring paths goes
    // through — and because a shot must never be offered for a ball that did not
    // actually save.
    //
    // Only strokes are asked about. A wide, a bye or a leg bye is not a shot, and
    // a penalty or a retirement is not a delivery at all — prompting for those
    // would put junk in the dataset and taps in the scorer's way. seq 0 only, so
    // a penalty riding along with a delivery doesn't ask a second time.
    const isStroke = !extraType || extraType === 'noBall';
    if (biEnabled && seq === 0) {
      if (!biPaused && isStroke) {
        const shotCtx = {
          clientEventId: `${idemRef.current.base}-${seq}`,
          runs, isWicket,
          extraType: extraType || null,
          // Snapshotted, NOT read live at render: after a wicket the sheet waits
          // for the new-batter pick, by which time `striker` is somebody else.
          batterName: striker.name,
          hand: handOf(striker),
        };
        setPendingShot(shotCtx);
        setLastShot(shotCtx);
      } else {
        // A wide, a bye, or a ball scored while paused. Clearing here is what
        // makes `lastShot` mean exactly "the delivery that just happened, if it
        // could carry a shot" — never an older one. SHOT then can't quietly edit
        // a ball two deliveries back, and the short-run adjustment below can
        // trust that lastShot is the ball being shortened.
        setLastShot(null);
      }
    }
    // Advance the local ball count only once the delivery is actually stored.
    // Bumping it before the await meant a rejected ball (e.g. the server's 409
    // bowling-rule guards) still moved the count on, so the on-screen over
    // drifted a ball ahead of what was recorded.
    if (countsAsBall) setBallCount(newBallCount);
  };

  const checkWinCondition = (newScore) => {
    if (!isInnings2) return false;
    if (newScore.runs >= target) {
      if (superOver) { endMatch(superOverResult(battingTeamName), newScore); return true; }
      const wRemain = Math.max(0, allOutAt - newScore.wickets);
      endMatch(`${battingTeamName} won by ${wRemain} wicket${wRemain !== 1 ? 's' : ''}${dlsTag}`, newScore);
      return true;
    }
    if (newScore.wickets >= allOutAt || newScore.overs >= totalOvers && newScore.balls === 0) {
      const diff = target - 1 - newScore.runs;
      // Level: offer a Super Over rather than ending it as a tie on the spot.
      if (diff === 0) { scoresLevel(newScore); return true; }
      if (superOver) { endMatch(superOverResult(bowlingTeamName), newScore); return true; }
      endMatch(`${bowlingTeamName} won by ${diff} run${diff !== 1 ? 's' : ''}${dlsTag}`, newScore);
      return true;
    }
    return false;
  };

  // Named winner first, and no "tie" in it: every result parser (team records,
  // career W/L, awards, tournaments) reads "<Team> won …" as that team's win.
  const superOverResult = (winner) =>
    `${winner} won the Super Over (scores level at ${superOver?.levelScore ?? target - 1})`;

  // A chase finished level — on the main match, or on a Super Over. Stop
  // scoring and ask; the main innings' score is saved for the card either way.
  const scoresLevel = async (finalScore) => {
    haptic.success();
    setShowBowlerModal(false); setMustPickBowler(false);
    setShowPlayerModal(false);
    setOverComplete(null);
    if (!superOver) {
      const scoreStr = `${finalScore.runs}/${finalScore.wickets} (${finalScore.overs}.${finalScore.balls})`;
      await legendsApi.updateMatch(matchData.id, { [summaryFieldFor(battingTeamId)]: scoreStr });
    }
    setLevelPrompt({ score: finalScore });
  };

  const endAsTie = () => {
    const score = levelPrompt?.score || currentScore;
    setLevelPrompt(null);
    endMatch(superOver ? 'Match tied · Super Over also level' : 'Match tied', score);
  };

  // Play one: the side batting now (it batted second) bats first in the Super
  // Over — so no swap. Same reset a new innings gets, with a one-over, two-wicket
  // limit coming from `superOver` itself.
  const startSuperOver = async () => {
    if (savingRef.current) return;
    const level = superOver?.levelScore ?? (target - 1);
    const round = (superOver?.round || 0) + 1;
    const inn = await legendsApi.createInning(matchData.id, { battingTeamId, bowlingTeamId, superOver: true });
    if (!inn.success) { showToast(inn.error || "Couldn't start the Super Over", 'error'); return; }
    setLevelPrompt(null);
    setSuperOver({ round, leg: 1, levelScore: level });
    setIsInnings2(false);
    setFirstInningsScore({ runs: 0, wickets: 0, overs: 0 });
    setRevision({ oversLimit: null, revisedBy: null });
    setCurrentInningId(inn.data.id);
    setCurrentScore({ runs: 0, wickets: 0, overs: 0, balls: 0 });
    setCurrentOver([]); setLastOverBalls([]); setBallCount(0); setHistory([]); setOverComplete(null);
    setPendingShot(null); setLastShot(null);
    // Everyone can bat again; nobody has bowled in this innings.
    setBatStats({}); setBowlStats({}); setBowlerOvers({}); setLastOverBowlerId(null); setBowlerLastOver({});
    setOutBatters([]); setRetiredBatters([]); setPendingCreaseSwap(false);
    setPnrStartRuns(0); setPnrBalls(0);
    milestoneRef.current = { bat: {}, bowl: {}, streak: { id: null, n: 0 } };
    setStriker(null); setNonStriker(null); setCurrentBowler(null);
    undoInningsRef.current = null;
    setScoringReady(false);
    showToast(`Super Over · ${battingTeamName} bat first`, 'success');
  };

  // Once per match. Several paths can reach here for the same final ball (the
  // target check, the all-out check, a D/L revision); a second call re-sent
  // "completed" and the server notified everyone twice. The server now ignores
  // a repeat too, but there's no reason to send one.
  const endedRef = useRef(false);
  const endMatch = async (result, finalScore) => {
    if (endedRef.current) return;
    endedRef.current = true;
    haptic.success();   // celebratory buzz on the winning moment
    setMatchComplete(true);
    setMatchResult(result);
    // Match's over — never leave the bowler picker (or any prompt) hanging.
    setShowBowlerModal(false); setMustPickBowler(false);
    setShowPlayerModal(false);
    setOverComplete(null);   // no between-overs break when there is no next over
    const scoreStr = `${finalScore.runs}/${finalScore.wickets} (${finalScore.overs}.${finalScore.balls})`;
    // The match ends during the 2nd innings, so battingTeamId is the chasing side —
    // write its own summary field, not a hardcoded score2.
    await legendsApi.updateMatch(matchData.id, {
      status: 'completed', result,
      // A Super Over's score isn't the match's — the card keeps the level scores.
      ...(superOver ? {} : { [summaryFieldFor(battingTeamId)]: scoreStr }),
    });
    computeMvp();
    // The MVP awards popup (fired by the matchComplete effect) now announces the
    // result — no separate native alert needed.
  };

  // Player of the Match — simple all-round score (runs + 20·wickets) across both
  // innings, from the full scorecard. Run-outs/retirements aren't bowler wickets.
  const computeMvp = async () => {
    const sc = await legendsApi.getScorecard(matchData.id);
    if (!sc.success) return;
    const pts = {};
    (sc.data?.innings || []).filter((inn) => inn.inningNumber < 100).forEach((inn) => (inn.oversData || []).forEach((over) => {
      (over.balls || []).forEach((ball) => {
        const bat = ball.batterId;
        if (bat) {
          pts[bat] = pts[bat] || { name: ball.batter?.name || 'Player', runs: 0, wickets: 0 };
          if (!ball.extraType || ball.extraType === 'noBall') pts[bat].runs += ball.runs;
        }
        if (ball.isWicket) {
          if (isBowlerWicket(ball.wicketType) && over.bowlerId) {
            pts[over.bowlerId] = pts[over.bowlerId] || { name: over.bowler?.name || 'Player', runs: 0, wickets: 0 };
            pts[over.bowlerId].wickets += 1;
          }
        }
      });
    }));
    let best = null;
    Object.values(pts).forEach((p) => { p.score = p.runs + p.wickets * 20; if (!best || p.score > best.score) best = p; });
    if (best) setMvp(best);
  };

  // Undo the last delivery: restore the pre-ball snapshot and delete the ball
  // server-side. Works across over boundaries because the snapshot captures the
  // full state, not a diff.
  const undoLastBall = async () => {
    // NOT while a delivery is still in flight. The server deletes "the most
    // recent ball of the innings", so if the save lands first, this removes the
    // ball that just arrived instead of the one the scorer is looking at — and
    // the local snapshot restores the state of a different delivery on top of
    // it. handleScore has always had this guard; undo never did, and it is the
    // more dangerous of the two because it destroys rather than adds.
    if (matchComplete || undoing || !canUndo || savingRef.current) return;
    setUndoing(true);
    haptic.tick();
    const prev = history[history.length - 1];
    const res = await legendsApi.undoLastBall(matchData.id, currentInningId);
    if (!res.success) {
      showToast(res.error || 'Could not undo', 'error');
      setUndoing(false);
      return;
    }
    // Winding the ball back also lifts any mandatory prompt it triggered: undoing
    // the over-ending ball drops us mid-over (no next bowler needed), and undoing a
    // wicket puts the dismissed batter back (no new batsman needed).
    setMustPickBowler(false);
    setOverComplete(null);   // back inside the over — the break no longer applies
    // ...and its shot prompt with it. Leaving this set would ask "where did it
    // go?" about a delivery that no longer exists, and file the answer against a
    // ball the scorer has just taken off the board. Anything already queued for
    // it is dropped by the queue itself when the server answers BALL_GONE, and
    // anything already stored went with the ball (the row cascades on delete).
    setPendingShot(null);
    // The "edit last shot" button must go too, or it would reopen the sheet for a
    // delivery that no longer exists and file the answer against a dead ball.
    setLastShot(null);
    // No snapshot for this ball — it was scored before this session (a resume
    // clears the in-memory stack). The server has already deleted the ball, so
    // rebuild every figure from its live-state projection instead. This is what
    // lets Undo keep stepping back to the first ball of the innings; the server
    // stops us at the innings boundary by only ever deleting from currentInningId.
    if (!prev) {
      const live = await legendsApi.getLiveState(matchData.id);
      const d = live.data;
      // The ball IS already gone server-side, so a bad projection must not leave a
      // stale board on screen pretending otherwise — say so rather than paint numbers
      // rebuilt from undefined.
      if (!live.success || typeof d?.totalRuns !== 'number') {
        showToast('Ball undone — reopen the match to refresh', 'error');
        setUndoing(false);
        return;
      }
      applyLiveState(d, 'undo');
      syncMatchSummary(`${d.totalRuns}/${d.wickets} (${d.completedOvers}.${d.ballInOver})`);
      setLastBallShort(false);
      showToast('Last ball undone', 'success');
      setUndoing(false);
      return;
    }
    setHistory((h) => h.slice(0, -1));
    setCurrentScore(prev.score);
    setCurrentOver(prev.over);
    setLastOverBalls(prev.lastOver || []);   // restore the "LAST OVER" view too
    setBallCount(prev.ballCount);
    setStriker(prev.striker);
    setNonStriker(prev.nonStriker);
    setCurrentBowler(prev.bowler);
    setPendingCreaseSwap(false);   // undoing the ball cancels any deferred end-of-over swap
    if (prev.batStats) setBatStats(prev.batStats);
    if (prev.bowlStats) setBowlStats(prev.bowlStats);
    if (prev.outBatters) setOutBatters(prev.outBatters);
    // Bowling-rule state, so winding back over an over boundary restores who is
    // allowed to bowl next. Guarded: snapshots taken before this shipped won't
    // carry these keys.
    if (prev.bowlerOvers) setBowlerOvers(prev.bowlerOvers);
    if ('lastOverBowlerId' in prev) setLastOverBowlerId(prev.lastOverBowlerId);
    if (prev.bowlerLastOver) setBowlerLastOver(prev.bowlerLastOver);
    if ('freeHit' in prev) setFreeHit(prev.freeHit);
    if (prev.retiredBatters) setRetiredBatters(prev.retiredBatters);
    if ('pnrStartRuns' in prev) setPnrStartRuns(prev.pnrStartRuns);
    if ('pnrBalls' in prev) setPnrBalls(prev.pnrBalls);
    // Guarded like the rest: a snapshot taken before this shipped has no copy.
    if (prev.milestones) milestoneRef.current = prev.milestones;
    setShowPlayerModal(false);
    setShowBowlerModal(false);
    const s = `${prev.score.runs}/${prev.score.wickets} (${prev.score.overs}.${prev.score.balls})`;
    syncMatchSummary(s);
    setLastBallShort(false);   // the undone ball's short-run flag goes with it
    showToast('Last ball undone', 'success');
    setUndoing(false);
  };

  // Accidental short run on the LAST ball: dock exactly one run. The batters keep
  // the ends they physically reached, so strike is NOT changed here — the ball
  // already rotated it by the runs actually run (a 2 stayed, a 3 crossed). We only
  // reduce the awarded total by 1: team score, the facing batter's runs, and the
  // over chip. The delivery still counts. One per ball.
  const applyShortRun = async () => {
    // Same guard as undo, and for the same reason: the server docks the run from
    // "the last ball of the innings", so a short run tapped while a delivery is
    // still in flight lands on whichever ball arrives first. Undo and this are
    // the only two controls that reach backwards and edit a stored delivery, so
    // they are the only two that need it — but they BOTH need it, and fixing
    // one without the other left the same race under a different button.
    if (!shortRunEligible || undoing || savingRef.current) return;
    const attempt = shortRunAttempt;               // 2 or 3
    const awarded = attempt - 1;                   // 1 or 2
    // Who faced it: an even run left the striker on strike; an odd run crossed
    // them, so the facer is now the non-striker.
    const facer = attempt % 2 === 0 ? striker : nonStriker;
    const res = await legendsApi.shortenLastBall(matchData.id, currentInningId);
    if (!res.success) { showToast(res.error || 'Could not record short run', 'error'); return; }
    haptic.tick();
    const nextRuns = currentScore.runs - 1;
    setCurrentScore((sc) => ({ ...sc, runs: sc.runs - 1 }));
    if (facer) setBatStats((prev) => {
      const c = prev[facer.id] || { runs: 0, balls: 0, fours: 0, sixes: 0 };
      return { ...prev, [facer.id]: { ...c, runs: Math.max(0, c.runs - 1) } };
    });
    setCurrentOver((o) => { const n = [...o]; n[n.length - 1] = String(awarded); return n; });
    // Keep the shot sheet's headline honest. Reopening SHOT after a short run was
    // still announcing the original figure — "FOUR" over a delivery the scorer
    // had just cut to 3. The server already recomputes the stored outcome; this
    // is the same correction on the copy the sheet reads. Safe because a short
    // run only applies to a bare '2' or '3' chip, which is always a plain stroke,
    // and lastShot is now either that exact delivery or null.
    setLastShot((s) => (s ? { ...s, runs: Math.max(0, s.runs - 1) } : s));
    setLastBallShort(true);
    syncMatchSummary(`${nextRuns}/${currentScore.wickets} (${currentScore.overs}.${currentScore.balls})`);
    showToast(`Short run · ${attempt} → ${awarded}`, 'success');
  };

  // The match summary is TEAM-indexed everywhere it's displayed: score1 = team1's
  // score, score2 = team2's score (feed cards, scorecard header, teams tab). The
  // scorer, however, works innings by innings. Writing "score1 for innings 1" is
  // wrong whenever team2 bats first — its runs would land in score1 and show under
  // team1. Map the BATTING team's score onto that team's own field instead.
  const summaryFieldFor = (teamId) => (teamId && teamId === matchData?.team2Id ? 'score2' : 'score1');

  // Keep the match summary in sync on every ball so watchers (and the scorer's own
  // scorecard) always match the live score — for BOTH innings and the correct team.
  const syncMatchSummary = (scoreStr) => {
    // The match's own scores stay on the card — a Super Over doesn't overwrite them.
    if (superOver) return;
    legendsApi.updateMatch(matchData.id, { [summaryFieldFor(battingTeamId)]: scoreStr });
  };

  // addRuns = extra runs on a wide/no-ball/bye/leg-bye (e.g. wide+2, no-ball+4).
  // wicketType = dismissal kind chosen from the Wicket sheet.
  // dismissed = 'striker' | 'nonstriker' — a run-out can dismiss the non-striker.
  // catcher = fielder/keeper/bowler name for a caught dismissal (shown in scorecard).
  // runOut = the run-out draft ({ delivery, runs, runsType, outSlot, end }) gathered
  //   by the four run-out sheets. Present ONLY for a run out — every other dismissal
  //   is a plain legal ball with no runs, which is what the null path scores.
  const handleScore = async (value, addRuns = 0, wicketType = 'bowled', dismissed = 'striker', catcher = null, penaltyReason = null, isRetry = false, runOut = null, dropped = null, outExtra = null) => {
    if (matchComplete || undoing || levelPrompt) return;
    // Debounce: ignore a new tap while the previous ball is still being saved. Rapid
    // taps during the async save read a stale score and used to pile balls into one
    // over (8–12 ball overs). Real scoring is seconds apart, so this only drops
    // accidental double-taps.
    if (savingRef.current) return;
    // A wicket empties a batter slot until the replacement is picked. Don't score
    // the next ball into a missing batter (persistBall would refuse anyway) —
    // reopen the New Batsman picker instead.
    if (!striker || !nonStriker) {
      setNewBatterFor(!striker ? 'striker' : 'nonstriker');
      setShowPlayerModal(true);
      return;
    }
    // Guard the FIRST ball of an over (any path, incl. resume/setup picks): if the
    // bowler is over their spell limit or would bowl consecutive overs, silently
    // reopen the (eligible-only) bowler picker — no popup.
    if (currentScore.balls === 0 && currentBowler) {
      const bowled = bowlerOvers[currentBowler.id] || 0;
      if (bowled >= maxOversPerBowler || currentBowler.id === lastOverBowlerId) {
        setMustPickBowler(true); setShowBowlerModal(true);
        return;
      }
    }
    savingRef.current = true;
    // A fresh delivery gets a fresh idempotency base; a Retry reuses the failed
    // ball's base (rewinding the counter) so the server can recognise it.
    if (isRetry) idemRef.current.n = 0;   // rewind the sequence; `done` and `base` stand
    else beginBallAttempt();
    // `dropped` and `outExtra` ride along too: a retry rebuilt the ball from
    // this and dropped both, so retrying a failed delivery lost the dropped
    // catch, and would have quietly turned a stumping off a wide into one off a
    // legal ball — a different over, by one delivery.
    retryRef.current = { value, addRuns, wicketType, dismissed, catcher, penaltyReason, runOut, dropped, outExtra };
    setSyncState({ status: 'saving', error: null });
    try {
    // Snapshot the pre-ball state so this delivery can be taken back. Built
    // here, but committed only once the ball is actually stored (below) — a
    // rejected ball used to leave an undo entry for a delivery that never
    // happened, so Undo would "take back" nothing.
    const snapshot = {
      score: { ...currentScore }, over: [...currentOver], lastOver: [...lastOverBalls], ballCount,
      striker, nonStriker, bowler: currentBowler,
      batStats: { ...batStats }, bowlStats: { ...bowlStats }, outBatters: [...outBatters],
      // The end of an over bumps the bowler's spell count and records who bowled
      // it (the no-consecutive-overs rule). Undo used to leave both advanced, so
      // winding back past an over boundary left a bowler wrongly barred, or a
      // spell over-counted — invisible until the picker refused them.
      bowlerOvers: { ...bowlerOvers }, lastOverBowlerId, bowlerLastOver: { ...bowlerLastOver },
      freeHit, retiredBatters: [...retiredBatters],
      pnrStartRuns, pnrBalls,
      // The hat-trick streak, above all. It is a counter that only ever goes up
      // as wickets fall, and undo did not wind it back — so taking back a wicket
      // and re-recording it left the count one too high, and the NEXT wicket
      // announced "🎩 HAT-TRICK!" for two. A wrong claim, celebrated with a
      // haptic, in front of everyone watching the scorer.
      milestones: copyMilestones(),
    };
    // Tactile feedback: a firm buzz on a wicket, a light tick on every other ball.
    // Felt, not just seen, so a scorer watching the field knows the tap landed:
    // a wicket warns, a boundary celebrates, every other ball lands with an impact.
    if (value === 'out') haptic.warn();
    else if (value === 4 || value === 6) haptic.success();
    else haptic.impact();
    let newScore = { ...currentScore };
    let newOver = [...currentOver];
    // Count strike changes (batsmen crossing on odd runs + changing ends at the end
    // of an over) and apply the NET swap ONCE at the end. Doing each swap inline via
    // setState collapsed two swaps into one — both read the same closure striker/
    // nonStriker, so last-write-wins — which meant an odd run off the LAST ball of an
    // over left the wrong batter on strike (cross + change-ends should cancel), and
    // every following ball's runs were then credited to the wrong batter.
    let strikeSwaps = 0;
    const rotate = (n) => { if (n % 2 === 1) strikeSwaps += 1; };

    // A run out resolves to a whole ball — runs, extras, whether it counts, the free
    // hit, and which end each batter ends up at. Resolved once here so the scoring,
    // the player figures and the crease below all read the SAME answer.
    const ro = runOut ? resolveRunOut({
      delivery: runOut.delivery,
      runsCompleted: runOut.runs,
      runsType: runOut.runsType,
      outSlot: dismissed === 'nonstriker' ? END.NONSTRIKER : END.STRIKER,
      dismissalEnd: runOut.end,
      ballsInOverBefore: currentScore.balls,
      freeHit,
    }) : null;

    if (typeof value === 'number') {
      newScore.runs += value;
      newScore.balls += 1;
      newOver.push(value === 0 ? '·' : String(value));
      await persistBall(value, 0, null, false, null, true, null, null, null, dropped);
      rotate(value);
    } else if (value === 'wide') {
      const tot = 1 + addRuns;                    // wide penalty + runs run
      newScore.runs += tot;
      newOver.push(addRuns ? `${tot}wd` : 'WD');
      await persistBall(0, tot, 'wide', false, null);
      rotate(addRuns);
    } else if (value === 'noball') {
      newScore.runs += 1 + addRuns;               // 1 no-ball extra + runs off the bat
      newOver.push(addRuns ? `${1 + addRuns}nb` : 'NB');
      await persistBall(addRuns, 1, 'noBall', false, null);
      rotate(addRuns);
    } else if (value === 'bye') {
      const n = addRuns || 1;
      newScore.runs += n;
      newScore.balls += 1;
      newOver.push(n > 1 ? `${n}b` : 'B');
      await persistBall(0, n, 'bye', false, null);
      rotate(n);
    } else if (value === 'legbye') {
      const n = addRuns || 1;
      newScore.runs += n;
      newScore.balls += 1;
      newOver.push(n > 1 ? `${n}lb` : 'LB');
      await persistBall(0, n, 'legBye', false, null);
      rotate(n);
    } else if (value === 'out') {
      const outNon = dismissed === 'nonstriker';        // run-out of the non-striker
      const outPlayer = outNon ? nonStriker : striker;
      newScore.wickets += 1;
      if (ro) {
        // RUN OUT — the delivery keeps its own identity (a wide is still a wide, a
        // no ball still buys a free hit) and the runs completed before the wicket
        // fell are still scored. All of that comes back from the engine.
        newScore.runs += ro.teamRuns;
        if (ro.countsAsBall) newScore.balls += 1;
        newOver.push(ro.chip);
        await persistBall(ro.batRuns, ro.extras, ro.extraType, true, 'runout', ro.countsAsBall, outPlayer?.id, catcher, runOut?.directHit ?? null);
      } else if (outExtra === 'wide') {
        // A STUMPING OFF A WIDE. The only dismissal besides a run out that can
        // happen off one, and a common one in club cricket — a ball down the
        // leg side, a foot that drags, the bails off. It was unrecordable: the
        // wicket sheet always wrote a legal delivery, so a scorer had to choose
        // between losing the wicket (record a wide) or losing the wide's run
        // AND handing the over a delivery it never had (record a stumping),
        // which ends the over a ball early and adds one to the bowler's
        // figures. The wide stands: its run counts, the ball does not.
        newScore.runs += 1;
        newOver.push(ballChip({ extraType: 'wide', extras: 1, isWicket: true }));
        await persistBall(0, 1, 'wide', true, wicketType, false, outPlayer?.id, catcher);
      } else {
        newScore.balls += 1;
        newOver.push('W');
        await persistBall(0, 0, null, true, wicketType, true, outPlayer?.id, catcher);
      }
      if (outPlayer) setOutBatters((prev) => [...prev, outPlayer.id]);   // can't re-bat this innings
      // Which end is now empty. Every dismissal EXCEPT a run out leaves the batters
      // where they stood, so the vacated end is simply the dismissed batter's. A run
      // out can leave the not-out batter at the other end (they were mid-pitch when
      // the bails came off), so the engine says who stands where — Law 18.12.
      let emptySlot = outNon ? 'nonstriker' : 'striker';
      if (ro) {
        const survivor = outNon ? striker : nonStriker;
        if (ro.survivorAtStrikerEnd) { setStriker(survivor); setNonStriker(null); emptySlot = 'nonstriker'; }
        else { setNonStriker(survivor); setStriker(null); emptySlot = 'striker'; }
      } else if (outNon) {
        setNonStriker(null);
      } else {
        setStriker(null);
      }
      if (newScore.wickets < allOutAt) { setNewBatterFor(emptySlot); setShowPlayerModal(true); }
    } else if (value === 'penalty') {
      // Penalty runs (5) — a team award, not a delivery: no ball faced, no
      // strike change, doesn't advance the over. Awarded to the batting side.
      // The reason (e.g. "Helmet Hit") rides along in wicketAssists — a free
      // note field only ever read for wickets, so it's safe for a penalty ball.
      newScore.runs += 5;
      newOver.push('P5');
      await persistBall(0, 5, 'penalty', false, null, false, null, catcher);
    }

    // Penalty (e.g. Helmet Hit) awarded ON this delivery: the delivery above keeps
    // its own book-keeping (ball count, bowler charge, free hit); the 5 penalty
    // runs ride along as a SEPARATE team-only entry — not charged to the bowler,
    // not credited to the batter. Skipped when the delivery itself is the penalty.
    if (penaltyReason && value !== 'penalty') {
      newScore.runs += 5;
      newOver.push('P5');
      await persistBall(0, 5, 'penalty', false, null, false, null, penaltyReason);
    }

    // ── Real per-player figures (striker runs/balls, bowler O-M-R-W) ──
    // Runs off the bat go to the striker; runs "charged" to the bowler are bat
    // runs + wides + no-ball penalty (byes/leg-byes/penalty are NOT charged).
    // Hoisted: the over-complete sheet below needs what this ball cost the bowler,
    // and bowlStats' own overRuns tally is reset the moment the over closes.
    let charged = 0;
    {
      let batRuns = 0, batFaced = 0, isFour = 0, isSix = 0, tookWkt = 0;
      // A run out carries its delivery's own book-keeping: a wide is not a ball
      // faced and not one of the six, a no ball is a ball faced but not one of the
      // six, and a wicket taken before the ball was bowled is neither.
      // A stumping off a wide is the same shape: the wide is not one of the
      // bowler's six either, whoever took the bails off.
      const wideOut = !ro && value === 'out' && outExtra === 'wide';
      const bowlerLegal = ro ? ro.countsAsBall
        : (typeof value === 'number' || value === 'bye' || value === 'legbye'
           || (value === 'out' && !wideOut));
      if (typeof value === 'number') { batRuns = value; batFaced = 1; isFour = value === 4 ? 1 : 0; isSix = value === 6 ? 1 : 0; charged = value; }
      else if (value === 'wide') { charged = 1 + addRuns; }
      else if (value === 'noball') { batRuns = addRuns; batFaced = 1; charged = 1 + addRuns; }
      else if (value === 'bye' || value === 'legbye') { batFaced = 1; }
      else if (value === 'out') {
        // A wide is not a ball faced, and its penalty run IS charged to the
        // bowler. The run-out engine works all this out for run-outs (`ro`);
        // this is the same arithmetic for the one other dismissal that can be
        // made off a wide. Without it the scorer's live figures drift from the
        // scorecard's, which recomputes from the stored ball and gets it right:
        // the batter would gain a ball they never faced and the bowler a legal
        // delivery they never bowled, while losing the wide's run.
        batFaced = ro ? ro.ballFaced : (wideOut ? 0 : 1);
        batRuns = ro ? ro.batRuns : 0;
        charged = ro ? ro.chargedToBowler : (wideOut ? 1 : 0);
        // Shared rule. This was its own two-item list, so the figures a scorer
        // watched tick up during the match disagreed with the scorecard after
        // it: retired-out, retired-hurt, obstructing, timed out and hit-ball-
        // twice all credited the bowler here and none of them do on the server.
        tookWkt = isBowlerWicket(wicketType) ? 1 : 0;
      }
      // 'penalty' → no batsman/bowler effect
      // Partnership balls = legal deliveries faced by the pair (same rule as the over).
      if (bowlerLegal) setPnrBalls((b) => b + 1);
      if (striker) setBatStats((prev) => {
        const c = prev[striker.id] || { runs: 0, balls: 0, fours: 0, sixes: 0 };
        return { ...prev, [striker.id]: { runs: c.runs + batRuns, balls: c.balls + batFaced, fours: c.fours + isFour, sixes: c.sixes + isSix } };
      });
      if (currentBowler) setBowlStats((prev) => {
        const c = prev[currentBowler.id] || { balls: 0, runs: 0, wickets: 0, maidens: 0, overRuns: 0 };
        return { ...prev, [currentBowler.id]: {
          balls: c.balls + (bowlerLegal ? 1 : 0), runs: c.runs + charged,
          wickets: c.wickets + tookWkt, maidens: c.maidens, overRuns: c.overRuns + charged,
        } };
      });
    }

    if (newScore.balls >= 6) {
      newScore.overs += 1;
      newScore.balls = 0;
      setLastOverBalls(newOver);   // keep the finished over on screen until the next ball
      setCurrentOver([]);
      setBallCount(0);
      // Credit the completed over to the bowler (spell limit) + remember them
      // so they can't bowl the next over (no consecutive overs).
      if (currentBowler) {
        setBowlerOvers((prev) => ({ ...prev, [currentBowler.id]: (prev[currentBowler.id] || 0) + 1 }));
        setLastOverBowlerId(currentBowler.id);
        setBowlerLastOver((prev) => ({ ...prev, [currentBowler.id]: newScore.overs }));
        // Maiden = 0 runs charged to the bowler this over; then reset the tally.
        setBowlStats((prev) => {
          const c = prev[currentBowler.id];
          if (!c) return prev;
          return { ...prev, [currentBowler.id]: { ...c, maidens: c.maidens + (c.overRuns === 0 ? 1 : 0), overRuns: 0 } };
        });
      }
      // Change ends at the end of the over. For a normal ball this is applied via
      // the net swap below; for a WICKET on the last ball the swap must wait until
      // the new batter is in, so we defer it (applied in the New Batsman modal).
      if (value === 'out') setPendingCreaseSwap(true); else strikeSwaps += 1;
      // Don't prompt for the next over's bowler if the innings/match just ended:
      // last over bowled, all out, or the chase (innings 2) is already won.
      const chaseWon = isInnings2 && newScore.runs >= target;
      if (newScore.overs < totalOvers && newScore.wickets < allOutAt && !chaseWon) {
        // Break between overs: show what just happened before asking for the next
        // bowler. "Start next over" in the sheet opens the picker. Anything the
        // sheet can read from live state (score, spell figures, the crease) is
        // read at render — only the over's own chips have to be snapshotted,
        // because currentOver is cleared the instant the over closes.
        const bowlerOverRuns = currentBowler
          ? (bowlStats[currentBowler.id]?.overRuns || 0) + charged
          : 0;
        setOverComplete({
          number: newScore.overs,
          balls: newOver,
          runs: runsInOver(newOver),
          wickets: newOver.filter(isWicketChip).length,
          bowlerId: currentBowler?.id || null,
          bowlerName: currentBowler?.name || '',
          bowlerOverRuns,
          maiden: bowlerOverRuns === 0,
        });
        setMustPickBowler(true);
      }
    } else {
      setCurrentOver(newOver);
      setLastOverBalls([]);   // a ball in the new over → stop showing the previous one
    }

    // Free Hit: a no-ball sets it for the next legal ball; a legal delivery consumes
    // it (a wide keeps it alive; penalty runs don't affect it). A run out follows the
    // same rules, off the delivery it actually happened on — a run out on a no-ball
    // free hit leaves the free hit standing.
    if (value === 'noball') setFreeHit(true);
    else if (ro) setFreeHit(ro.freeHitNext);
    else if (typeof value === 'number' || value === 'bye' || value === 'legbye' || value === 'out') setFreeHit(false);

    // Hat-trick: 3 bowler-credited wickets on consecutive deliveries by one bowler.
    const st = milestoneRef.current.streak;
    const bowlerWkt = value === 'out' && !['runout', 'retiredout', 'retired'].includes(String(wicketType).toLowerCase().replace(/\s/g, ''));
    if (bowlerWkt && currentBowler) {
      st.n = st.id === currentBowler.id ? st.n + 1 : 1;
      st.id = currentBowler.id;
      if (st.n === 3) { haptic.success(); showToast(`🎩 HAT-TRICK! ${currentBowler.name}`, 'success', 3000, { haptic: false }); }
    } else if (typeof value === 'number' || value === 'bye' || value === 'legbye') {
      st.n = 0;   // a legal delivery with no wicket breaks the streak (extras don't)
    }

    // Net strike change for this ball (crossings + end-of-over), applied once so
    // odd-run + over-end correctly cancels. Skipped when a wicket emptied the
    // striker slot (strikeSwaps stays even there) so the new-batter pick governs.
    if (strikeSwaps % 2 === 1) { setStriker(nonStriker); setNonStriker(striker); }
    // The ball is stored — now it's real, so it becomes undoable.
    setHistory((h) => [...h.slice(-(UNDO_DEPTH - 1)), snapshot]);
    setLastBallShort(false);   // a fresh delivery: short run is available again
    setCurrentScore(newScore);
    // Every write for this delivery came back OK — say so, and drop the retry.
    // Left standing (not auto-cleared) so a glance at the strip always answers
    // whether the last ball is on the server.
    setSyncState({ status: 'synced', error: null });
    retryRef.current = null;
    const scoreStr = `${newScore.runs}/${newScore.wickets} (${newScore.overs}.${newScore.balls})`;
    syncMatchSummary(scoreStr);
    if (isInnings2) checkWinCondition(newScore);
    if (!isInnings2 && (newScore.wickets >= allOutAt || newScore.overs >= totalOvers && newScore.balls === 0)) {
      finishInnings(newScore.wickets >= allOutAt ? 'All out' : 'Overs completed', newScore);
    }
    } catch (err) {
      // The server rejected the ball. If scoring was transferred away mid-session,
      // switch straight to the live Scorecard (no alarming message); anything else
      // (e.g. a network hiccup) gets a plain, actionable alert.
      if (err.message?.includes('assigned scorer')) {
        setSyncState({ status: 'idle', error: null });
        retryRef.current = null;
        showToast('Switched to live view', 'info', 2000);
        navigation.replace('Scorecard', { matchId: matchData.id });
      } else {
        // No blocking alert: the ball simply isn't on the board (local state was
        // never applied), so the scorer can keep working and hit Retry on the
        // sync pill — which replays this exact ball under the same event id.
        haptic.warn();
        const why = err.message || 'Could not save this ball';
        setSyncState({ status: 'failed', error: why });
        showToast(why, 'error', 2600, { haptic: false });   // the reason, once; the pill is the standing state
      }
    } finally {
      savingRef.current = false;
    }
  };

  // Replay the delivery the server refused, reusing its idempotency key.
  const retryLastBall = () => {
    const a = retryRef.current;
    if (!a || savingRef.current) return;
    haptic.tick();
    handleScore(a.value, a.addRuns, a.wicketType, a.dismissed, a.catcher, a.penaltyReason, true, a.runOut, a.dropped, a.outExtra);
  };

  // Reasons offered before ending — an innings mid-way vs. the whole match.
  const END_REASONS = {
    innings: ['All out', 'Overs completed', 'Declared', 'Rain / interruption'],
    match:   ['Target achieved', 'All out', 'Overs completed', 'Rain / abandoned', 'Match conceded'],
  };

  // Walk back an innings that was ended by mistake.
  //
  // Discards the second innings the server created (it refuses once a ball has
  // been bowled in it — at that point the way back is the ball-by-ball undo),
  // then puts every piece of scorer state back exactly as it stood. The snapshot
  // is taken inside finishInnings before it resets anything.
  const resumeFirstInnings = async () => {
    const snap = undoInningsRef.current;
    if (!snap) return { ok: false, error: 'Nothing to undo' };
    // currentInningId is the SECOND innings by now — that's the one to discard.
    const res = await legendsApi.discardInnings(matchData.id, currentInningId);
    if (!res.success) return { ok: false, error: res.error };

    setIsInnings2(false);
    if (superOver) setSuperOver((so) => ({ ...so, leg: 1 }));
    setCurrentInningId(snap.inningId);
    setRevision(snap.revision || { oversLimit: null, revisedBy: null });
    setCurrentScore(snap.score);
    setCurrentOver(snap.currentOver); setLastOverBalls(snap.lastOverBalls);
    setBallCount(snap.ballCount); setHistory(snap.history); setOverComplete(snap.overComplete);
    setBatStats(snap.batStats); setBowlStats(snap.bowlStats);
    setBowlerOvers(snap.bowlerOvers); setLastOverBowlerId(snap.lastOverBowlerId);
    setBowlerLastOver(snap.bowlerLastOver);
    setOutBatters(snap.outBatters); setRetiredBatters(snap.retiredBatters);
    setPendingCreaseSwap(snap.pendingCreaseSwap);
    setPnrStartRuns(snap.pnrStartRuns); setPnrBalls(snap.pnrBalls);
    setBattingTeamName(snap.battingTeamName); setBowlingTeamName(snap.bowlingTeamName);
    setBattingTeamId(snap.battingTeamId); setBowlingTeamId(snap.bowlingTeamId);
    setBattingXI(snap.battingXI); setBowlingXI(snap.bowlingXI);
    setKeeperId(snap.keeperId);
    setStriker(snap.striker); setNonStriker(snap.nonStriker); setCurrentBowler(snap.currentBowler);
    milestoneRef.current = snap.milestones;
    setFirstInningsScore({ runs: 0, wickets: 0, overs: 0 });
    // The crease is repopulated, so scoring resumes rather than asking for
    // openers again.
    setScoringReady(true);
    setInningsBreak(null);
    undoInningsRef.current = null;
    showToast(superOver ? 'Back in the Super Over' : 'Back in the 1st innings', 'success');
    return { ok: true };
  };

  // End the current innings/match with a recorded reason. `scoreOverride` lets an
  // automatic end (all-out / overs-done) pass the just-computed score.
  const finishInnings = async (reason, scoreOverride) => {
    const score = scoreOverride || currentScore;
    if (!isInnings2) {
      // Let the last ball's figures render first (see liveRef).
      await new Promise((r) => setTimeout(r, 40));
      const L = liveRef.current;
      // Snapshot the innings while the figures still exist. Everything below
      // resets batStats/bowlStats/XIs for the second innings, so the break
      // screen has to take its copy here or it has nothing to show.
      // Top three each. Batters need to have faced a ball, not to have scored —
      // a 0 (8) is part of the story. Bowlers are ranked on wickets then runs
      // conceded, so an economical wicketless spell still shows rather than the
      // card coming back empty when nobody took one.
      const topBatters = battingXI
        .map((p) => ({ name: p.name, ...(L.batStats[p.id] || {}) }))
        .filter((b) => (b.balls || 0) > 0)
        .sort((a, b) => (b.runs || 0) - (a.runs || 0) || (a.balls || 0) - (b.balls || 0))
        .slice(0, 3);
      const topBowlers = bowlingXI
        .map((p) => ({ name: p.name, ...(L.bowlStats[p.id] || {}) }))
        .filter((b) => (b.balls || 0) > 0)
        .sort((a, b) => (b.wickets || 0) - (a.wickets || 0) || (a.runs || 0) - (b.runs || 0))
        .slice(0, 3);
      setInningsBreak({
        battingTeam: battingTeamName,
        bowlingTeam: bowlingTeamName,
        score: `${score.runs}/${score.wickets}`,
        overs: `${score.overs}.${score.balls}`,
        totalOvers,
        runRate: (score.overs * 6 + score.balls) > 0
          ? (score.runs / ((score.overs * 6 + score.balls) / 6)).toFixed(2) : '0.00',
        target: score.runs + 1,
        reason,
        batters: topBatters,
        bowlers: topBowlers,
        superOver: superOver ? { round: superOver.round } : null,
      });
      // Everything the reset below is about to throw away. "Rain / abandoned"
      // sits next to the reasons you actually mean in the picker, so ending the
      // wrong innings is a real mis-tap — and it used to be final. Held in a ref
      // (not state) so restoring it can't race a re-render.
      undoInningsRef.current = {
        inningId: currentInningId,
        score, currentOver: L.currentOver, lastOverBalls: L.lastOverBalls, ballCount: L.ballCount,
        history: L.history, overComplete: L.overComplete,
        batStats: L.batStats, bowlStats: L.bowlStats, bowlerOvers: L.bowlerOvers,
        lastOverBowlerId: L.lastOverBowlerId, bowlerLastOver: L.bowlerLastOver,
        outBatters: L.outBatters, retiredBatters: L.retiredBatters, pendingCreaseSwap: L.pendingCreaseSwap,
        pnrStartRuns: L.pnrStartRuns, pnrBalls: L.pnrBalls,
        battingTeamName, bowlingTeamName, battingTeamId, bowlingTeamId,
        battingXI, bowlingXI, keeperId,
        striker: L.striker, nonStriker: L.nonStriker, currentBowler: L.currentBowler,
        milestones: copyMilestones(),
        revision,
      };
      setFirstInningsScore(score);
      const s1 = `${score.runs}/${score.wickets} (${score.overs}.${score.balls})`;
      // battingTeamId is still the 1st-innings batting side here (the swap is below).
      // A Super Over's first leg isn't the match's score — the card keeps that.
      if (!superOver) await legendsApi.updateMatch(matchData.id, { [summaryFieldFor(battingTeamId)]: s1 });
      // Rain ended the 1st innings with overs still to come: log it, so the
      // chase's D/L target compensates for what was lost.
      const ballsUsed = score.overs * 6 + score.balls;
      if (!superOver && reason === 'Rain / interruption' && ballsUsed < totalOvers * 6 && score.wickets < allOutAt) {
        await legendsApi.reviseInnings(matchData.id, currentInningId, { terminate: true });
      }
      const inn = await legendsApi.createInning(matchData.id, {
        battingTeamId: bowlingTeamId, bowlingTeamId: battingTeamId, targetScore: score.runs + 1,
        ...(superOver && { superOver: true }),
      });
      // A failed create used to fall through with currentInningId = '', which
      // persistBall now rejects — so every ball of the 2nd innings would alert
      // with no way forward. Stop here instead: the 1st innings is already
      // saved, so reopening the match resumes cleanly.
      if (!inn.success) {
        Alert.alert(
          'Could not start the second innings',
          `${inn.error || 'The server rejected it.'}\n\nThe first innings is saved. Reopen the match to try again.`,
        );
        return;
      }
      setIsInnings2(true);
      if (superOver) setSuperOver((so) => ({ ...so, leg: 2 }));
      setCurrentInningId(inn.data.id);
      // The chase starts with the full overs. If rain touched the 1st innings
      // the server has already set a D/L target on it — take that, not runs + 1.
      setRevision({ oversLimit: null, revisedBy: inn.data.revisedBy || null });
      if (inn.data.revisedBy && inn.data.targetScore) {
        setFirstInningsScore((prev) => ({ ...prev, runs: inn.data.targetScore - 1 }));
        setInningsBreak((b) => (b ? { ...b, target: inn.data.targetScore, revisedBy: inn.data.revisedBy } : b));
      }
      setCurrentScore({ runs: 0, wickets: 0, overs: 0, balls: 0 });
      setCurrentOver([]); setLastOverBalls([]); setBallCount(0); setHistory([]); setOverComplete(null);
      // A shot prompt left over from the first innings must not surface against
      // the second: the last ball of an innings can leave one un-answered (the
      // innings-break screen covers the sheet), and it would otherwise reappear
      // over the new innings asking about the other team's batter.
      setPendingShot(null); setLastShot(null);
      // Fresh innings → reset per-player figures + bowling spell tracking + dismissals.
      setBatStats({}); setBowlStats({}); setBowlerOvers({}); setLastOverBowlerId(null); setBowlerLastOver({}); setOutBatters([]); setRetiredBatters([]); setPendingCreaseSwap(false);
      setPnrStartRuns(0); setPnrBalls(0);   // fresh openers → new partnership
      milestoneRef.current = { bat: {}, bowl: {}, streak: { id: null, n: 0 } };   // fresh milestones for the new innings
      setBattingTeamName(bowlingTeamName); setBowlingTeamName(battingTeamName);
      setBattingXI(bowlingXI); setBowlingXI(battingXI);
      setKeeperId(null);   // other side in the field now → their keeper, not this one's
      setBattingTeamId(bowlingTeamId); setBowlingTeamId(battingTeamId);
      setStriker(null); setNonStriker(null); setCurrentBowler(null);
      setScoringReady(false);
      showToast(superOver ? `Super Over · ${bowlingTeamName} need ${score.runs + 1}` : `1st innings ended · ${reason}`, 'success');
    } else {
      let result;
      if (reason === 'Match conceded') result = `${bowlingTeamName} won — ${battingTeamName} conceded`;
      // Abandoning a Super Over leaves the match as it was: tied.
      else if (reason === 'Rain / abandoned') result = superOver ? 'Match tied · Super Over abandoned' : 'Match abandoned · no result';
      else if (score.runs >= target) {
        // Wickets in hand from the real batting depth, as checkWinCondition does
        // (this read 10 − wickets, wrong for any XI that isn't eleven).
        const wr = Math.max(0, allOutAt - score.wickets);
        result = superOver ? superOverResult(battingTeamName) : `${battingTeamName} won by ${wr} wicket${wr !== 1 ? 's' : ''}${dlsTag}`;
      } else {
        const diff = target - 1 - score.runs;
        if (diff === 0) { scoresLevel(score); return; }
        result = superOver ? superOverResult(bowlingTeamName) : `${bowlingTeamName} won by ${diff} run${diff !== 1 ? 's' : ''}${dlsTag}`;
      }
      endMatch(result, score);
    }
  };

  // Pull a player from the team's full roster into the live match squad. `kind`
  // is 'bat' (batting side) or 'bowl' (bowling side); adds to the match + local XI
  // and selects them straight away (as new batter or as the bowler).
  const openSquadAdd = async (kind) => {
    setSquadAddFor(kind);
    setRoster([]);
    const teamId = kind === 'bat' ? battingTeamId : bowlingTeamId;
    const res = await legendsApi.getPlayers({ teamId, sport: 'cricket' });
    setRoster(res.data || []);
  };

  // A double tap on a squad name used to POST addMatchPlayer twice before the
  // sheet closed; the ref drops the second tap without a re-render.
  const addingFromSquadRef = useRef(false);
  const addFromSquad = async (p) => {
    if (addingFromSquadRef.current) return;
    addingFromSquadRef.current = true;
    try {
      await addFromSquadOnce(p);
    } finally {
      addingFromSquadRef.current = false;
    }
  };
  const addFromSquadOnce = async (p) => {
    const kind = squadAddFor;
    const teamId = kind === 'bat' ? battingTeamId : bowlingTeamId;
    const entry = { id: p.id, name: p.name };
    await legendsApi.addMatchPlayer(matchData.id, { playerId: p.id, teamId });
    // Adding to the XI only ARMS the player in the picker behind this sheet — the
    // scorer still confirms with "Continue scoring", same as any other name in the
    // list. Committing straight from here would sidestep that check.
    if (kind === 'bat') {
      setBattingXI((xi) => xi.some((x) => x.id === p.id) ? xi : [...xi, entry]);
      setPendingBatter(entry);
    } else {
      setBowlingXI((xi) => xi.some((x) => x.id === p.id) ? xi : [...xi, entry]);
      setPendingBowler(entry);
    }
    setSquadAddFor(null);
  };

  // Retired hurt — the batter leaves the crease, NOT out, and can return later
  // (kept out of outBatters, so they're selectable again). No ball is bowled.
  const retireBatsman = (slot) => {
    setRetiredKindPrompt(false);
    const leaving = slot === 'nonstriker' ? nonStriker : striker;
    if (leaving) setRetiredBatters((prev) => prev.some((r) => r.id === leaving.id) ? prev : [...prev, { id: leaving.id, name: leaving.name }]);
    if (slot === 'nonstriker') { setNonStriker(null); setNewBatterFor('nonstriker'); }
    else { setStriker(null); setNewBatterFor('striker'); }
    setShowPlayerModal(true);
  };

  // Retired out — counts as a wicket but is NOT a delivery (no ball faced, over
  // unchanged). Recorded via a ball with extraType 'retired' + countsAsBall=false.
  const retireOut = async (slot) => {
    setRetiredKindPrompt(false);
    if (matchComplete) return;
    const leaving = slot === 'nonstriker' ? nonStriker : striker;
    if (!leaving) return;
    setHistory((h) => [...h.slice(-(UNDO_DEPTH - 1)), {
      score: { ...currentScore }, over: [...currentOver], lastOver: [...lastOverBalls], ballCount,
      striker, nonStriker, bowler: currentBowler,
      batStats: { ...batStats }, bowlStats: { ...bowlStats }, outBatters: [...outBatters],
      bowlerOvers: { ...bowlerOvers }, lastOverBowlerId, bowlerLastOver: { ...bowlerLastOver },
      freeHit, retiredBatters: [...retiredBatters],
    }]);
    haptic.warn();
    beginBallAttempt();   // this write is its own delivery, not part of a scored ball
    try {
      await persistBall(0, 0, 'retired', true, 'retiredout', false, leaving.id);
    } catch (err) {
      if (err.message?.includes('assigned scorer')) {
        showToast('Switched to live view', 'info', 2000);
        navigation.replace('Scorecard', { matchId: matchData.id });
        return;
      }
      showToast(err.message || 'Please try again', 'error', 4000, { title: 'Could not save' });
      return;
    }
    setOutBatters((prev) => [...prev, leaving.id]);
    const newScore = { ...currentScore, wickets: currentScore.wickets + 1 };
    if (slot === 'nonstriker') { setNonStriker(null); setNewBatterFor('nonstriker'); }
    else { setStriker(null); setNewBatterFor('striker'); }
    setCurrentScore(newScore);
    if (newScore.wickets < allOutAt) setShowPlayerModal(true);
    else finishInnings('All out', newScore);
  };

  const getAvailableBatsmen = () => {
    // Exclude whoever's at the crease AND anyone already dismissed this innings.
    const usedIds = [striker?.id, nonStriker?.id, ...outBatters].filter(Boolean);
    return battingXI.filter((p) => !usedIds.includes(p.id));
  };

  // ── Rain ─────────────────────────────────────────────────────────────────
  // Cut overs; in a chase the server recomputes the target with the D/L
  // Standard Edition (backend lib/dlStandard.js) from every stoppage logged.
  // A target typed in from the official ICC DLS calculator overrides it.
  // Opened from the settings sheet or the innings break. A target revised to at
  // or below the score already made ends the chase there and then.
  const openRain = () => {
    setRainOvers(String(totalOvers));
    setRainTarget('');
    setRainOpen(true);
  };

  // Apply a revision the server sent back: overs, target, and the label.
  const applyRevision = (inn, { atBreak } = {}) => {
    const by = inn?.revisedBy || null;
    setRevision({ oversLimit: inn?.oversLimit || null, revisedBy: by });
    if (isInnings2 && inn?.targetScore) setFirstInningsScore((prev) => ({ ...prev, runs: inn.targetScore - 1 }));
    if (atBreak) {
      setInningsBreak((b) => (b ? {
        ...b, target: inn?.targetScore || b.target,
        revisedOvers: inn?.oversLimit || b.revisedOvers || null, revisedBy: by,
      } : b));
    }
  };

  const saveRain = async () => {
    const overs = parseInt(rainOvers, 10);
    const override = isInnings2 ? parseInt(rainTarget, 10) : NaN;
    const body = {};
    if (overs && overs !== totalOvers) body.oversLimit = overs;
    if (isInnings2 && override > 0) body.targetScore = override;
    if (!Object.keys(body).length) { setRainOpen(false); return; }
    if (body.oversLimit != null && body.oversLimit * 6 <= ballsBowled) {
      showToast(`${overStr} overs are already bowled — to stop here, end the innings instead.`, 'error');
      return;
    }
    setRainBusy(true);
    const res = await legendsApi.reviseInnings(matchData.id, currentInningId, body);
    setRainBusy(false);
    if (!res.success) { showToast(res.error || 'Couldn’t save the revision.', 'error'); return; }
    const inn = res.data || {};
    applyRevision(inn, { atBreak: !!inningsBreak });
    setRainOpen(false);
    haptic.success();
    const newOvers = inn.oversLimit || totalOvers;
    const ov = `${newOvers} over${newOvers === 1 ? '' : 's'}`;
    showToast(isInnings2
      ? `Target ${inn.targetScore ?? target} from ${ov}${inn.revisedBy ? ` (${inn.revisedBy})` : ''}`
      : `Innings cut to ${ov}`, 'success');
    // Revised down to a score already reached: the chase is won on the spot.
    if (isInnings2 && !inningsBreak && inn.targetScore && currentScore.runs >= inn.targetScore) {
      const wr = Math.max(0, allOutAt - currentScore.wickets);
      endMatch(`${battingTeamName} won by ${wr} wicket${wr !== 1 ? 's' : ''}${inn.revisedBy ? ` (${inn.revisedBy})` : ''}`, currentScore);
    }
  };

  // Rain ended the chase for good: decide it on the D/L par score, as ICC
  // playing conditions do — above par wins, level ties, below loses, and the
  // margin is in runs either way. The server prices it from the stoppage log.
  const endOnPar = async () => {
    setRainBusy(true);
    const res = await legendsApi.getDlPar(matchData.id);
    setRainBusy(false);
    if (!res.success || res.data?.par == null) { showToast(res.error || 'Couldn’t work out the par score.', 'error'); return; }
    const par = res.data.par;
    const s = currentScore.runs;
    const runs = (n) => `${n} run${n !== 1 ? 's' : ''}`;
    const result = s > par ? `${battingTeamName} won by ${runs(s - par)} (D/L)`
      : s === par ? 'Match tied (D/L)'
      : `${bowlingTeamName} won by ${runs(par - s)} (D/L)`;
    Alert.alert('End the match on the D/L par?', `${battingTeamName} ${s}/${currentScore.wickets} against a par of ${par}.\n\n${result}`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'End match', style: 'destructive', onPress: async () => {
          setRainOpen(false);
          // Log the abandonment on the innings, so the record shows why.
          await legendsApi.reviseInnings(matchData.id, currentInningId, { terminate: true });
          endMatch(result, currentScore);
        },
      },
    ]);
  };


  const shareScore = async () => {
    // The link is a live scorecard page that refreshes itself, so whoever gets
    // this can follow the match without installing anything.
    const link = matchLink(matchData?.id);
    const msg = `${battingTeamName} ${currentScore.runs}/${currentScore.wickets} (${overStr}) — scoring live on ${BRAND_NAME}${link ? `\nFollow live: ${link}` : ''}\n${BRAND_TAGLINE}`;
    await Share.share({ message: msg });
  };

  // Transfer scoring rights to another registered player in the squad.
  const openTransferScorer = async () => {
    if (!matchData?.id) return;
    const res = await legendsApi.getScorerInfo(matchData.id);
    if (!res.success) { showToast(res.error || 'Could not load the squad', 'error'); return; }
    if (!res.candidates.length) {
      showToast('Add players linked to their app accounts to this match first.', 'info', 4000, { title: 'No one to transfer to' });
      return;
    }
    setTransferCandidates(res.candidates);
    setTransferPrompt(true);
  };

  const doTransfer = (cand) => {
    Alert.alert('Transfer scoring?', `Hand scoring of this match to ${cand.name}? You will no longer be able to score it.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Transfer', style: 'destructive', onPress: async () => {
        setTransferPrompt(false);
        const r = await legendsApi.transferScorer(matchData.id, cand.userId);
        if (r.success) {
          showToast(`${cand.name} can now score this match from their My Matches.`, 'success', 3200, { title: 'Scorer transferred' });
          navigation.goBack();
        } else {
          showToast(r.error || 'Please try again', 'error', 4000, { title: 'Transfer failed' });
        }
      } },
    ]);
  };

  // ── PICKER CONFIRMATION ───────────────────────────────────────────────────
  // Tapping a name arms it; these commit it. Closing a picker always disarms, so
  // a pick can never carry over into the next prompt.
  const closeBatterPicker = () => { setShowPlayerModal(false); setNewBatterFor('striker'); setPendingBatter(null); };
  const closeBowlerPicker = () => { setShowBowlerModal(false); setPendingBowler(null); };

  const confirmBatter = () => {
    const p = pendingBatter;
    if (!p) return;
    haptic.tick();
    // Place the new batter in the dismissed slot, then apply any deferred
    // end-of-over swap — computed on locals and set once, so chained setState
    // calls can't clobber each other (which used to drop the not-out batter and
    // keep the dismissed one).
    let ns = striker, nn = nonStriker;
    if (newBatterFor === 'nonstriker') nn = p; else ns = p;
    if (pendingCreaseSwap) { const t = ns; ns = nn; nn = t; setPendingCreaseSwap(false); }
    setStriker(ns); setNonStriker(nn);
    // A new batter on the crease starts a fresh partnership.
    setPnrStartRuns(currentScore.runs); setPnrBalls(0);
    // Coming back from retired hurt → they're no longer waiting in the wings.
    setRetiredBatters((prev) => prev.filter((r) => r.id !== p.id));
    closeBatterPicker();
  };

  // ── RUN OUT — open the flow. Starts from what was BOWLED and how many runs were
  // completed, because those decide everything after them: whether the ball counts,
  // whether the free hit survives, and what goes on the board. The old flow asked
  // only "which batter?" and "which fielder?", so every run out was silently scored
  // as a legal dot ball — runs run before the wicket vanished, and a run out on a
  // wide or no ball stole a delivery from the over.
  const openRunOut = () => {
    haptic.tick();
    setRunOutDraft({ delivery: DELIVERY.LEGAL, runs: 0, runsType: RUNS.BAT, outSlot: END.STRIKER, end: END.STRIKER });
    setRunOutDeliveryPrompt(true);
  };
  const patchRunOut = (patch) => setRunOutDraft((d) => ({ ...(d || {}), ...patch }));

  // Committed from the last sheet (the fielder), with every answer gathered.
  const commitRunOut = (fielderName) => {
    const d = runOutDraft;
    setRunOutFielderPrompt(false);
    setRunOutDraft(null);
    // No fielder named → nothing to credit, so the direct-hit answer is moot.
    const directHit = fielderName ? runOutDirectHit : null;
    setRunOutDirectHit(false);
    if (!d) return;
    handleScore('out', d.runs, 'runout', d.outSlot, fielderName, null, false, { ...d, directHit });
  };

  const commitDrop = (runs) => {
    const d = dropDraft;
    setDropRunsPrompt(false);
    setDropDraft(null);
    if (!d) return;
    // An ordinary delivery in every other respect — the drop rides along on it.
    handleScore(runs, 0, 'bowled', 'striker', null, null, false, null, d);
  };

  // Would this delivery close the over? Only a legal one can, and only as the 6th —
  // which is what decides whether the batters change ends on top of the run out.
  const runOutClosesOver = (d) => (d?.delivery === DELIVERY.LEGAL) && currentScore.balls === 5;

  // Who faces the next ball if the wicket falls at `end` — shown on the end sheet
  // so the scorer confirms the consequence, not the jargon.
  const strikeAfterRunOut = (d, end) => {
    if (!d) return '';
    const e = resolveEnds({ outSlot: d.outSlot, dismissalEnd: end, overComplete: runOutClosesOver(d) });
    const survivor = d.outSlot === END.NONSTRIKER ? striker : nonStriker;
    return e.nextStrikerIs === 'survivor' ? `${survivor?.name || 'Not-out batter'} on strike` : 'New batter on strike';
  };

  // ── CAUGHT — arm a catcher, then commit. The scorecard line the pick will write,
  // so the confirm button can show what actually goes in the book.
  const armCatcher = (pick) => { haptic.tick(); setPendingCatcher(pick); };
  const catchNotation = (pick) => (
    pick.kind === 'cb'
      ? `c & b ${currentBowler?.name || 'bowler'}`
      : `c ${pick.name} b ${currentBowler?.name || 'bowler'}`
  );
  const commitCatch = () => {
    const pick = pendingCatcher;
    if (!pick) return;
    setCatchPrompt(false);
    setPendingCatcher(null);
    handleScore('out', 0, 'caught', 'striker', pick.name);
  };

  // Put the other batter on strike. Only a correction — every normal change of ends
  // is applied by the ball itself — so it's deliberately not tied to a delivery: it
  // just re-seats the crease, which the crease effect persists like any other change.
  const canSwapStrike = scoringReady && !matchComplete && !!striker && !!nonStriker;
  const swapStrike = () => {
    if (!canSwapStrike) return;
    haptic.tick();
    setMorePrompt(false);
    setStriker(nonStriker);
    setNonStriker(striker);
    showToast(`${nonStriker.name} on strike`, 'info', 1800);
  };

  // Long-press on any run button. Discoverability is the weak point of a
  // long-press, so More Options carries the same entry.
  const openOtherRuns = () => { haptic.tick(); setRunsPrompt(true); };

  // Leave the between-overs break and go pick the next bowler. Also what the
  // hardware back button does, so the sheet can't trap the scorer.
  const startNextOver = () => {
    haptic.tick();
    setOverComplete(null);
    setShowBowlerModal(true);
  };

  const confirmBowler = () => {
    const p = pendingBowler;
    if (!p) return;
    haptic.tick();
    setCurrentBowler(p);
    setMustPickBowler(false);
    closeBowlerPicker();
  };

  // Ball display in over tracker
  const renderBallDot = (b, i, isLast = false) => {
    const CKdot = cricketColors(DS);
    let bg = DS.surfaceHighest;
    let color = DS.textPrimary;
    let label = b;
    const str = String(b).toLowerCase();

    if (str === '·') label = '0';

    // A wicket wins the colour even when it rode in on an extra ('WD+W', '3nb+W') —
    // it's the one thing on the strip you must never miss.
    if (isWicketChip(b)) { bg = DS.wicketBg; color = DS.wicketText; } // Wickets
    else if (str.includes('wd') || str.includes('nb')) { bg = DS.tintDanger; color = DS.coral; } // Wides, NBs
    else if (str.includes('b')) { bg = DS.surfaceHigh; color = DS.textVariant; } // Byes / Leg Byes
    // Fours and sixes take their colour from the cricket palette, not from brand
    // tokens picked by hand — a four was DS.blue here, a colour the brand retired
    // and which sunlight mode renders as black. The tint carries the emphasis,
    // the text carries the meaning, and both follow the mode.
    // Wash and ink both from the cricket palette now. They used the brand's
    // green tint, which was fine while a four and a six were both green and
    // wrong the moment a four turned blue.
    else if (str.includes('4')) { bg = CKdot.fourBg; color = CKdot.four; } // Fours
    else if (str.includes('6')) { bg = CKdot.sixBg; color = CKdot.six; } // Sixes
    else if (label === '0') { bg = DS.surfaceHighest; color = DS.textMuted; } // Dots
    else { bg = DS.surfaceHigh; color = DS.textPrimary; } // Normal runs

    // A wicket on an extra makes for the longest chip on the strip ('3wd+W'), so
    // the type shrinks to fit rather than clipping inside the 32pt dot.
    const len = String(label).length;
    const fs = len >= 5 ? 9 : len === 4 ? 10 : len === 3 ? 12 : 14;

    // The just-recorded ball is ringed + scaled up a touch, so a tap lands with
    // clear confirmation of what went in.
    return (
      <View key={i} style={[styles.overBall, { backgroundColor: bg }, isLast && [styles.overBallLast, { borderColor: color }]]}>
        <Text numberOfLines={1} maxFontSizeMultiplier={CAP.fixed} style={[styles.overBallText, { color, fontSize: fs }]}>{label}</Text>
      </View>);
  };

  // Between overs (the over just ended, the next ball isn't bowled yet) keep the
  // finished over on screen so its final ball — and what an undo would remove —
  // stays visible instead of a blank strip.
  const betweenOvers = currentOver.length === 0 && lastOverBalls.length > 0 && mustPickBowler;
  const displayOver = betweenOvers ? lastOverBalls : currentOver;

  // Fill remaining balls as empty dots
  const filledOver = [...displayOver];
  while (filledOver.length < 6) filledOver.push(null);

  // The last delivery shown — on the UNDO button so it doubles as "what you just
  // recorded / what undo will remove". Uses the displayed over, so between overs
  // it names the finished over's last ball rather than going blank.
  const lastBall = displayOver.length
    ? (String(displayOver[displayOver.length - 1]) === '·' ? '0' : String(displayOver[displayOver.length - 1]))
    : null;

  // Short Run — only when the LAST ball was runs the batters RAN (2 or 3; the 4/6
  // buttons are boundaries, not run, so they're excluded) and hasn't already been
  // docked. One short run per ball. Awarded = attempted − 1.
  const lastChip = currentOver.length ? String(currentOver[currentOver.length - 1]) : null;
  const shortRunAttempt = (lastChip === '2' || lastChip === '3') ? parseInt(lastChip, 10) : 0;
  const shortRunEligible = scoringReady && !matchComplete && !lastBallShort && shortRunAttempt >= 2;

  const overRunsSoFar = runsInOver(displayOver);

  // Real bowler figures: Overs - Maidens - Runs - Wickets (O-M-R-W).
  const figFor = (id) => {
    const b = bowlStats[id] || { balls: 0, runs: 0, wickets: 0, maidens: 0 };
    // Economy trails the O-M-R-W, so every place that shows a bowler's figures
    // (crease panel, previous bowler, over-complete sheet) gets it for free.
    const econ = b.balls ? (b.runs / (b.balls / 6)).toFixed(2) : null;
    return `${Math.floor(b.balls / 6)}.${b.balls % 6} - ${b.maidens} - ${b.runs} - ${b.wickets}${econ ? ` · ${econ}` : ''}`;
  };
  const bowlerStats = currentBowler ? figFor(currentBowler.id) : '—';

  // Who bowled the previous over — shown, quieter, under the current bowler.
  const prevBowler = lastOverBowlerId && lastOverBowlerId !== currentBowler?.id
    ? bowlingXI.find((p) => p.id === lastOverBowlerId)
    : null;

  // The keeper for the fielding side, used by "caught behind". A scorer pick wins;
  // otherwise take the XI's keeper — but only when it's unambiguous (a squad with
  // two keepers in it can't say which one has the gloves on today).
  const keeper = (() => {
    if (keeperId) return bowlingXI.find((p) => p.id === keeperId) || null;
    // Named at the toss — an explicit answer, so it works even for a squad
    // carrying two keepers by role, which the fallback below has to give up on.
    // Per team, because the second innings swaps who is in the field.
    const named = tossKeepers.current[bowlingTeamId];
    if (named) { const p = bowlingXI.find((x) => x.id === named); if (p) return p; }
    const wks = bowlingXI.filter((p) => isKeeperRole(p.role));
    return wks.length === 1 ? wks[0] : null;
  })();

  // The gloves changing hands mid-innings is ordinary cricket — the keeper gets
  // hit, or takes the ball for a few overs. Scoring already remembered the
  // change for its own use; this also writes it to the match squad, so the
  // scorecard's WK badge follows the game instead of showing whoever was marked
  // at the toss for the rest of the day.
  //
  // Fire-and-forget: a scorer must never be blocked from recording a wicket
  // because a badge didn't save.
  const pickKeeper = useCallback((playerId) => {
    setKeeperId(playerId);
    if (matchData?.id && bowlingTeamId) {
      legendsApi.setMatchKeeper(matchData.id, { teamId: bowlingTeamId, playerId }).catch(() => {});
    }
  }, [matchData?.id, bowlingTeamId]);

  // Everything the render pieces in ./scoring read: state, setters, handlers,
  // styles. Built after the last of them is declared and before the first
  // early return, so each piece sees exactly what its JSX saw when it lived here.
  const view = landscape ? landscapeStyles(styles, setup, insets) : { styles, setup };
  const sc = {
    DS, END_REASONS, addFromSquad, applyShortRun, armCatcher, ballsBowled, ballsLeft, batStats,
    battingTeamName, battingXI, betweenOvers, biEnabled, biPaused, bowlerLastOver, bowlerOvers, bowlerStats,
    bowlingTeamName, bowlingXI, canChangeBowler, canSwapStrike, canUndo, catchNotation,
    catchPrompt, closeBatterPicker, closeBowlerPicker, commitCatch, commitDrop, commitRunOut, confirmBatter,
    confirmBowler, crr, currentBowler, currentScore, displayOver, doTransfer, dropDifficultyPrompt,
    dropDraft, dropFielderPrompt, dropRunsPrompt, endAsTie, endOnPar, endPrompt, exitDragY, exitPan,
    extraPrompt, figFor, filledOver, finishInnings, freeHit, getAvailableBatsmen, handleScore, inningsBreak,
    inningsLabel, isDark, isInnings2, keeper, keeperFor, keeperPrompt, lastBall, lastOverBowlerId, lastShot,
    levelPrompt, matchComplete, matchData, matchOvers, matchResult, maxOversPerBowler, morePrompt,
    mustPickBowler, mvp, navigation, need, newBatterFor, nonStriker, openOtherRuns, openRain, openRunOut,
    openSquadAdd, openTransferScorer, overComplete, overRunsSoFar, overScrollRef, overStr, patchRunOut,
    penaltyDeliveryPrompt, penaltyPrompt, pendingBatter, pendingBowler, pendingCatcher, pendingEndReason,
    pendingRetireKind, pendingShot, pickKeeper, pnrBalls, pnrStartRuns, prevBowler, projected, rainBusy,
    rainOpen, rainOvers, rainTarget, renderBallDot, retireBatsman, retireOut, retiredBatters,
    retiredKindPrompt, retiredPrompt, retiredSlot, retryLastBall, revision, roster, rrr,
    runOutDeliveryPrompt, runOutDirectHit, runOutDraft, runOutEndPrompt, runOutFielderPrompt, runOutPrompt,
    runsPrompt, saveRain, saving, scoringReady, setBiPaused, setCatchPrompt, setCurrentBowler,
    setDropDifficultyPrompt, setDropDraft, setDropFielderPrompt, setDropRunsPrompt, setEndPrompt,
    setExtraPrompt, setKeeperPrompt, setLevelPrompt, setMorePrompt, setMustPickBowler, setNonStriker,
    setOverComplete, setPenaltyDeliveryPrompt, setPenaltyPrompt, setPendingBatter, setPendingBowler,
    setPendingCatcher, setPendingEndReason, setPendingRetireKind, setPendingShot, setRainOpen, setRainOvers,
    setRainTarget, setRetiredKindPrompt, setRetiredPrompt, setRetiredSlot, setRunOutDeliveryPrompt,
    setRunOutDirectHit, setRunOutDraft, setRunOutEndPrompt, setRunOutFielderPrompt, setRunOutPrompt,
    setRunsPrompt, setScoringReady, setSetupSelecting, setShortRunPrompt, setShowBowlerModal,
    setShowExitModal, setShowSettings, setSquadAddFor, setStreamOpen, setStriker, setStumpDeliveryPrompt,
    setTransferPrompt, setWicketPrompt, setupSelecting, shareScore, shortRunAttempt, shortRunEligible,
    shortRunPrompt, showBowlerModal, showExitModal, showPlayerModal, showSettings, squadAddFor, srOf,
    startNextOver, startSuperOver, strikeAfterRunOut, striker, stumpDeliveryPrompt, stumpExtra,
    sunOn, superOver, swapStrike, syncState, target, teamCodes, toggleSunlight, totalOvers,
    transferCandidates, transferPrompt, undoLastBall, undoing, wicketPrompt,
    landscape, toggleOrientation,
    // Portrait styles, or landscape's adjustments layered over them.
    styles: view.styles, setup: view.setup,
  };

  // ── INNINGS BREAK ─────────────────────────────────────────────
  // The first innings used to end straight into "SELECT PLAYERS" for the second,
  // which skips past the thing everyone wants at the interval (what just
  // happened) and offers no way to change scorer. Both sides taking a half each
  // is the normal arrangement in local cricket; a dedicated scorer simply taps
  // Continue and carries on.
  if (inningsBreak) {
    return (
      <>
      <InningsBreakScreen
        data={inningsBreak}
        matchId={matchData?.id}
        venue={matchData?.venue}
        onRevise={inningsBreak.superOver ? undefined : openRain}
        onContinue={() => setInningsBreak(null)}
        onResumeFirst={resumeFirstInnings}
        onHandedOver={(name) => {
          setInningsBreak(null);
          // The book is theirs now — every scoring write from this device would
          // be rejected by assertScorer, so don't pretend otherwise.
          showToast(`${name} is now scoring this match. They'll pick the openers for the second innings.`, 'success', 3600, { title: 'Scoring handed over' });
          navigation.goBack();
        }}
      />
      <RainSheet sc={sc} />
      <StreamSheet visible={streamOpen} matchId={matchData?.id} onClose={() => setStreamOpen(false)} />
      </>
    );
  }

  // ── PRE-SCORING SETUP SCREEN ──────────────────────────────────
  if (!scoringReady) {
    const canStart = striker && nonStriker && currentBowler;

    
    return (
      <SetupScreen sc={{ ...sc, canStart }} />
    );

  }

  return (
    <View style={styles.root}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />

      {landscape ? (
        // Two columns: what the scorer reads on the left, what they tap on the right.
        // Each scrolls only if it must (the largest text sizes); the run pad
        // still flexes to fill the right column.
        <View style={[styles.root, styles.landRoot]}>
          <ScrollView style={styles.landLeft} contentContainerStyle={[styles.landScroll, { paddingBottom: insets.bottom + 8 }]}
            showsVerticalScrollIndicator={false}>
            <Scoreboard sc={sc} />
            <CreasePanel sc={sc} />
          </ScrollView>
          <ScrollView style={styles.landRight}
            contentContainerStyle={[styles.landScroll, { paddingTop: 8 + insets.top, paddingRight: insets.right, paddingBottom: insets.bottom }]}
            showsVerticalScrollIndicator={false}>
            <ScoringControls sc={sc} />
          </ScrollView>
        </View>
      ) : (
        <>
          <Scoreboard sc={sc} />

          <ScoringBody sc={sc} />
        </>
      )}

      <ExitSheet sc={sc} />

      <BatterPicker sc={sc} />

      <BowlerPicker sc={sc} />

      <OverCompleteSheet sc={sc} />

      <SquadAddSheet sc={sc} />

      <OtherRunsSheet sc={sc} />

      <ExtraRunsSheet sc={sc} />

      <WicketTypeSheet sc={sc} />

      <StumpedSheet sc={sc} />

      <PenaltySheets sc={sc} />

      <RunOutSheets sc={sc} />

      <DroppedCatchSheets sc={sc} />

      <RetiredSheets sc={sc} />

      <CatchSheets sc={sc} />

      <MoreOptionsSheet sc={sc} />

      <ShortRunSheet sc={sc} />

      <SettingsSheets sc={sc} />

      {/* ── Scores level: Super Over, tie, or it was a mis-tap ── */}
      <RainSheet sc={sc} />
      <StreamSheet visible={streamOpen} matchId={matchData?.id} onClose={() => setStreamOpen(false)} />

      <LevelSheet sc={sc} />

      {/* Post-match awards (MVP) — shown to the scorer, then → Home feed */}
      <MatchAwardsModal
        visible={showAwards}
        loading={awardsLoading}
        awards={awards}
        result={matchResult}
        onClose={closeAwards}
      />

      {/* ── Ball Intelligence: "where did it go?" ────────────────────────────
          Waits its turn rather than stacking. After a wicket the scorer must
          pick the new batter, and after the sixth ball a new bowler — those
          block play and this does not, so it holds until they are answered and
          the delivery is fully dealt with. The captured shot is queued, not
          awaited: nothing on this screen blocks on it landing. */}
      <BallIntelligenceSheet
        visible={
          !!pendingShot && !showPlayerModal && !showBowlerModal
          && !matchComplete && !showExitModal
        }
        ball={pendingShot}
        batterName={pendingShot?.batterName}
        hand={pendingShot?.hand || 'right'}
        initialShot={pendingShot?.captured || null}
        onCapture={(shot) => {
          if (!pendingShot || !matchData?.id) return;
          enqueueShot(matchData.id, {
            clientEventId: pendingShot.clientEventId,
            shotAngle: shot.angle,
            shotDistance: shot.distance,
            shotType: shot.shotType,
            connectionType: shot.connectionType,
            lofted: shot.lofted,
            selectedShotRank: shot.selectedShotRank,
            rankingEngineVersion: shot.rankingEngineVersion,
          });
          // Remember what was recorded so reopening this delivery via SHOT shows
          // the existing pick instead of a blank wheel. Matched on clientEventId
          // so a capture can never write itself onto a different delivery.
          setLastShot((s) => (s && s.clientEventId === pendingShot.clientEventId
            ? { ...s, captured: shot } : s));
        }}
        onClose={() => setPendingShot(null)}
      />
    </View>);

}
