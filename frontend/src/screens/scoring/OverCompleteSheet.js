// The between-overs break.
//
// Split out of ScoringScreen.js with no change in behaviour: the JSX is as it
// was, and every value it reads comes from the screen's `sc` object (state,
// setters, handlers, styles). The screen still owns all of it.
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SheetModal } from '../../components/SheetModal';
import PlayerAvatar from '../../components/PlayerAvatar';

export function OverCompleteSheet({ sc }) {
  const {
    ballsLeft, batStats, crr, currentScore, figFor, isInnings2, need, nonStriker, overComplete, pendingShot,
    pnrBalls, pnrStartRuns, renderBallDot, rrr, setOverComplete, showPlayerModal, srOf, startNextOver,
    striker, styles, undoLastBall,
  } = sc;
  return (
    <>
      {/* ── OVER COMPLETE — the between-overs break. Sits in front of the bowler
          picker rather than replacing it: the scorer sees what the over cost
          before choosing who bowls next. Suppressed while the New Batsman modal
          is up (a wicket on the last ball opens both). ── */}
      {/* ...and behind the shot sheet. The over summary is about what comes NEXT;
          the shot is about the ball that just happened. Asked the other way round,
          the sixth ball of every over was only asked about after the scorer had
          already picked the next bowler — and the last ball of an innings was
          never asked about at all, because the innings break got there first. */}
      <SheetModal visible={!!overComplete && !showPlayerModal && !pendingShot} transparent animationType="slide"
        onRequestClose={startNextOver}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, styles.ocSheet]}>
            <View style={styles.modalHandle} />

            {/* Body scrolls, buttons below stay pinned — on a short screen the
                cards would otherwise push "Start next over" out of reach. */}
            <ScrollView showsVerticalScrollIndicator={false}>
            <View style={styles.ocHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.ocTitle}>OVER {overComplete?.number} COMPLETE</Text>
                <Text style={styles.ocSub}>
                  <Text style={styles.ocSubNum}>{overComplete?.runs}</Text>
                  {` run${overComplete?.runs === 1 ? '' : 's'}`}
                  {overComplete?.wickets ? ` · ${overComplete.wickets} wicket${overComplete.wickets > 1 ? 's' : ''}` : ''}
                </Text>
              </View>
              {overComplete?.maiden &&
                <View style={styles.ocMaiden}><Text style={styles.ocMaidenText}>MAIDEN</Text></View>}
            </View>

            {/* The over, in the same chips as the live tracker. */}
            <View style={styles.ocBalls}>
              {(overComplete?.balls || []).map((b, i) => renderBallDot(b, i, false))}
            </View>

            {/* Who bowled it — this over's cost, then the full spell. */}
            <View style={styles.ocCard}>
              <View style={styles.ocRow}>
                <PlayerAvatar name={overComplete?.bowlerName || '?'} size={26} />
                <Text style={styles.ocRowName} numberOfLines={1}>{overComplete?.bowlerName || '—'}</Text>
                <Text style={styles.ocRowFig}>{figFor(overComplete?.bowlerId)}</Text>
              </View>
              <Text style={styles.ocRowNote}>
                {overComplete?.bowlerOverRuns} CHARGED THIS OVER · SPELL O-M-R-W
              </Text>
            </View>

            {/* At the crease — ends have already changed, so this is who faces next. */}
            <View style={styles.ocCard}>
              {[striker, nonStriker].filter(Boolean).map((p, i) => {
                const s = batStats[p.id] || { runs: 0, balls: 0 };
                return (
                  <View key={p.id} style={styles.ocRow}>
                    <PlayerAvatar name={p.name} avatarUrl={p.avatarUrl} size={26} />
                    <Text style={[styles.ocRowName, i === 0 && styles.ocRowNameStrike]} numberOfLines={1}>
                      {p.name}{i === 0 ? ' *' : ''}
                    </Text>
                    <Text style={styles.ocRowFig}>
                      {s.runs} <Text style={styles.ocRowFigSub}>({s.balls}){srOf(p.id) ? ` SR ${srOf(p.id)}` : ''}</Text>
                    </Text>
                  </View>
                );
              })}
              <Text style={styles.ocRowNote}>
                PARTNERSHIP {Math.max(0, currentScore.runs - pnrStartRuns)} ({pnrBalls})
              </Text>
            </View>

            {/* Where the match stands — and, in a chase, what's left to do. */}
            <View style={[styles.ocCard, styles.ocStateCard]}>
              <View style={styles.ocRow}>
                <Text style={styles.ocScore}>
                  {currentScore.runs}/{currentScore.wickets}
                  <Text style={styles.ocScoreSub}> ({currentScore.overs}.0)</Text>
                </Text>
                <Text style={styles.ocRowFig}>CRR <Text style={styles.ocRowFigLit}>{crr}</Text></Text>
              </View>
              {isInnings2 &&
                <Text style={styles.ocChase}>
                  Need <Text style={styles.ocChaseLit}>{need}</Text> off <Text style={styles.ocChaseLit}>{ballsLeft}</Text>
                  {rrr ? <Text> · RRR <Text style={styles.ocChaseLit}>{rrr}</Text></Text> : null}
                </Text>}
            </View>
            </ScrollView>

            <TouchableOpacity accessibilityRole="button" style={styles.confirmBtn} onPress={startNextOver}>
              <Text style={styles.confirmBtnText}>Start next over</Text>
            </TouchableOpacity>
            {/* The way out if the last ball was wrong — the over reopens on undo. */}
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose}
              onPress={() => { setOverComplete(null); undoLastBall(); }}>
              <Text style={styles.modalCloseText}>Undo last ball</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}
