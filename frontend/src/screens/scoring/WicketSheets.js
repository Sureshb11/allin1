// Wickets: the dismissal type, stumped off which delivery, retired, and who took the catch (keeper included).
//
// Split out of ScoringScreen.js with no change in behaviour: the JSX is as it
// was, and every value it reads comes from the screen's `sc` object (state,
// setters, handlers, styles). The screen still owns all of it.
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SheetModal } from '../../components/SheetModal';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

export function WicketTypeSheet({ sc }) {
  const {
    DS, handleScore, openRunOut, setCatchPrompt, setPendingCatcher, setRetiredPrompt, setStumpDeliveryPrompt,
    setWicketPrompt, styles, wicketPrompt,
  } = sc;
  return (
    <>
      {/* ── WICKET TYPE sheet — chip grid, same style as the extras +runs popup ── */}
      <SheetModal visible={wicketPrompt} transparent animationType="slide" onRequestClose={() => setWicketPrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>How was the batter out?</Text>
            <Text style={styles.modalSub}>Tap the dismissal type</Text>
            <View style={styles.wktChips}>
              {[
                { label: 'bowled', icon: 'cricket', wt: 'bowled' },
                { label: 'caught', icon: 'hand-back-right', wt: 'caught' },
                { label: 'lbw', icon: 'target', wt: 'lbw' },
                { label: 'run out', icon: 'run-fast', wt: 'runout' },
                { label: 'stumped', icon: 'hand-back-left', wt: 'stumped' },
                { label: 'hit wicket', icon: 'alert', wt: 'hitwicket' },
                { label: 'retired', icon: 'bandage', wt: 'retired' },
                // The last three ways out in the Laws. Rare — a club season may
                // see none — but when one happens the scorer currently has to
                // file it as something it wasn't, and the scorecard then says a
                // batter was run out when he obstructed a fielder. Placed last
                // because they are rare, not because they are optional.
                { label: 'obstructing', icon: 'hand-front-right', wt: 'obstructing' },
                { label: 'timed out', icon: 'timer-sand', wt: 'timedout' },
                { label: 'hit ball twice', icon: 'repeat', wt: 'hitballtwice' },
              ].map(({ label: type, icon, wt }) => (
                <TouchableOpacity accessibilityRole="button" key={type} style={styles.wktChip}
                  onPress={() => {
                    setWicketPrompt(false);
                    // Run-out → which batter is out; caught → who caught; retired → who.
                    if (wt === 'runout') openRunOut();
                    else if (wt === 'caught') { setPendingCatcher(null); setCatchPrompt(true); }
                    else if (wt === 'retired') setRetiredPrompt(true);
                    // A stumping is the keeper's, by definition — and it was
                    // recorded with no fielder at all, so every one of them read
                    // "st keeper b Bowler" on the scorecard, with the word
                    // "keeper" standing in a name's place. If we know who is
                    // keeping, use them; if not, ask, exactly as caught behind
                    // does. This is also what makes a mid-match glove change
                    // safe: the dismissal keeps whoever actually did it, so a
                    // later swap can't rewrite an earlier stumping.
                    // A stumping is the keeper's, always — nobody is asked who
                    // did it while the answer is known. What IS asked is the
                    // delivery: a stumping off a wide is legal, and the wide
                    // has to keep its run and its non-ball.
                    else if (wt === 'stumped') setStumpDeliveryPrompt(true);
                    else handleScore('out', 0, wt);
                  }}>
                  <Icon name={icon} size={22} color={DS.wicketText} />
                  <Text style={styles.wktChipText}>{type}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setWicketPrompt(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}

export function StumpedSheet({ sc }) {
  const {
    DS, handleScore, keeper, keeperFor, setKeeperPrompt, setStumpDeliveryPrompt, setWicketPrompt,
    stumpDeliveryPrompt, stumpExtra, styles,
  } = sc;
  return (
    <>
      {/* ── STUMPED — off which delivery? ──
          A stumping is the one dismissal besides a run out that can be made off
          a wide, and it is not rare: a ball down the leg side, a foot that
          drags, the bails off. The wide keeps its run and does not count as a
          delivery, so getting this wrong costs the over a ball.

          The keeper is not asked about — a stumping is by definition theirs, so
          it uses whoever is keeping and only asks when nobody has said. ── */}
      <SheetModal visible={stumpDeliveryPrompt} transparent animationType="slide" onRequestClose={() => setStumpDeliveryPrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Stumped — off which delivery?</Text>
            <Text style={styles.modalSub}>
              {keeper ? `${keeper.name} takes the bails off` : "We'll ask who's keeping next"}
            </Text>
            <View style={styles.wktChips}>
              {[
                ['Legal ball', null, 'cricket'],
                ['Wide', 'wide', 'arrow-expand-horizontal'],
              ].map(([label, extra, icon]) => (
                <TouchableOpacity accessibilityRole="button" key={label} style={styles.wktChip}
                  onPress={() => {
                    setStumpDeliveryPrompt(false);
                    stumpExtra.current = extra;
                    if (keeper) handleScore('out', 0, 'stumped', 'striker', keeper.name, null, false, null, null, extra);
                    else { keeperFor.current = 'stumped'; setKeeperPrompt(true); }
                  }}>
                  <Icon name={icon} size={22} color={DS.wicketText} />
                  <Text style={styles.wktChipText}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {/* Back, not cancel — a wicket still has to be recorded. */}
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose}
              onPress={() => { setStumpDeliveryPrompt(false); setWicketPrompt(true); }}>
              <Text style={styles.modalCloseText}>Back</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}

export function RetiredSheets({ sc }) {
  const {
    DS, nonStriker, pendingRetireKind, retireBatsman, retireOut, retiredKindPrompt, retiredPrompt,
    retiredSlot, setPendingRetireKind, setRetiredKindPrompt, setRetiredPrompt, setRetiredSlot, striker,
    styles,
  } = sc;
  return (
    <>
      {/* ── RETIRED — which batter? then hurt (return) or out (wicket) ── */}
      <SheetModal visible={retiredPrompt} transparent animationType="slide" onRequestClose={() => setRetiredPrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Retired — who left?</Text>
            <Text style={styles.modalSub}>Pick the batter, then hurt or out</Text>
            {[['striker', striker], ['nonstriker', nonStriker]].map(([slot, player]) => (
              <TouchableOpacity accessibilityRole="button" key={slot} style={styles.settingRow}
                onPress={() => { setRetiredSlot(slot); setRetiredPrompt(false); setRetiredKindPrompt(true); }}>
                <View style={[styles.playerAvatar, { backgroundColor: DS.tintAccentStrong }]}>
                  <Text style={[styles.playerInitial, { color: DS.lime }]}>{(player?.name || '?').charAt(0).toUpperCase()}</Text>
                </View>
                <Text style={[styles.settingText, { flex: 1 }]}>
                  {player?.name || '—'} <Text style={styles.modalSub}>({slot === 'striker' ? 'striker' : 'non-striker'})</Text>
                </Text>
                <Icon name="chevron-right" size={18} color={DS.textMuted} />
              </TouchableOpacity>
            ))}
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setRetiredPrompt(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>

      {/* ── RETIRED — hurt (not out, can return) or out (counts as a wicket) ── */}
      <SheetModal visible={retiredKindPrompt} transparent animationType="slide" onRequestClose={() => setRetiredKindPrompt(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Retired hurt or out?</Text>
            <Text style={styles.modalSub}>
              Tap one, then confirm — {(retiredSlot === 'nonstriker' ? nonStriker : striker)?.name || 'the batter'} leaves the crease either way.
            </Text>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(pendingRetireKind === 'hurt') }}
              style={[styles.settingRow, pendingRetireKind === 'hurt' && styles.settingRowPicked]}
              onPress={() => setPendingRetireKind('hurt')}>
              <View style={[styles.playerAvatar, { backgroundColor: DS.tintAccentStrong }]}>
                <Icon name="bandage" size={16} color={DS.lime} />
              </View>
              <Text style={[styles.settingText, { flex: 1 }]}>Retired hurt <Text style={styles.modalSub}>(not out · can return)</Text></Text>
              <Icon
                name={pendingRetireKind === 'hurt' ? 'check-circle' : 'checkbox-blank-circle-outline'}
                size={18}
                color={pendingRetireKind === 'hurt' ? DS.lime : DS.textMuted} />
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(pendingRetireKind === 'out') }}
              style={[styles.settingRow, pendingRetireKind === 'out' && styles.settingRowPickedDanger]}
              onPress={() => setPendingRetireKind('out')}>
              <View style={[styles.playerAvatar, { backgroundColor: DS.wicketBg }]}>
                <Icon name="flag-checkered" size={16} color={DS.wicketText} />
              </View>
              <Text style={[styles.settingText, { flex: 1, color: DS.wicketText }]}>Retired out <Text style={styles.modalSub}>(counts as a wicket)</Text></Text>
              <Icon
                name={pendingRetireKind === 'out' ? 'check-circle' : 'checkbox-blank-circle-outline'}
                size={18}
                color={pendingRetireKind === 'out' ? DS.wicketText : DS.textMuted} />
            </TouchableOpacity>
            {/* Two rows a thumb-width apart with opposite consequences — one costs a
                wicket, the other doesn't. Neither fires until this is pressed. */}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.confirmBtn,
                !pendingRetireKind && styles.confirmBtnOff,
                pendingRetireKind === 'out' && styles.confirmBtnDanger]}
              disabled={!pendingRetireKind}
              onPress={() => {
                if (pendingRetireKind === 'out') retireOut(retiredSlot);
                else retireBatsman(retiredSlot);
              }}>
              <Text style={[styles.confirmBtnText,
                !pendingRetireKind && styles.confirmBtnTextOff,
                pendingRetireKind === 'out' && { color: DS.onBlue }]}>
                {pendingRetireKind === 'out' ? 'Confirm · retired OUT (wicket)'
                  : pendingRetireKind === 'hurt' ? 'Confirm · retired hurt'
                  : 'Pick hurt or out'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setRetiredKindPrompt(false)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}

export function CatchSheets({ sc }) {
  const {
    DS, armCatcher, bowlingXI, catchNotation, catchPrompt, commitCatch, currentBowler, handleScore, keeper,
    keeperFor, keeperPrompt, pendingCatcher, pickKeeper, setCatchPrompt, setKeeperPrompt,
    setStumpDeliveryPrompt, stumpExtra, styles,
  } = sc;
  return (
    <>
      {/* ── CAUGHT — who took the catch? (c&b / keeper / fielder). Mandatory once
          "caught" is chosen. Tapping a name only ARMS the catcher — the wicket goes
          down when the button below is pressed. A stray tap in a scrolling XI used
          to record the wicket against the wrong fielder outright, and the only way
          back was to undo the delivery. ── */}
      <SheetModal visible={catchPrompt} transparent animationType="slide" onRequestClose={() => {}}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Who took the catch?</Text>
            <Text style={styles.modalSub}>Caught &amp; bowled, keeper, or a fielder</Text>
            {/* Caught & bowled — the bowler catches their own delivery */}
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(pendingCatcher?.kind === 'cb') }}
              style={[styles.settingRow, pendingCatcher?.kind === 'cb' && styles.settingRowPicked]}
              onPress={() => armCatcher({ kind: 'cb', name: currentBowler?.name, id: currentBowler?.id })}>
              <View style={[styles.playerAvatar, { backgroundColor: DS.wicketBg }]}>
                <Icon name="cricket" size={16} color={DS.wicketText} />
              </View>
              <Text style={[styles.settingText, { flex: 1 }]}>Caught &amp; Bowled <Text style={styles.modalSub}>({currentBowler?.name})</Text></Text>
              {pendingCatcher?.kind === 'cb'
                ? <Icon name="check-circle" size={18} color={DS.lime} />
                : <Icon name="chevron-right" size={18} color={DS.textMuted} />}
            </TouchableOpacity>
            {/* Caught behind — the commonest catch of all, so it gets its own row
                instead of a scroll through the XI. The keeper is filled in for the
                scorer; only an XI that doesn't name one asks who's keeping. */}
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(pendingCatcher?.kind === 'keeper') }}
              style={[styles.settingRow, pendingCatcher?.kind === 'keeper' && styles.settingRowPicked]}
              onPress={() => {
                if (keeper) armCatcher({ kind: 'keeper', name: keeper.name, id: keeper.id });
                else { setCatchPrompt(false); keeperFor.current = 'catch'; setKeeperPrompt(true); }
              }}>
              <View style={[styles.playerAvatar, { backgroundColor: DS.wicketBg }]}>
                <Icon name="hand-back-left" size={16} color={DS.wicketText} />
              </View>
              <Text style={[styles.settingText, { flex: 1 }]}>
                Caught Behind <Text style={styles.modalSub}>({keeper ? keeper.name : 'pick the keeper'})</Text>
              </Text>
              {pendingCatcher?.kind === 'keeper'
                ? <Icon name="check-circle" size={18} color={DS.lime} />
                : <Icon name="chevron-right" size={18} color={DS.textMuted} />}
            </TouchableOpacity>
            {/* Any fielder / keeper from the bowling XI (excluding the bowler) */}
            <ScrollView style={{ maxHeight: 260 }}>
              {bowlingXI.filter((p) => p.id !== currentBowler?.id).map((p, i) => {
                const picked = pendingCatcher?.kind === 'fielder' && pendingCatcher.id === p.id;
                return (
                  <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(picked) }} key={i}
                    style={[styles.playerOption, picked && styles.playerOptionPicked]}
                    onPress={() => armCatcher({ kind: 'fielder', name: p.name, id: p.id })}>
                    <View style={styles.playerAvatar}>
                      <Text style={styles.playerInitial}>{p.name.charAt(0).toUpperCase()}</Text>
                    </View>
                    <Text numberOfLines={1} style={[styles.playerName, { flex: 1 }, picked && styles.playerNamePicked]}>{p.name}</Text>
                    {p.id === keeper?.id && <Text style={styles.settingHint}>WK</Text>}
                    {picked
                      ? <Icon name="check-circle" size={18} color={DS.lime} />
                      : <Icon name="chevron-right" size={18} color={DS.textMuted} />}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            {/* Says exactly what goes in the book — "c Maxwell b Starc" — so the
                scorer confirms the scorecard line, not just a name. */}
            <TouchableOpacity accessibilityRole="button"
              style={[styles.confirmBtn, !pendingCatcher && styles.confirmBtnOff]}
              disabled={!pendingCatcher}
              onPress={commitCatch}>
              {/* The action, then the scorecard line it writes underneath, rather than
                  one long label that wrapped wherever it ran out of room. */}
              <Text style={[styles.confirmBtnText, !pendingCatcher && styles.confirmBtnTextOff]} numberOfLines={3}>
                {pendingCatcher
                  ? <>Confirm wicket{'\n'}<Text style={styles.confirmBtnSub}>{catchNotation(pendingCatcher)}</Text></>
                  : 'Pick who took the catch'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>

      {/* ── CAUGHT BEHIND — only when the XI doesn't name a keeper (or names more
          than one). Asked once: the pick is remembered for the rest of the innings,
          so every later caught behind arms straight away. This sheet only answers
          "who has the gloves on" — it hands back to the catch sheet, where the
          wicket is confirmed like any other catch. ── */}
      <SheetModal visible={keeperPrompt} transparent animationType="slide" onRequestClose={() => {}}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Who's keeping wicket?</Text>
            <Text style={styles.modalSub}>
              {keeperFor.current === 'change'
                ? 'Remembered for this innings, and shown on the scorecard'
                : `Recorded as ${keeperFor.current === 'stumped' ? 'the stumping' : 'caught behind'} — remembered for this innings`}
            </Text>
            <ScrollView style={{ maxHeight: 300 }}>
              {bowlingXI.filter((p) => p.id !== currentBowler?.id).map((p, i) => (
                <TouchableOpacity accessibilityRole="button" key={i} style={styles.playerOption}
                  onPress={() => {
                    const why = keeperFor.current;
                    pickKeeper(p.id);
                    setKeeperPrompt(false);
                    // Three ways in: finish the catch, finish the stumping, or
                    // nothing more to do because the gloves simply changed hands.
                    if (why === 'stumped') handleScore('out', 0, 'stumped', 'striker', p.name, null, false, null, null, stumpExtra.current);
                    else if (why === 'catch') { armCatcher({ kind: 'keeper', name: p.name, id: p.id }); setCatchPrompt(true); }
                  }}>
                  <View style={styles.playerAvatar}>
                    <Text style={styles.playerInitial}>{p.name.charAt(0).toUpperCase()}</Text>
                  </View>
                  <Text numberOfLines={1} style={[styles.playerName, { flex: 1 }]}>{p.name}</Text>
                  <Icon name="chevron-right" size={18} color={DS.textMuted} />
                </TouchableOpacity>
              ))}
            </ScrollView>
            {/* Back, not out — a wicket still has to be recorded, so this
                returns to the sheet it came from rather than cancelling. */}
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose}
              onPress={() => {
                setKeeperPrompt(false);
                if (keeperFor.current === 'catch') setCatchPrompt(true);
                else if (keeperFor.current === 'stumped') setStumpDeliveryPrompt(true);
              }}>
              <Text style={styles.modalCloseText}>Back</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
    </>
  );
}
