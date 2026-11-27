// Leaving the match, and choosing players: the new batter, the bowler, and adding a squad player mid-match.
//
// Split out of ScoringScreen.js with no change in behaviour: the JSX is as it
// was, and every value it reads comes from the screen's `sc` object (state,
// setters, handlers, styles). The screen still owns all of it.
import { Animated, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SheetModal } from '../../components/SheetModal';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { roleLabel } from '../../utils/squadOrder';

export function ExitSheet({ sc }) {
  const {
    DS, exitDragY, exitPan, navigation, setShowExitModal, showExitModal, styles,
  } = sc;
  return (
    <>
      <SheetModal visible={showExitModal} transparent animationType="slide" onRequestClose={() => setShowExitModal(false)}>
        <View style={styles.modalOverlay}>
          <Animated.View style={[styles.modalSheet, { transform: [{ translateY: exitDragY }] }]}>
            <View {...exitPan.panHandlers}>
              <View style={styles.modalHandle} />
              <Text style={styles.modalTitle}>Pause / Leave Match?</Text>
            </View>
            <ScrollView>
              {['Raining', 'Break', 'Lunch', 'End of Day', 'Match Abandoned'].map((reason, i) => (
                <TouchableOpacity accessibilityRole="button" key={i} style={styles.playerOption} onPress={() => {
                  setShowExitModal(false);
                  navigation.goBack();
                }}>
                  <Text style={[styles.playerName, { flex: 1, paddingLeft: 10 }]}>{reason}</Text>
                </TouchableOpacity>
              ))}
              <TouchableOpacity accessibilityRole="button" style={[styles.playerOption, { borderTopWidth: 1, borderTopColor: DS.line }]} onPress={() => setShowExitModal(false)}>
                <Icon name="close" size={20} color={DS.textMuted} />
                <Text style={[styles.playerName, { flex: 1, color: DS.textMuted }]}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </Animated.View>
        </View>
      </SheetModal>
    </>
  );
}

export function BatterPicker({ sc }) {
  const {
    DS, closeBatterPicker, confirmBatter, getAvailableBatsmen, newBatterFor, openSquadAdd, pendingBatter,
    retiredBatters, setPendingBatter, showPlayerModal, styles,
  } = sc;
  return (
    <>
      {/* ── PLAYER MODAL ── */}
      {/* A wicket/retirement leaves the crease empty, so a new batter is needed to
          score on — but the picker is dismissable (Cancel / back) so the scorer can
          reach UNDO without first choosing a throwaway batter. Trying to score with
          the slot still empty simply reopens it (see handleScore). */}
      <SheetModal visible={showPlayerModal} transparent animationType="slide" onRequestClose={closeBatterPicker}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>
              New Batsman{newBatterFor === 'nonstriker' ? ' (non-striker)' : ''}
            </Text>
            <Text style={styles.modalSub}>Tap the incoming batter, then confirm below</Text>
            <ScrollView>
              {getAvailableBatsmen().map((p, i) => {
                const resuming = retiredBatters.some((r) => r.id === p.id);   // retired hurt, coming back
                const picked = pendingBatter?.id === p.id;
                return (
                <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(picked) }} key={i} style={[styles.playerOption, picked && styles.playerOptionPicked]}
                onPress={() => setPendingBatter(p)}>
                  <View style={[styles.playerAvatar, (resuming || picked) && { backgroundColor: DS.tintAccentStrong }]}>
                    <Text style={[styles.playerInitial, (resuming || picked) && { color: DS.lime }]}>{p.name.charAt(0).toUpperCase()}</Text>
                  </View>
                  <Text numberOfLines={1} style={[styles.playerName, { flex: 1 }, picked && styles.playerNamePicked]}>{p.name}</Text>
                  {resuming && <Text style={[styles.modalSub, { marginBottom: 0, color: DS.lime }]}>retired · resume</Text>}
                  <Icon
                    name={picked ? 'check-circle' : 'checkbox-blank-circle-outline'}
                    size={18}
                    color={picked ? DS.lime : DS.textMuted} />
                </TouchableOpacity>);
              })}
            </ScrollView>
            <TouchableOpacity accessibilityRole="button" style={styles.squadAddBtn} onPress={() => openSquadAdd('bat')}>
              <Icon name="account-plus" size={18} color={DS.lime} />
              <Text style={styles.squadAddText}>Add from squad</Text>
            </TouchableOpacity>
            {/* The pick isn't live until this is pressed — a mis-tap in the list
                above costs nothing. */}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.confirmBtn, !pendingBatter && styles.confirmBtnOff]}
              disabled={!pendingBatter}
              onPress={confirmBatter}>
              <Text style={[styles.confirmBtnText, !pendingBatter && styles.confirmBtnTextOff]}>
                {pendingBatter ? `Continue scoring · ${pendingBatter.name}` : 'Select a batter'}
              </Text>
            </TouchableOpacity>
            {/* Dismiss without picking → reach UNDO. Scoring stays gated until a
                batter is set (handleScore reopens this). */}
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={closeBatterPicker}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}

