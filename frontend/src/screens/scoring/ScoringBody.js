// The scoring surface under the header: crease panel, extras row, runs grid, WICKET, more options, and the match-complete actions.
//
// Two pieces, so landscape can put them in different columns: CreasePanel (who's in,
// who's bowling) goes under the scoreboard on the left, ScoringControls (the run pad
// and actions) on the right. ScoringBody stacks them as before for portrait.
//
// Split out of ScoringScreen.js with no change in behaviour: the JSX is as it
// was, and every value it reads comes from the screen's `sc` object (state,
// setters, handlers, styles). The screen still owns all of it.
import { Image, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import MatchPhotos from '../../components/MatchPhotos';
import PlayerAvatar from '../../components/PlayerAvatar';
import { CAP, EXTRA_HIT } from './helpers';
import { fixed } from '../../theme/tokens';


export function ScoringBody({ sc }) {
  const { styles } = sc;
  return (
    <>
      <View style={styles.body}>
        <CreasePanel sc={sc} />
        <ScoringControls sc={sc} />
      </View>
    </>
  );
}

// Both batters, the partnership, the bowler and the previous over's bowler.
export function CreasePanel({ sc }) {
  const {
    batStats, bowlerStats, currentBowler, currentScore, figFor, nonStriker, pnrBalls, pnrStartRuns, prevBowler,
    srOf, striker, styles,
  } = sc;
  // ── CREASE PANEL — both batters + the bowler, like a real scoreboard ──
  return (
    <View style={styles.creasePanel}>
      <View style={[styles.creaseRow, styles.creaseStrikerRow]}>
        {/* On-strike marker: bold name + a superscript asterisk after it
            (cricket's "on strike" notation), instead of a leading star. */}
        {striker && <PlayerAvatar name={striker.name} avatarUrl={striker.avatarUrl} size={24} style={styles.creaseAvatar} />}
        <Text maxFontSizeMultiplier={CAP.row} style={[styles.creaseName, styles.creaseStriker]} numberOfLines={1}>
          {striker?.name || 'Select batter'}
          {striker ? <Text maxFontSizeMultiplier={CAP.row} style={styles.strikerMark}>*</Text> : null}
        </Text>
        <Text maxFontSizeMultiplier={CAP.row} style={[styles.creaseFig, styles.creaseFigLit]}>
          {striker ? (() => { const st = batStats[striker.id] || { runs: 0, balls: 0, fours: 0, sixes: 0 };
            const sr = srOf(striker.id);
            return `${st.runs} (${st.balls})${sr ? ` · SR ${sr}` : ''}  ${st.fours}×4 ${st.sixes}×6`; })() : '—'}
        </Text>
      </View>

      <View style={[styles.creaseRow, styles.creaseRowDivider]}>
        {nonStriker && <PlayerAvatar name={nonStriker.name} avatarUrl={nonStriker.avatarUrl} size={24} style={styles.creaseAvatar} />}
        <Text maxFontSizeMultiplier={CAP.row} style={styles.creaseName} numberOfLines={1}>{nonStriker?.name || '—'}</Text>
        <Text maxFontSizeMultiplier={CAP.row} style={styles.creaseFig}>
          {nonStriker ? (() => { const st = batStats[nonStriker.id] || { runs: 0, balls: 0 };
            const sr = srOf(nonStriker.id);
            return `${st.runs} (${st.balls})${sr ? ` · SR ${sr}` : ''}`; })() : ''}
        </Text>
      </View>

      {/* Current partnership — quiet strip between bat and bowl. */}
      {striker && nonStriker ? (
        <View style={styles.pnrRow}>
          <Text maxFontSizeMultiplier={CAP.label} style={styles.pnrLabel}>PARTNERSHIP</Text>
          <Text maxFontSizeMultiplier={CAP.row} style={styles.pnrFig}>{Math.max(0, currentScore.runs - pnrStartRuns)} <Text maxFontSizeMultiplier={CAP.row} style={styles.pnrFigSub}>({pnrBalls})</Text></Text>
        </View>
      ) : null}

      {/* Current bowler — emphasised (larger + full ink), no swap control. */}
      <View style={[styles.creaseRow, styles.creaseBowlerRow]}>
        {currentBowler && <PlayerAvatar name={currentBowler.name} avatarUrl={currentBowler.avatarUrl} size={24} style={styles.creaseAvatar} />}
        <Text maxFontSizeMultiplier={CAP.row} style={[styles.creaseName, styles.creaseStriker]} numberOfLines={1}>{currentBowler?.name || 'Select bowler'}</Text>
        <Text maxFontSizeMultiplier={CAP.row} style={[styles.creaseFig, styles.creaseFigLit]}>{bowlerStats}</Text>
      </View>

      {/* Previous over's bowler — quieter row, for at-a-glance context. */}
      {prevBowler ? (
        <View style={styles.creaseRow}>
          <PlayerAvatar name={prevBowler.name} avatarUrl={prevBowler.avatarUrl} size={24} style={styles.creaseAvatar} />
          <Text maxFontSizeMultiplier={CAP.row} style={styles.creaseName} numberOfLines={1}>{prevBowler.name}</Text>
          <Text maxFontSizeMultiplier={CAP.row} style={styles.creaseFig}>{figFor(prevBowler.id)}</Text>
        </View>
      ) : null}
    </View>
  );
}

// Extras + UNDO, the runs grid, WICKET, MORE OPTIONS — or, once it's over, the result and its actions.
export function ScoringControls({ sc }) {
  const {
    DS, canUndo, freeHit, handleScore, lastBall, matchComplete, matchData, matchResult, mvp, navigation,
    openOtherRuns, openRunOut, saving, setExtraPrompt, setMorePrompt, setWicketPrompt, shareScore, styles,
    undoLastBall, undoing,
  } = sc;
  return (
    <>
      {/* ── EXTRAS ROW — tap for +runs (wide 2, no-ball 4, etc.). Penalty 5 used
          to sit here too, but it's a rare call (helmet hit) that was taking a
          sixth of a row the scorer hits every over — it lives in MORE OPTIONS
          now, and the four extras get the width instead. ── */}
      {!matchComplete &&
      <View style={[styles.extraRow, saving && styles.busyBlock]} pointerEvents={saving ? 'none' : 'auto'}>
          <TouchableOpacity
            style={[styles.extraBtn, styles.undoBtn, (!canUndo || undoing) && { opacity: 0.4 }]}
            hitSlop={EXTRA_HIT}
            accessibilityRole="button" accessibilityLabel="Undo the last delivery"
            onPress={undoLastBall} disabled={!canUndo || undoing}>
            <Icon name="undo-variant" size={15} color={DS.coral} />
            {/* No adjustsFontSizeToFit: it clips the text outright on Android
                rather than shrinking it, which is how this label ended up
                reading "UND" on some devices. The label is short and the box
                is wide (flex 2) — one fixed size fits every case it has. */}
            <Text maxFontSizeMultiplier={CAP.label} style={[styles.extraBtnText, styles.undoBtnText]} numberOfLines={1}>
              UNDO{lastBall ? ` ${lastBall}` : ''}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.extraBtn} hitSlop={EXTRA_HIT} onPress={() => setExtraPrompt('wide')}
            accessibilityRole="button" accessibilityLabel="Wide, add runs">
            <Text maxFontSizeMultiplier={CAP.label} style={[styles.extraBtnText, { color: DS.coral }]}>WD +</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.extraBtn} hitSlop={EXTRA_HIT} onPress={() => setExtraPrompt('noball')}
            accessibilityRole="button" accessibilityLabel="No ball, add runs">
            <Text maxFontSizeMultiplier={CAP.label} style={[styles.extraBtnText, { color: DS.coral }]}>NB +</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.extraBtn} hitSlop={EXTRA_HIT} onPress={() => setExtraPrompt('bye')}
            accessibilityRole="button" accessibilityLabel="Byes, add runs">
            <Text maxFontSizeMultiplier={CAP.label} style={styles.extraBtnText}>BYE +</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.extraBtn} hitSlop={EXTRA_HIT} onPress={() => setExtraPrompt('legbye')}
            accessibilityRole="button" accessibilityLabel="Leg byes, add runs">
            <Text maxFontSizeMultiplier={CAP.label} style={styles.extraBtnText}>LB +</Text>
          </TouchableOpacity>
        </View>
      }

      {/* ── RUNS GRID (0-6) — flexes to fill ── */}
      {!matchComplete &&
      <View style={[styles.grid, saving && styles.busyBlock]} pointerEvents={saving ? 'none' : 'auto'}>
          <View style={styles.gridRow}>
            <TouchableOpacity style={[styles.gridBtn, styles.gridBtnDot]} onPress={() => handleScore(0)} onLongPress={openOtherRuns}
              accessibilityRole="button"
              accessibilityLabel="Dot ball, no run"
              accessibilityHint="Hold for 5, 7 or more runs">
              <Text maxFontSizeMultiplier={CAP.fixed} style={styles.gridBtnNum}>0</Text><Text maxFontSizeMultiplier={CAP.label} style={styles.gridBtnLabel}>DOT</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.gridBtn, styles.gridBtnDot]} onPress={() => handleScore(1)} onLongPress={openOtherRuns}
              accessibilityRole="button"
              accessibilityLabel="One run"
              accessibilityHint="Hold for 5, 7 or more runs">
              <Text maxFontSizeMultiplier={CAP.fixed} style={styles.gridBtnNum}>1</Text><Text maxFontSizeMultiplier={CAP.label} style={styles.gridBtnLabel}>SINGLE</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.gridBtn, styles.gridBtnDot]} onPress={() => handleScore(2)} onLongPress={openOtherRuns}
              accessibilityRole="button"
              accessibilityLabel="Two runs"
              accessibilityHint="Hold for 5, 7 or more runs">
              <Text maxFontSizeMultiplier={CAP.fixed} style={styles.gridBtnNum}>2</Text><Text maxFontSizeMultiplier={CAP.label} style={styles.gridBtnLabel}>DOUBLE</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.gridRow}>
            <TouchableOpacity style={[styles.gridBtn, styles.gridBtnDot]} onPress={() => handleScore(3)} onLongPress={openOtherRuns}
              accessibilityRole="button"
              accessibilityLabel="Three runs"
              accessibilityHint="Hold for 5, 7 or more runs">
              <Text maxFontSizeMultiplier={CAP.fixed} style={styles.gridBtnNum}>3</Text><Text maxFontSizeMultiplier={CAP.label} style={styles.gridBtnLabel}>TRIPLE</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.gridBtn, styles.gridBtnFour]} onPress={() => handleScore(4)} onLongPress={openOtherRuns}
              accessibilityRole="button"
              accessibilityLabel="Four"
              accessibilityHint="Hold for 5, 7 or more runs">
              <Text maxFontSizeMultiplier={CAP.fixed} style={[styles.gridBtnNum, { color: DS.bg }]}>4</Text><Text maxFontSizeMultiplier={CAP.label} style={[styles.gridBtnLabel, { color: DS.bg, opacity: 0.75 }]}>FOUR</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.gridBtn, styles.gridBtnSix]} onPress={() => handleScore(6)} onLongPress={openOtherRuns}
              accessibilityRole="button"
              accessibilityLabel="Six"
              accessibilityHint="Hold for 5, 7 or more runs">
              <Text maxFontSizeMultiplier={CAP.fixed} style={[styles.gridBtnNum, { color: DS.bg }]}>6</Text><Text maxFontSizeMultiplier={CAP.label} style={[styles.gridBtnLabel, { color: DS.bg, opacity: 0.75 }]}>SIX</Text>
            </TouchableOpacity>
          </View>
        </View>
      }

      {/* ── WICKET — full width, always visible; asks the dismissal type ── */}
      {!matchComplete &&
      <TouchableOpacity style={[styles.wicketBtn, saving && styles.busyBlock]}
        disabled={saving}
        accessibilityRole="button" accessibilityLabel="Record a wicket"
        onPress={() => freeHit ? openRunOut() : setWicketPrompt(true)}>
        <Image source={require('../../assets/icons/out.png')} style={[styles.wicketIcon, { tintColor: DS.onBlue }]} />
        <Text maxFontSizeMultiplier={CAP.label} style={styles.wicketBtnText}>WICKET{freeHit ? ' (RUN OUT ONLY)' : ''}</Text>
      </TouchableOpacity>
      }

      {/* ── MORE OPTIONS — secondary in-play actions (Change bowler, Retire).
          Always tappable; each action inside is gated on its own. ── */}
      {!matchComplete &&
      <TouchableOpacity accessibilityRole="button" style={styles.changeBowlerBtn} onPress={() => setMorePrompt(true)}>
        <Icon name="dots-horizontal" size={18} color={DS.lime} />
        <Text maxFontSizeMultiplier={CAP.label} style={styles.changeBowlerText}>MORE OPTIONS</Text>
      </TouchableOpacity>
      }

      {/* END INNINGS / MATCH now lives in the ⚙ settings sheet (top-right),
          gated behind a reason picker. */}

      {/* ── MATCH COMPLETE ACTIONS ── */}
      {matchComplete &&
      <View style={styles.completeActions}>
          <View style={styles.resultCard}>
            <Text style={styles.resultCardText}>{matchResult}</Text>
            {mvp && !/no result|abandon/i.test(String(matchResult || '')) &&
              <View style={styles.mvpRow}>
                <Icon name="star-circle" size={18} color={DS.lime} />
                <Text style={styles.mvpText}>
                  Player of the Match: <Text maxFontSizeMultiplier={CAP.label} style={styles.mvpName}>{mvp.name}</Text>
                  {'  '}<Text maxFontSizeMultiplier={CAP.label} style={styles.mvpStat}>({mvp.runs} runs{mvp.wickets ? `, ${mvp.wickets} wkt${mvp.wickets > 1 ? 's' : ''}` : ''})</Text>
                </Text>
              </View>
            }
          </View>
          <TouchableOpacity accessibilityRole="button"
          style={[styles.completeBtn, { backgroundColor: DS.blueDeep }]}
          onPress={() => navigation.navigate('Scorecard', { matchId: matchData.id })}>

            <Icon name="clipboard-list-outline" size={18} color={DS.onBlue} />
            <Text style={[styles.completeBtnText, { color: DS.onBlue }]}>VIEW SCORECARD</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={[styles.completeBtn, { backgroundColor: fixed.whatsapp }]} onPress={shareScore}>
            <Icon name="whatsapp" size={18} color={DS.white} />
            <Text style={[styles.completeBtnText, { color: DS.white }]}>SHARE SCORE</Text>
          </TouchableOpacity>
          <MatchPhotos matchId={matchData?.id} style={{ marginTop: 10 }} />
        </View>
      }
    </>
  );
}
