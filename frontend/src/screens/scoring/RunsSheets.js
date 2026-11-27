// Runs the pad cannot express: other runs, extras + runs, penalty runs (and helmet hits), short run.
//
// Split out of ScoringScreen.js with no change in behaviour: the JSX is as it
// was, and every value it reads comes from the screen's `sc` object (state,
// setters, handlers, styles). The screen still owns all of it.
import { Text, TouchableOpacity, View } from 'react-native';
import { SheetModal } from '../../components/SheetModal';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

export function OtherRunsSheet({ sc }) {
  const {
    handleScore, runsPrompt, setRunsPrompt, styles,
  } = sc;
  return (
    <>
      {/* ── OTHER RUNS — anything the 0/1/2/3/4/6 pad can't express ── */}
      <SheetModal visible={runsPrompt} transparent animationType="slide" onRequestClose={() => setRunsPrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Runs off the bat</Text>
            <Text style={styles.modalSub}>
              For overthrows and anything else the pad doesn't cover. Scores as a normal delivery.
            </Text>
            <View style={styles.runChipsGrid}>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                <TouchableOpacity accessibilityRole="button" key={n} style={styles.runChipGrid}
                  onPress={() => { setRunsPrompt(false); handleScore(n); }}>
                  <Text style={styles.runChipNum}>{n}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setRunsPrompt(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}

export function ExtraRunsSheet({ sc }) {
  const {
    extraPrompt, handleScore, setExtraPrompt, styles,
  } = sc;
  return (
    <>
      {/* ── EXTRA + RUNS sheet (wide/no-ball/bye/leg-bye + runs run) ── */}
      <SheetModal visible={!!extraPrompt} transparent animationType="slide" onRequestClose={() => setExtraPrompt(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>
              {extraPrompt === 'wide' ? 'Wide' : extraPrompt === 'noball' ? 'No Ball' : extraPrompt === 'bye' ? 'Byes' : 'Leg Byes'} + runs
            </Text>
            <Text style={styles.modalSub}>
              {extraPrompt === 'wide' || extraPrompt === 'noball' ? 'Extra + any runs the batters ran' : 'How many runs were run'}
            </Text>
            <View style={styles.runChips}>
              {/* 3 and 5 were missing: a wide the batters run 3 on, or byes that
                  reach the rope off an overthrow, are both legal and used to be
                  unrecordable. */}
              {(extraPrompt === 'bye' || extraPrompt === 'legbye' ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4, 5]).map((n) => (
                <TouchableOpacity accessibilityRole="button" key={n} style={styles.runChip}
                  onPress={() => { const t = extraPrompt; setExtraPrompt(null); handleScore(t, n); }}>
                  <Text style={styles.runChipNum}>+{n}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setExtraPrompt(null)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}

export function PenaltySheets({ sc }) {
  const {
    DS, battingTeamName, handleScore, penaltyDeliveryPrompt, penaltyPrompt, setPenaltyDeliveryPrompt,
    setPenaltyPrompt, styles,
  } = sc;
  return (
    <>
      {/* ── 5 PENALTY RUNS sheet — reason picker (awarded to the batting side).
          Just Helmet Hit for now; the reason is recorded on the ball. ── */}
      <SheetModal visible={penaltyPrompt} transparent animationType="slide" onRequestClose={() => setPenaltyPrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>5 Penalty Runs</Text>
            <Text style={styles.modalSub}>Added to {battingTeamName || 'the batting team'} · doesn't count as a ball</Text>
            <TouchableOpacity accessibilityRole="button" style={styles.penaltyOption}
              onPress={() => { setPenaltyPrompt(false); setPenaltyDeliveryPrompt(true); }}>
              <Text style={styles.penaltyOptionEmoji}>🪖</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.penaltyOptionLabel}>Helmet Hit</Text>
                <Text style={styles.penaltyOptionSub}>Ball struck a fielding helmet left on the ground</Text>
              </View>
              <Text style={styles.penaltyOptionPlus}>+5</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setPenaltyPrompt(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>

      {/* ── HELMET HIT — off which delivery? The 5 penalty runs are added on top of
          the delivery's own book-keeping (legal/bye/lb count as a ball; wd/nb don't). ── */}
      <SheetModal visible={penaltyDeliveryPrompt} transparent animationType="slide" onRequestClose={() => setPenaltyDeliveryPrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>🪖 Helmet Hit · +5</Text>
            <Text style={styles.modalSub}>Off which delivery? The 5 penalty runs are added on top</Text>
            <View style={styles.wktChips}>
              {[
                ['Legal ball', 0, 'cricket'],
                ['Wide', 'wide', 'arrow-expand-horizontal'],
                ['No ball', 'noball', 'close-circle-outline'],
                ['Bye', 'bye', 'run'],
                ['Leg bye', 'legbye', 'shoe-print'],
              ].map(([label, val, icon]) => (
                <TouchableOpacity accessibilityRole="button" key={label} style={styles.wktChip}
                  onPress={() => {
                    setPenaltyDeliveryPrompt(false);
                    // bye/leg-bye default to 1 run taken; wide/no-ball add their 1;
                    // a legal ball is a dot. The +5 penalty rides along in handleScore.
                    const addRuns = (val === 'bye' || val === 'legbye') ? 1 : 0;
                    handleScore(val, addRuns, 'bowled', 'striker', null, 'Helmet Hit');
                  }}>
                  <Icon name={icon} size={20} color={DS.lime} />
                  <Text style={styles.wktChipText}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setPenaltyDeliveryPrompt(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}

export function ShortRunSheet({ sc }) {
  const {
    DS, applyShortRun, setShortRunPrompt, shortRunAttempt, shortRunPrompt, styles,
  } = sc;
  return (
    <>
      {/* ── SHORT RUN — confirm the accidental short run on the last ball ── */}
      <SheetModal visible={shortRunPrompt} transparent animationType="fade" onRequestClose={() => setShortRunPrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Short Run</Text>
            <Text style={styles.modalSub}>
              One run wasn't grounded. Award {shortRunAttempt - 1} instead of {shortRunAttempt}? The ball still counts and the batters keep their ends.
            </Text>
            <View style={styles.shortRunCalc}>
              <Text style={styles.shortRunCalcNum}>{shortRunAttempt}</Text>
              <Icon name="arrow-right-thin" size={22} color={DS.textMuted} />
              <Text style={[styles.shortRunCalcNum, { color: DS.coral }]}>{shortRunAttempt - 1}</Text>
            </View>
            <View style={styles.yesNoRow}>
              <TouchableOpacity accessibilityRole="button" style={[styles.yesNoBtn, styles.noBtn]} onPress={() => setShortRunPrompt(false)}>
                <Text style={styles.noBtnText}>No</Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" style={[styles.yesNoBtn, styles.yesBtn]}
                onPress={() => { setShortRunPrompt(false); applyShortRun(); }}>
                <Text style={styles.yesBtnText}>Yes, short run</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </SheetModal>
    </>
  );
}
