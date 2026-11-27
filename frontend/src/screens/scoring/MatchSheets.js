// Match-level sheets: more options, settings, transfer scorer, end reason, and scores level.
//
// Split out of ScoringScreen.js with no change in behaviour: the JSX is as it
// was, and every value it reads comes from the screen's `sc` object (state,
// setters, handlers, styles). The screen still owns all of it.
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SheetModal } from '../../components/SheetModal';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { type as typeScale } from '../../theme/tokens';

export function MoreOptionsSheet({ sc }) {
  const {
    DS, canChangeBowler, canSwapStrike, keeper, keeperFor, morePrompt, nonStriker, saving, scoringReady,
    setDropFielderPrompt, setKeeperPrompt, setMorePrompt, setMustPickBowler, setPenaltyPrompt,
    setRetiredPrompt, setRunsPrompt, setShortRunPrompt, setShowBowlerModal, shortRunAttempt,
    shortRunEligible, styles, swapStrike,
  } = sc;
  return (
    <>
      {/* ── MORE OPTIONS sheet — in-play secondary actions ── */}
      <SheetModal visible={morePrompt} transparent animationType="slide" onRequestClose={() => setMorePrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>More Options</Text>

            {/* Change bowler — only while an over is in progress (the next-over flow
                picks the bowler once 6 legal balls are done). */}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.settingRow, !canChangeBowler && { opacity: 0.4 }]}
              disabled={!canChangeBowler}
              onPress={() => { setMorePrompt(false); setMustPickBowler(false); setShowBowlerModal(true); }}>
              <Icon name="sync" size={20} color={DS.lime} />
              <Text style={styles.settingText}>Change bowler</Text>
              <Icon name="chevron-right" size={18} color={DS.textMuted} />
            </TouchableOpacity>

            {/* Change keeper — beside Change bowler, because it is the same kind
                of thing: who is doing a job right now. The keeper gets hit, or
                takes the ball for a few overs, and until this there was no way
                to say so except by taking a catch. */}
            <TouchableOpacity accessibilityRole="button"
              style={styles.settingRow}
              onPress={() => { setMorePrompt(false); keeperFor.current = 'change'; setKeeperPrompt(true); }}>
              <Icon name="hand-back-left" size={20} color={DS.lime} />
              <View style={{ flex: 1 }}>
                <Text style={styles.settingTextNoFlex}>Change keeper</Text>
                <Text style={styles.settingHint}>{keeper ? keeper.name : 'nobody named yet'}</Text>
              </View>
            </TouchableOpacity>
            {/* Swap strike — the manual correction for the ends. The ends normally
                look after themselves (odd runs, end of over, a run out), but nothing
                else can fix a mix-up the scorer only spots a ball later, or the rare
                case both batters end up at the same end. Reversible in one tap, so
                it commits straight away. */}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.settingRow, !canSwapStrike && { opacity: 0.4 }]}
              disabled={!canSwapStrike}
              onPress={swapStrike}>
              <Icon name="swap-horizontal" size={20} color={DS.lime} />
              <Text style={styles.settingText}>Swap strike</Text>
              <Text style={styles.settingHint} numberOfLines={1}>
                {canSwapStrike ? `${nonStriker.name} faces` : 'both batters needed'}
              </Text>
              <Icon name="chevron-right" size={18} color={DS.textMuted} />
            </TouchableOpacity>
            {/* Short run — only lit when the last ball was 2 or 3 runs run. */}
            <TouchableOpacity accessibilityRole="button"
              // Greyed while a delivery is in flight too, so the guard in
              // applyShortRun is something the scorer can SEE rather than a tap
              // that does nothing.
              style={[styles.settingRow, (!shortRunEligible || saving) && { opacity: 0.4 }]}
              disabled={!shortRunEligible || saving}
              onPress={() => { setMorePrompt(false); setShortRunPrompt(true); }}>
              <Icon name="call-split" size={20} color={DS.coral} />
              <Text style={styles.settingText}>Short run</Text>
              <Text style={styles.settingHint}>
                {shortRunEligible ? `${shortRunAttempt} → ${shortRunAttempt - 1}` : 'last ball 2 or 3'}
              </Text>
              <Icon name="chevron-right" size={18} color={DS.textMuted} />
            </TouchableOpacity>
            {/* Dropped catch — not a wicket, so it can't go on the wicket pad, and
                not an extra. It scores nothing; it's recorded so the commentary
                can say why the batter is still in. Ends by asking the runs,
                which commits the delivery. */}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.settingRow, !scoringReady && { opacity: 0.4 }]}
              disabled={!scoringReady}
              onPress={() => { setMorePrompt(false); setDropFielderPrompt(true); }}>
              <Icon name="hand-back-left-outline" size={20} color={DS.coral} />
              <Text style={styles.settingText}>Dropped catch</Text>
              <Text style={styles.settingHint}>chance put down</Text>
              <Icon name="chevron-right" size={18} color={DS.textMuted} />
            </TouchableOpacity>
            {/* Other runs — 5 off the bat, 7, anything the pad can't express.
                Also reachable by long-pressing any run button. */}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.settingRow, !scoringReady && { opacity: 0.4 }]}
              disabled={!scoringReady}
              onPress={() => { setMorePrompt(false); setRunsPrompt(true); }}>
              <Icon name="numeric" size={20} color={DS.lime} />
              <Text style={styles.settingText}>Other runs</Text>
              <Text style={styles.settingHint}>5, 7 · overthrows</Text>
              <Icon name="chevron-right" size={18} color={DS.textMuted} />
            </TouchableOpacity>
            {/* Penalty 5 — a team award (helmet hit etc.), not a delivery. Rare
                enough that it lives here rather than in the extras row. */}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.settingRow, !scoringReady && { opacity: 0.4 }]}
              disabled={!scoringReady}
              onPress={() => { setMorePrompt(false); setPenaltyPrompt(true); }}>
              <Icon name="alert-octagon-outline" size={20} color={DS.coral} />
              <Text style={styles.settingText}>Penalty 5 runs</Text>
              <Text style={styles.settingHint}>team award</Text>
              <Icon name="chevron-right" size={18} color={DS.textMuted} />
            </TouchableOpacity>
            {/* Retire a batsman (hurt → can return, or out → counts as a wicket). */}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.settingRow, !scoringReady && { opacity: 0.4 }]}
              disabled={!scoringReady}
              onPress={() => { setMorePrompt(false); setRetiredPrompt(true); }}>
              <Icon name="bandage" size={20} color={DS.blue} />
              <Text style={styles.settingText}>Retire batsman</Text>
              <Icon name="chevron-right" size={18} color={DS.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setMorePrompt(false)}>
              <Text style={styles.modalCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}

