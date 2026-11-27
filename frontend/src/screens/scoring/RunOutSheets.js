// Run out, in the four questions a scorer sees happen: delivery and runs, which batter, which end, which fielder.
//
// Split out of ScoringScreen.js with no change in behaviour: the JSX is as it
// was, and every value it reads comes from the screen's `sc` object (state,
// setters, handlers, styles). The screen still owns all of it.
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SheetModal } from '../../components/SheetModal';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { haptic } from '../../utils/haptics';
import { DELIVERY, END, RUNS } from '../../utils/runOutEngine';

export function RunOutSheets({ sc }) {
  const {
    DS, bowlingXI, commitRunOut, keeper, nonStriker, patchRunOut, runOutDeliveryPrompt, runOutDirectHit,
    runOutDraft, runOutEndPrompt, runOutFielderPrompt, runOutPrompt, setRunOutDeliveryPrompt,
    setRunOutDirectHit, setRunOutDraft, setRunOutEndPrompt, setRunOutFielderPrompt, setRunOutPrompt,
    strikeAfterRunOut, striker, styles,
  } = sc;
  return (
    <>
      {/* ── RUN OUT · 1 of 4 — what was bowled, and how many runs were completed?
          Asked FIRST because it decides the rest: a wide or no ball isn't one of the
          over's six balls and keeps the free hit alive, and the runs completed before
          the wicket fell are scored (the one they were going for is not — Law 18.11). ── */}
      <SheetModal visible={runOutDeliveryPrompt} transparent animationType="slide" onRequestClose={() => setRunOutDeliveryPrompt(false)}>
        <View style={styles.modalOverlay}>
          {/* Three pickers plus their explanations; the sheet's own 88% cap (the
              standard sheet's) keeps Next reachable without a scroll gamble. */}
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Run out — what happened?</Text>
            <Text style={styles.modalSub}>The delivery, then the runs they completed</Text>
            <ScrollView keyboardShouldPersistTaps="handled">

            <Text style={styles.fieldLabel}>DELIVERY</Text>
            <View style={styles.segRow}>
              {[[DELIVERY.LEGAL, 'Legal ball'], [DELIVERY.WIDE, 'Wide'], [DELIVERY.NOBALL, 'No ball']].map(([d, label]) => (
                <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(runOutDraft?.delivery === d) }} key={d}
                  style={[styles.segBtn, runOutDraft?.delivery === d && styles.segBtnOn]}
                  onPress={() => {
                    haptic.tick();
                    setRunOutDraft((prev) => {
                      const next = { ...prev, delivery: d };
                      // A wide has no runs type at all, and a no ball doesn't split
                      // byes from leg byes — keep the draft on an option the sheet
                      // can actually show as selected.
                      if (d === DELIVERY.WIDE) next.runsType = RUNS.BAT;
                      if (d === DELIVERY.NOBALL && next.runsType === RUNS.LEGBYE) next.runsType = RUNS.BYE;
                      return next;
                    });
                  }}>
                  <Text style={[styles.segText, runOutDraft?.delivery === d && styles.segTextOn]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {/* Law 38.3 — the bowler takes the bails off with the non-striker backing
                up. No ball has been bowled, so nothing is scored and the over is
                untouched; the batter out can only be the non-striker. */}
            <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(runOutDraft?.delivery === DELIVERY.NONE) }}
              style={[styles.segWide, runOutDraft?.delivery === DELIVERY.NONE && styles.segBtnOn]}
              onPress={() => { haptic.tick(); patchRunOut({ delivery: DELIVERY.NONE, runs: 0, runsType: RUNS.BAT, outSlot: END.NONSTRIKER, end: END.NONSTRIKER }); }}>
              <Text style={[styles.segText, runOutDraft?.delivery === DELIVERY.NONE && styles.segTextOn]}>
                Before the ball was bowled — non-striker backing up
              </Text>
            </TouchableOpacity>

            {runOutDraft?.delivery !== DELIVERY.NONE && <>
              <Text style={styles.fieldLabel}>RUNS COMPLETED</Text>
              <View style={styles.segRow}>
                {[0, 1, 2, 3, 4].map((n) => (
                  <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(runOutDraft?.runs === n) }} key={n}
                    style={[styles.segBtn, runOutDraft?.runs === n && styles.segBtnOn]}
                    onPress={() => { haptic.tick(); patchRunOut({ runs: n }); }}>
                    <Text style={[styles.segText, runOutDraft?.runs === n && styles.segTextOn]}>{n}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.modalSub}>
                Runs they got home for. The run they were going for when the wicket fell doesn't count.
              </Text>
            </>}

            {/* How those runs are credited. A wide has no choice to make — every run
                run off it is a wide (Law 22.5). A no ball has only two: off the bat
                (the striker's runs) or not, and anything not off the bat is still a
                no-ball extra rather than a bye (Law 21.13). */}
            {runOutDraft?.runs > 0 && runOutDraft?.delivery !== DELIVERY.WIDE && runOutDraft?.delivery !== DELIVERY.NONE && <>
              <Text style={styles.fieldLabel}>THE RUNS WERE</Text>
              <View style={styles.segRow}>
                {(runOutDraft?.delivery === DELIVERY.NOBALL
                  ? [[RUNS.BAT, 'Off the bat'], [RUNS.BYE, 'Not off the bat']]
                  : [[RUNS.BAT, 'Off the bat'], [RUNS.BYE, 'Byes'], [RUNS.LEGBYE, 'Leg byes']]
                ).map(([t, label]) => (
                  <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(runOutDraft?.runsType === t) }} key={t}
                    style={[styles.segBtn, runOutDraft?.runsType === t && styles.segBtnOn]}
                    onPress={() => { haptic.tick(); patchRunOut({ runsType: t }); }}>
                    <Text style={[styles.segText, runOutDraft?.runsType === t && styles.segTextOn]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {runOutDraft?.delivery === DELIVERY.NOBALL && runOutDraft?.runsType !== RUNS.BAT && (
                <Text style={styles.modalSub}>Recorded as no-ball extras, not byes (Law 21.13)</Text>
              )}
            </>}

            <TouchableOpacity accessibilityRole="button" style={styles.confirmBtn}
              onPress={() => {
                setRunOutDeliveryPrompt(false);
                // Law 38.3 leaves nothing to ask: it can only be the non-striker, at
                // the bowler's end — straight to who effected it.
                if (runOutDraft?.delivery === DELIVERY.NONE) setRunOutFielderPrompt(true);
                else setRunOutPrompt(true);
              }}>
              <Text style={styles.confirmBtnText}>Next</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => { setRunOutDeliveryPrompt(false); setRunOutDraft(null); }}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </SheetModal>

      {/* ── RUN OUT · 2 of 4 — which batter is out? Named by where they STARTED the
          delivery; after an odd number of completed runs they've swapped ends, which
          the row says out loud so the scorer picks the right man. ── */}
      <SheetModal visible={runOutPrompt} transparent animationType="slide" onRequestClose={() => {}}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Run out — who is out?</Text>
            <Text style={styles.modalSub}>
              {runOutDraft?.runs ? `After ${runOutDraft.runs} run${runOutDraft.runs === 1 ? '' : 's'} completed` : 'Which batter was run out'}
            </Text>
            {[[END.STRIKER, striker], [END.NONSTRIKER, nonStriker]].map(([slot, player]) => {
              // An odd number of completed runs has already turned them round.
              const swapped = (runOutDraft?.runs || 0) % 2 === 1;
              const atStriker = swapped ? slot === END.NONSTRIKER : slot === END.STRIKER;
              return (
                <TouchableOpacity accessibilityRole="button" key={slot} style={styles.settingRow}
                  onPress={() => { patchRunOut({ outSlot: slot }); setRunOutPrompt(false); setRunOutEndPrompt(true); }}>
                  <View style={[styles.playerAvatar, { backgroundColor: DS.wicketBg }]}>
                    <Text style={[styles.playerInitial, { color: DS.wicketText }]}>{(player?.name || '?').charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.settingTextNoFlex}>
                      {player?.name || '—'} <Text style={styles.modalSub}>({slot === END.STRIKER ? 'struck the ball' : 'non-striker'})</Text>
                    </Text>
                    {swapped && (
                      <Text style={styles.rowHint}>now at the {atStriker ? "striker's" : "bowler's"} end</Text>
                    )}
                  </View>
                  <Icon name="chevron-right" size={18} color={DS.textMuted} />
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => { setRunOutPrompt(false); setRunOutDeliveryPrompt(true); }}>
              <Text style={styles.modalCloseText}>Back</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>

      {/* ── RUN OUT · 3 of 4 — which end was the wicket put down at? This is the
          question that decides the crease. Whichever end the bails came off, the
          batter who is out was short of THAT end, so the incoming batter walks in
          there and the not-out batter is at the other end (Law 18.12) — which is
          also why the completed runs don't come into it. Each row spells out who
          ends up on strike, so nobody has to reason it through mid-over. ── */}
      <SheetModal visible={runOutEndPrompt} transparent animationType="slide" onRequestClose={() => {}}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Where was the wicket put down?</Text>
            <Text style={styles.modalSub}>
              {(runOutDraft?.outSlot === END.NONSTRIKER ? nonStriker?.name : striker?.name) || 'The batter'} was short of that end
            </Text>
            {[[END.STRIKER, "Striker's end", "The keeper's end — where the ball was faced"],
              [END.NONSTRIKER, "Bowler's end", 'The end the bowler runs in from']].map(([end, label, hint]) => (
              <TouchableOpacity accessibilityRole="button" key={end} style={styles.settingRow}
                onPress={() => { patchRunOut({ end }); setRunOutEndPrompt(false); setRunOutFielderPrompt(true); }}>
                <View style={[styles.playerAvatar, { backgroundColor: DS.surfaceHigh }]}>
                  <Icon name={end === END.STRIKER ? 'hand-back-left' : 'cricket'} size={16} color={DS.textVariant} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTextNoFlex}>{label}</Text>
                  <Text style={styles.rowHint}>{hint}</Text>
                  <Text style={[styles.rowHint, { color: DS.lime }]}>
                    New batter in here · {strikeAfterRunOut(runOutDraft, end)}
                  </Text>
                </View>
                <Icon name="chevron-right" size={18} color={DS.textMuted} />
              </TouchableOpacity>
            ))}
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => { setRunOutEndPrompt(false); setRunOutPrompt(true); }}>
              <Text style={styles.modalCloseText}>Back</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>

      {/* ── RUN OUT · 4 of 4 — which fielder effected it? Commits the ball, so
          "Not sure / no fielder" is the completion path and there's no Cancel. ── */}
      <SheetModal visible={runOutFielderPrompt} transparent animationType="slide" onRequestClose={() => {}}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>Run out — which fielder?</Text>
            <Text style={styles.modalSub}>Who effected the run out</Text>
            {/* Answered before the fielder is picked, because picking one
                commits the ball. */}
            <TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: !!runOutDirectHit }}
              style={[styles.directHitRow, runOutDirectHit && styles.directHitRowOn]}
              onPress={() => setRunOutDirectHit((v) => !v)}
              activeOpacity={0.85}>
              <Icon name={runOutDirectHit ? 'checkbox-marked' : 'checkbox-blank-outline'}
                    size={20} color={runOutDirectHit ? DS.lime : DS.textMuted} />
              <View style={{ flex: 1 }}>
                <Text style={styles.directHitLabel}>Direct hit</Text>
                <Text style={styles.directHitHint}>
                  Hit the stumps directly — the fielder takes full credit for the wicket
                </Text>
              </View>
            </TouchableOpacity>
            <ScrollView style={{ maxHeight: 280 }}>
              {bowlingXI.map((p, i) => (
                <TouchableOpacity accessibilityRole="button" key={i} style={styles.playerOption} onPress={() => commitRunOut(p.name)}>
                  <View style={styles.playerAvatar}>
                    <Text style={styles.playerInitial}>{p.name.charAt(0).toUpperCase()}</Text>
                  </View>
                  <Text numberOfLines={1} style={[styles.playerName, { flex: 1 }]}>{p.name}</Text>
                  {p.id === keeper?.id && <Text style={styles.settingHint}>WK</Text>}
                  <Icon name="chevron-right" size={18} color={DS.textMuted} />
                </TouchableOpacity>
              ))}
              {/* Fall back to no fielder credit (e.g. direct-hit uncertainty) */}
              <TouchableOpacity accessibilityRole="button" style={styles.playerOption} onPress={() => commitRunOut(null)}>
                <View style={[styles.playerAvatar, { backgroundColor: DS.surfaceHigh }]}>
                  <Icon name="help" size={16} color={DS.textMuted} />
                </View>
                <Text style={[styles.playerName, { flex: 1 }]}>Not sure / no fielder</Text>
                <Icon name="chevron-right" size={18} color={DS.textMuted} />
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </SheetModal>
    </>
  );
}