export function BowlerPicker({ sc }) {
  const {
    DS, bowlerLastOver, bowlerOvers, bowlingXI, closeBowlerPicker, confirmBowler, currentBowler,
    lastOverBowlerId, maxOversPerBowler, mustPickBowler, openSquadAdd, pendingBowler, setPendingBowler,
    showBowlerModal, styles,
  } = sc;
  return (
    <>
      {/* ── BOWLER MODAL ── */}
      <SheetModal visible={showBowlerModal} transparent animationType="slide"
        onRequestClose={closeBowlerPicker}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{mustPickBowler ? 'Next Over — Pick Bowler' : 'Change Bowler'}</Text>
            <Text style={styles.modalSub}>
              Tap a bowler, then confirm · max {maxOversPerBowler} overs each · no consecutive overs
            </Text>
            <ScrollView>
              {(() => {
                // Only eligible bowlers, and anyone at their spell limit is excluded.
                // New over (mustPickBowler): exclude whoever bowled the last over
                // (no consecutive overs). Mid-over change: exclude the CURRENT bowler
                // (can't pick the same one) — consecutive-over rule doesn't apply
                // because it's the same over continuing.
                const eligible = bowlingXI.filter((p) =>
                  (bowlerOvers[p.id] || 0) < maxOversPerBowler &&
                  (mustPickBowler ? p.id !== lastOverBowlerId : p.id !== currentBowler?.id))
                  // Most recently bowled first. A bowling attack rotates between
                  // two ends, so picking for over 3 the man you want is over 1's
                  // bowler — over 2's is barred above by the consecutive rule.
                  // He used to sit wherever the XI listed him, which on a full
                  // squad meant hunting for a name you'd tapped two minutes ago.
                  // Bowlers who haven't bowled keep their XI order, after.
                  .slice().sort((a, b) => (bowlerLastOver[b.id] || 0) - (bowlerLastOver[a.id] || 0));
                if (eligible.length === 0) {
                  return <Text style={[styles.modalSub, { textAlign: 'center', marginVertical: 16 }]}>No eligible bowlers left.</Text>;
                }
                return eligible.map((p, i) => {
                  const picked = pendingBowler?.id === p.id;
                  return (
                  <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(picked) }} key={i} style={[styles.playerOption, picked && styles.playerOptionPicked]}
                    onPress={() => setPendingBowler(p)}>
                    <View style={[styles.playerAvatar, { backgroundColor: DS.tintAccentStrong }]}>
                      <Text style={[styles.playerInitial, { color: DS.lime }]}>{p.name.charAt(0).toUpperCase()}</Text>
                    </View>
                    <Text numberOfLines={1} style={[styles.playerName, { flex: 1 }, picked && styles.playerNamePicked]}>{p.name}</Text>
                    {/* Says WHY this name is at the top, so the order doesn't
                        look arbitrary. */}
                    {bowlerLastOver[p.id] ? (
                      <Text style={[styles.modalSub, { marginBottom: 0, marginRight: 8 }]}>
                        last ov {bowlerLastOver[p.id]}
                      </Text>
                    ) : null}
                    <Text style={[styles.modalSub, { marginBottom: 0 }]}>{bowlerOvers[p.id] || 0}/{maxOversPerBowler} ov</Text>
                    <Icon
                      name={picked ? 'check-circle' : 'checkbox-blank-circle-outline'}
                      size={18}
                      color={picked ? DS.lime : DS.textMuted} />
                  </TouchableOpacity>);
                });
              })()}
            </ScrollView>
            <TouchableOpacity accessibilityRole="button" style={styles.squadAddBtn} onPress={() => openSquadAdd('bowl')}>
              <Icon name="account-plus" size={18} color={DS.lime} />
              <Text style={styles.squadAddText}>Add from squad</Text>
            </TouchableOpacity>
            {/* The pick isn't live until this is pressed — a mis-tap in the list
                above costs nothing. */}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.confirmBtn, !pendingBowler && styles.confirmBtnOff]}
              disabled={!pendingBowler}
              onPress={confirmBowler}>
              <Text style={[styles.confirmBtnText, !pendingBowler && styles.confirmBtnTextOff]}>
                {pendingBowler ? `Continue scoring · ${pendingBowler.name}` : 'Select a bowler'}
              </Text>
            </TouchableOpacity>
            {/* Always dismissable — including the mandatory next-over prompt — so the
                scorer can reach UNDO without first picking a bowler. The next-over
                bowler is still enforced when they try to score (handleScore rechecks
                eligibility at ball 0 and reopens this). */}
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={closeBowlerPicker}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}

export function SquadAddSheet({ sc }) {
  const {
    DS, addFromSquad, battingTeamName, battingXI, bowlingTeamName, bowlingXI, roster, setSquadAddFor,
    squadAddFor, styles,
  } = sc;
  return (
    <>
      {/* ── ADD FROM SQUAD — pull a roster player into the live match ── */}
      <SheetModal visible={!!squadAddFor} transparent animationType="slide" onRequestClose={() => setSquadAddFor(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Add {squadAddFor === 'bowl' ? 'Bowler' : 'Batsman'} from Squad</Text>
            <Text style={styles.modalSub}>{squadAddFor === 'bowl' ? bowlingTeamName : battingTeamName} roster</Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {(() => {
                const inXI = (squadAddFor === 'bowl' ? bowlingXI : battingXI).map((x) => x.id);
                const avail = roster.filter((p) => !inXI.includes(p.id));
                if (avail.length === 0) {
                  return <Text style={[styles.modalSub, { textAlign: 'center', marginVertical: 16 }]}>Everyone in the squad is already in this match.</Text>;
                }
                return avail.map((p, i) => (
                  <TouchableOpacity accessibilityRole="button" key={i} style={styles.playerOption} onPress={() => addFromSquad(p)}>
                    <View style={styles.playerAvatar}>
                      <Text style={styles.playerInitial}>{(p.name || '?').charAt(0).toUpperCase()}</Text>
                    </View>
                    <Text numberOfLines={1} style={[styles.playerName, { flex: 1 }]}>{p.name}</Text>
                    {!!roleLabel(p.role, 'cricket') && <Text style={[styles.modalSub, { marginBottom: 0 }]}>{roleLabel(p.role, 'cricket')}</Text>}
                    <Icon name="plus-circle" size={18} color={DS.lime} />
                  </TouchableOpacity>
                ));
              })()}
            </ScrollView>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setSquadAddFor(null)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}