export function SettingsSheets({ sc }) {
  const {
    DS, END_REASONS, doTransfer, endPrompt, finishInnings, isInnings2, matchComplete, openRain,
    openTransferScorer, pendingEndReason, revision, setEndPrompt, setPendingEndReason, setShowSettings,
    setStreamOpen, setTransferPrompt, shareScore, showSettings, styles, sunOn, superOver, target,
    toggleSunlight, totalOvers, transferCandidates, transferPrompt,
  } = sc;
  return (
    <>
      {/* ── MATCH SETTINGS sheet (⚙) — End Innings/Match lives here ── */}
      <SheetModal visible={showSettings} transparent animationType="slide" onRequestClose={() => setShowSettings(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Match Settings</Text>

            {/* Sunlight mode lives HERE rather than in app settings, because it
                is a scoring decision, not a preference: you turn it on when you
                walk out into the sun and off when you come in. Putting it three
                screens away in a profile would mean nobody uses it at the only
                moment it helps. It is a real third theme, not a brightness
                slider — pure black on white, no greys, boundaries as filled
                blocks. */}
            <TouchableOpacity
              style={styles.settingRow}
              onPress={toggleSunlight}
              accessibilityRole="switch"
              accessibilityLabel="Sunlight mode, scoring screen only"
              accessibilityState={{ checked: sunOn }}
            >
              <Icon name={sunOn ? 'white-balance-sunny' : 'weather-sunny'}
                size={20} color={sunOn ? DS.lime : DS.textPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.settingTextNoFlex}>Sunlight mode</Text>
                <Text style={styles.settingHint}>
                  {sunOn
                    ? 'On — this screen only, rest of the app unchanged'
                    : 'Max contrast for scoring outdoors'}
                </Text>
              </View>
              <View style={[styles.sunPill, sunOn && styles.sunPillOn]}>
                <Text style={[styles.sunPillText, sunOn && styles.sunPillTextOn]}>
                  {sunOn ? 'ON' : 'OFF'}
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity accessibilityRole="button" style={styles.settingRow} onPress={() => { setShowSettings(false); shareScore(); }}>
              <Icon name="share-variant" size={20} color={DS.textPrimary} />
              <Text style={styles.settingText}>Share score</Text>
              <Icon name="chevron-right" size={18} color={DS.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.settingRow} onPress={() => { setShowSettings(false); setStreamOpen(true); }}>
              <Icon name="access-point" size={20} color={DS.coral} />
              <View style={{ flex: 1 }}>
                <Text style={styles.settingTextNoFlex}>Live stream</Text>
                <Text style={styles.settingHint}>Add your stream link · score overlay for OBS</Text>
              </View>
              <Icon name="chevron-right" size={18} color={DS.textMuted} />
            </TouchableOpacity>
            {!matchComplete && !superOver && (
              <TouchableOpacity accessibilityRole="button" style={styles.settingRow} onPress={() => { setShowSettings(false); openRain(); }}>
                <Icon name="weather-pouring" size={20} color={DS.blue} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTextNoFlex}>Rain: overs lost</Text>
                  <Text style={styles.settingHint}>
                    {isInnings2
                      ? (revision.revisedBy ? `Target ${target} from ${totalOvers} over${totalOvers === 1 ? '' : 's'} (${revision.revisedBy})` : 'Cut overs — target worked out with D/L')
                      : (revision.oversLimit ? `Cut to ${totalOvers} over${totalOvers === 1 ? '' : 's'}` : 'Cut this innings short')}
                  </Text>
                </View>
                <Icon name="chevron-right" size={18} color={DS.textMuted} />
              </TouchableOpacity>
            )}
            {!matchComplete && (
              <TouchableOpacity accessibilityRole="button" style={styles.settingRow} onPress={() => { setShowSettings(false); openTransferScorer(); }}>
                <Icon name="account-switch" size={20} color={DS.blue} />
                <Text style={styles.settingText}>Transfer scorer</Text>
                <Icon name="chevron-right" size={18} color={DS.textMuted} />
              </TouchableOpacity>
            )}
            {!matchComplete && (
              <TouchableOpacity accessibilityRole="button" style={styles.settingRow} onPress={() => { setShowSettings(false); setEndPrompt(true); }}>
                <Icon name="flag-checkered" size={20} color={DS.wicketText} />
                <Text style={[styles.settingText, { color: DS.wicketText }]}>
                  {isInnings2 ? 'End match' : 'End innings'}
                </Text>
                <Icon name="chevron-right" size={18} color={DS.textMuted} />
              </TouchableOpacity>
            )}
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setShowSettings(false)}>
              <Text style={styles.modalCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>

      {/* ── TRANSFER SCORER — hand scoring to another registered squad member ── */}
      <SheetModal visible={transferPrompt} transparent animationType="slide" onRequestClose={() => setTransferPrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Transfer Scorer</Text>
            <Text style={styles.modalSub}>They'll be able to resume &amp; score from their My Matches</Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {transferCandidates.map((cand) => (
                <TouchableOpacity accessibilityRole="button" key={cand.userId} style={styles.playerOption} onPress={() => doTransfer(cand)}>
                  <View style={[styles.playerAvatar, { backgroundColor: DS.blue + '33' }]}>
                    <Text style={[styles.playerInitial, { color: DS.blue }]}>{(cand.name || '?').charAt(0).toUpperCase()}</Text>
                  </View>
                  <Text numberOfLines={1} style={[styles.playerName, { flex: 1 }]}>{cand.name}</Text>
                  <Icon name="account-switch" size={18} color={DS.blue} />
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setTransferPrompt(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>

      {/* ── END REASON picker — confirm why the innings/match is ending ── */}
      <SheetModal visible={endPrompt} transparent animationType="slide" onRequestClose={() => setEndPrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{isInnings2 ? 'End Match' : 'End Innings'} — reason</Text>
            <Text style={styles.modalSub}>
              {isInnings2
                ? 'Tap a reason, then confirm. This completes the match — it can\'t be undone.'
                : 'Tap a reason, then confirm. This closes the innings — it can\'t be undone.'}
            </Text>
            {(isInnings2 ? END_REASONS.match : END_REASONS.innings).map((reason) => {
              const picked = pendingEndReason === reason;
              return (
              <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(picked) }} key={reason} style={[styles.settingRow, picked && styles.settingRowPickedDanger]}
                onPress={() => setPendingEndReason(reason)}>
                <Icon name="flag-outline" size={18} color={DS.coral} />
                <Text style={[styles.settingText, { flex: 1 }, picked && { color: DS.coral }]}>{reason}</Text>
                <Icon
                  name={picked ? 'check-circle' : 'checkbox-blank-circle-outline'}
                  size={18}
                  color={picked ? DS.coral : DS.textMuted} />
              </TouchableOpacity>);
            })}
            {/* Nothing happens until this is pressed — finishInnings() creates the
                second innings (or completes the match) and there's no way back. */}
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: !pendingEndReason }}
              accessibilityHint={pendingEndReason ? undefined : 'Pick a reason above first'}
              style={[styles.confirmBtn, pendingEndReason ? styles.confirmBtnDanger : styles.confirmBtnOff]}
              disabled={!pendingEndReason}
              onPress={() => {
                const reason = pendingEndReason;
                setEndPrompt(false);
                finishInnings(reason);
              }}>
              <Text style={[styles.confirmBtnText, !pendingEndReason && styles.confirmBtnTextOff, pendingEndReason && { color: DS.onBlue }]}>
                {pendingEndReason
                  ? `${isInnings2 ? 'End match' : 'End innings'} · ${pendingEndReason}`
                  : 'Pick a reason'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setEndPrompt(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}

export function LevelSheet({ sc }) {
  const {
    DS, battingTeamName, bowlingTeamName, endAsTie, levelPrompt, setLevelPrompt, startSuperOver, styles,
    superOver, target, undoLastBall,
  } = sc;
  return (
    <>
      <SheetModal visible={!!levelPrompt} transparent animationType="slide" onRequestClose={() => {}}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{superOver ? 'Super Over level too' : 'Scores level'}</Text>
            <Text style={[styles.modalSub, { fontSize: typeScale.footnote.fontSize }]}>
              {superOver
                ? `Both sides made ${target - 1} in the Super Over. Play another, or end it as a tie.`
                : `${battingTeamName} finished on ${target - 1}, the same as ${bowlingTeamName}. Decide it with a Super Over — one over each, two wickets — or end it as a tie.`}
            </Text>
            <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: DS.lime }]} onPress={startSuperOver}
              accessibilityRole="button">
              <Text style={[styles.confirmBtnText, { color: DS.onLime }]}>
                {superOver ? 'Play another Super Over' : 'Play a Super Over'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: DS.surfaceHighest, marginTop: 10 }]} onPress={endAsTie}
              accessibilityRole="button">
              <Text style={[styles.confirmBtnText, { color: DS.textPrimary }]}>End as a tie</Text>
            </TouchableOpacity>
            {/* The last ball was wrong — take it back and carry on scoring. */}
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => { setLevelPrompt(null); undoLastBall(); }}>
              <Text style={styles.modalCloseText}>Undo last ball</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}
