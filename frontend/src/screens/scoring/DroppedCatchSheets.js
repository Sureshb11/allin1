// Dropped catch: who, how hard, and the runs off the ball.
//
// Split out of ScoringScreen.js with no change in behaviour: the JSX is as it
// was, and every value it reads comes from the screen's `sc` object (state,
// setters, handlers, styles). The screen still owns all of it.
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SheetModal } from '../../components/SheetModal';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

export function DroppedCatchSheets({ sc }) {
  const {
    DS, bowlingXI, commitDrop, dropDifficultyPrompt, dropDraft, dropFielderPrompt, dropRunsPrompt, keeper,
    setDropDifficultyPrompt, setDropDraft, setDropFielderPrompt, setDropRunsPrompt, styles,
  } = sc;
  return (
    <>
      {/* ── DROPPED CATCH · 1 of 3 — who put it down? ── */}
      <SheetModal visible={dropFielderPrompt} transparent animationType="slide" onRequestClose={() => setDropFielderPrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Dropped catch — who?</Text>
            <Text style={styles.modalSub}>The fielder who put the chance down</Text>
            <ScrollView style={{ maxHeight: 320 }}>
              {bowlingXI.map((p, i) => (
                <TouchableOpacity accessibilityRole="button" key={i} style={styles.playerOption}
                  onPress={() => { setDropDraft({ by: p.name }); setDropFielderPrompt(false); setDropDifficultyPrompt(true); }}>
                  <View style={styles.playerAvatar}>
                    <Text style={styles.playerInitial}>{p.name.charAt(0).toUpperCase()}</Text>
                  </View>
                  <Text numberOfLines={1} style={[styles.playerName, { flex: 1 }]}>{p.name}</Text>
                  {p.id === keeper?.id && <Text style={styles.settingHint}>WK</Text>}
                  <Icon name="chevron-right" size={18} color={DS.textMuted} />
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setDropFielderPrompt(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>

      {/* ── DROPPED CATCH · 2 of 3 — a sitter or a screamer? ── */}
      <SheetModal visible={dropDifficultyPrompt} transparent animationType="slide" onRequestClose={() => {}}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>How hard was the chance?</Text>
            <Text style={styles.modalSub}>{dropDraft?.by} — this is what the commentary will say</Text>
            {[
              ['easy', 'Easy chance', 'Straight to hand — should have been taken', 'emoticon-sad-outline'],
              ['difficult', 'Difficult chance', 'Half a chance — diving, in the deep, sharp', 'hand-back-right-outline'],
            ].map(([key, label, hint, icon]) => (
              <TouchableOpacity accessibilityRole="button" key={key} style={styles.settingRow}
                onPress={() => { setDropDraft((d) => ({ ...d, difficulty: key })); setDropDifficultyPrompt(false); setDropRunsPrompt(true); }}>
                <Icon name={icon} size={20} color={key === 'easy' ? DS.coral : DS.lime} />
                {/* settingText carries flex:1 because it is built to be a direct
                    child of the ROW. Inside this column it took the whole height
                    and the hint drew on top of the label. */}
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTextNoFlex}>{label}</Text>
                  <Text style={[styles.settingHint, { marginTop: 3, marginRight: 0 }]}>{hint}</Text>
                </View>
                <Icon name="chevron-right" size={18} color={DS.textMuted} />
              </TouchableOpacity>
            ))}
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose}
              onPress={() => { setDropDifficultyPrompt(false); setDropFielderPrompt(true); }}>
              <Text style={styles.modalCloseText}>Back</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>

      {/* ── DROPPED CATCH · 3 of 3 — runs off the ball. This commits it, so there
          is no Cancel: 0 is a real answer and the way out. ── */}
      <SheetModal visible={dropRunsPrompt} transparent animationType="slide" onRequestClose={() => {}}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Runs off the ball?</Text>
            <Text style={styles.modalSub}>
              {dropDraft?.by} put down {dropDraft?.difficulty === 'easy' ? 'an easy' : 'a difficult'} chance
            </Text>
            <View style={styles.dropRunsRow}>
              {[0, 1, 2, 3, 4, 6].map((n) => (
                <TouchableOpacity accessibilityRole="button" key={n} style={styles.dropRunBtn} onPress={() => commitDrop(n)} activeOpacity={0.85}>
                  <Text style={styles.dropRunText}>{n}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.modalSub}>
              A drop scores nothing for or against anyone — it's recorded so the commentary can tell the story.
            </Text>
          </View>
        </View>
      </SheetModal>
    </>
  );
}
