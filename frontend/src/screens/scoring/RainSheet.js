// Rain: stoppages, overs lost and the revised target.
//
// Split out of ScoringScreen.js with no change in behaviour: the JSX is as it
// was, and every value it reads comes from the screen's `sc` object (state,
// setters, handlers, styles). The screen still owns all of it.
import { KeyboardAvoidingView, Platform, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SheetModal } from '../../components/SheetModal';
import { type as typeScale } from '../../theme/tokens';

export function RainSheet({ sc }) {
  const {
    DS, ballsBowled, battingTeamName, bowlingTeamName, endOnPar, inningsBreak, isInnings2, matchOvers,
    overStr, rainBusy, rainOpen, rainOvers, rainTarget, revision, saveRain, setRainOpen, setRainOvers,
    setRainTarget, styles, target, totalOvers,
  } = sc;
  return (
    <>
    <SheetModal visible={rainOpen} transparent animationType="slide" onRequestClose={() => setRainOpen(false)}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>{isInnings2 ? 'Rain: revise the chase' : 'Rain: overs lost'}</Text>
            <Text style={[styles.modalSub, { fontSize: typeScale.footnote.fontSize }]}>
              {isInnings2
                ? 'Enter the overs left. The revised target is worked out for you with the D/L Standard Edition.'
                : `Cut ${battingTeamName}’s innings. ${bowlingTeamName}’s target is worked out with D/L at the break.`}
            </Text>

            <Text style={styles.rainLabel}>Overs for this innings</Text>
            <TextInput style={styles.rainInput} value={rainOvers} onChangeText={(v) => setRainOvers(v.replace(/[^0-9]/g, ''))}
              keyboardType="number-pad" maxLength={3} editable={!rainBusy}
              placeholder={String(totalOvers)} placeholderTextColor={DS.textMuted} />
            <Text style={styles.rainHint}>{overStr} bowled · was {totalOvers}{totalOvers !== matchOvers ? ` (match: ${matchOvers})` : ''}</Text>

            {isInnings2 && (
              <>
                <Text style={styles.rainLabel}>Use a different target <Text style={styles.rainHint}>(optional)</Text></Text>
                <TextInput style={styles.rainInput} value={rainTarget} onChangeText={(v) => setRainTarget(v.replace(/[^0-9]/g, ''))}
                  keyboardType="number-pad" maxLength={4} editable={!rainBusy}
                  placeholder="Leave blank to calculate" placeholderTextColor={DS.textMuted} />
                <Text style={styles.rainHint}>
                  Currently {target}{revision.revisedBy ? ` (${revision.revisedBy})` : ''}. Only fill this in if your league uses the official ICC DLS calculator.
                </Text>
              </>
            )}

            <TouchableOpacity style={[styles.confirmBtn, { backgroundColor: DS.lime, opacity: rainBusy ? 0.6 : 1 }]}
              onPress={saveRain} disabled={rainBusy} accessibilityRole="button">
              <Text style={[styles.confirmBtnText, { color: DS.onLime }]}>{rainBusy ? 'Working it out…' : 'Save'}</Text>
            </TouchableOpacity>

            {isInnings2 && !inningsBreak && ballsBowled > 0 && (
              <View style={styles.rainParBox}>
                <Text style={styles.rainLabel}>Rain ended the match?</Text>
                <Text style={styles.rainHint}>Decide it on the D/L par score at this point: above par wins, level ties, below loses.</Text>
                <TouchableOpacity style={[styles.rainParBtn, { paddingVertical: 12, marginTop: 8 }]} onPress={endOnPar}
                  disabled={rainBusy} accessibilityRole="button">
                  <Text style={styles.rainParBtnTxt}>Work out the par and end the match</Text>
                </TouchableOpacity>
              </View>
            )}

            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setRainOpen(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SheetModal>
    </>
  );
}
