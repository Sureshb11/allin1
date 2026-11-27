// The scoreboard header: top bar, score, this-over tracker and sync / ball-intelligence state.
//
// Split out of ScoringScreen.js with no change in behaviour: the JSX is as it
// was, and every value it reads comes from the screen's `sc` object (state,
// setters, handlers, styles). The screen still owns all of it.
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { haptic } from '../../utils/haptics';
import { IconButton } from '../../components/ui';
import { CAP } from './helpers';

export function Scoreboard({ sc }) {
  const {
    DS, ballsLeft, battingTeamName, betweenOvers, biEnabled, biPaused, bowlingTeamName, crr, currentScore,
    displayOver, filledOver, freeHit, inningsLabel, isInnings2, landscape, lastShot, matchComplete, matchData,
    matchResult, navigation, need, overRunsSoFar, overScrollRef, overStr, pendingShot, projected,
    renderBallDot, retryLastBall, rrr, setBiPaused, setPendingShot, setShowExitModal, setShowSettings,
    shareScore, styles, superOver, syncState, teamCodes, toggleOrientation, totalOvers,
  } = sc;
  return (
    <>
      {/* ── SCOREBOARD HEADER (compact top bar + score + this-over) ── */}
      <View style={styles.scoreboard}>
        <View style={styles.topBar}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={() => setShowExitModal(true)}>
            <Icon name="chevron-left" size={24} color={DS.textPrimary} />
          </TouchableOpacity>
          <Text maxFontSizeMultiplier={CAP.label} style={styles.topTeams} numberOfLines={1}>
            <Text maxFontSizeMultiplier={CAP.label} style={styles.topTeamActive}>{teamCodes(battingTeamName, bowlingTeamName)[0]}</Text>
            <Text maxFontSizeMultiplier={CAP.label} style={styles.topVs}>  v  </Text>
            <Text maxFontSizeMultiplier={CAP.label} style={styles.topTeamDim}>{teamCodes(battingTeamName, bowlingTeamName)[1]}</Text>
          </Text>
          {!matchComplete &&
            <View style={styles.liveTag}><View style={styles.liveDot} /><Text maxFontSizeMultiplier={CAP.fixed} style={styles.liveTagText}>LIVE</Text></View>}
          <View style={{ flex: 1 }} />
          {/* Sideways for a tripod at the boundary, or back upright. Works with
              auto-rotate off; the choice is remembered (useScoringOrientation). */}
          <IconButton
            icon={landscape ? 'phone-rotate-portrait' : 'phone-rotate-landscape'}
            label={landscape ? 'Turn to portrait' : 'Turn to landscape'}
            size={32} iconSize={16} color={DS.textVariant}
            style={{ borderRadius: styles.topBarBtn.borderRadius }}
            onPress={toggleOrientation} />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share" hitSlop={8} style={styles.topBarBtn} onPress={shareScore}>
            <Icon name="share-variant" size={16} color={DS.textVariant} />
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Settings" hitSlop={8} style={styles.topBarBtn} onPress={() => setShowSettings(true)}>
            <Icon name="cog-outline" size={16} color={DS.textVariant} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity accessibilityRole="button" activeOpacity={0.85} style={styles.sbScoreRow}
          onPress={() => matchData?.id && navigation.navigate('Scorecard', { matchId: matchData.id })}>
          <View style={{ flex: 1 }}>
            <Text maxFontSizeMultiplier={CAP.label} style={styles.sbTeam} numberOfLines={1}>
              {battingTeamName || 'Batting'}{superOver ? <Text style={{ color: DS.lime }}>{`  ·  ${inningsLabel.toUpperCase()}`}</Text> : null}
            </Text>
            <View style={styles.scoreRow}>
              <Text maxFontSizeMultiplier={CAP.fixed} style={styles.scoreMain}>{currentScore.runs}<Text maxFontSizeMultiplier={CAP.fixed} style={styles.scoreWkts}>/{currentScore.wickets}</Text></Text>
              <Text maxFontSizeMultiplier={CAP.fixed} style={styles.scoreOvers}> ({overStr}/{totalOvers})</Text>
            </View>
            {isInnings2 && !matchComplete &&
              // The single most-watched number in a chase — give it a bold pill
              // (need · balls left · required rate) instead of a quiet line.
              <View style={styles.chaseStrip}>
                <Text maxFontSizeMultiplier={CAP.label} style={styles.chaseNeed}>NEED <Text maxFontSizeMultiplier={CAP.label} style={styles.chaseBig}>{need}</Text></Text>
                <View style={styles.chaseSep} />
                <Text maxFontSizeMultiplier={CAP.label} style={styles.chaseMeta}><Text maxFontSizeMultiplier={CAP.label} style={styles.chaseNum}>{ballsLeft}</Text> ball{ballsLeft !== 1 ? 's' : ''}</Text>
                {rrr ? <><View style={styles.chaseSep} /><Text maxFontSizeMultiplier={CAP.label} style={styles.chaseMeta}>RRR <Text maxFontSizeMultiplier={CAP.label} style={styles.chaseNum}>{rrr}</Text></Text></> : null}
              </View>
            }
            {matchComplete &&
              <View style={styles.resultPill}><Text maxFontSizeMultiplier={CAP.label} style={styles.resultText}>{matchResult}</Text></View>}
          </View>
          <View style={styles.sbRatesCol}>
            <View style={styles.sbRates}>
              {/* RRR now lives in the chase pill (left); keep CRR here always.
                  Projected is 1st-innings only — in a chase the target is the
                  number that matters, and it's already in the pill. */}
              {projected != null &&
                <Text maxFontSizeMultiplier={CAP.label} style={styles.sbRate}>PROJ <Text maxFontSizeMultiplier={CAP.label} style={styles.sbRateNum}>{projected}</Text></Text>}
              <Text maxFontSizeMultiplier={CAP.label} style={styles.sbRate}>CRR <Text maxFontSizeMultiplier={CAP.label} style={styles.sbRateNumCrr}>{crr}</Text></Text>
            </View>
            <Text maxFontSizeMultiplier={CAP.label} style={styles.sbScorecardLink}>Scorecard ›</Text>
          </View>
        </TouchableOpacity>

        {/* ── THIS-OVER TRACKER — its own band so the ball chips get the full
            width to breathe, with the over's running runs called out in the
            sport accent. Tally is display-only (incl. extras), derived from
            currentOver; the server tracks legal balls/overs itself. ── */}
        <View style={styles.sbOverBox}>
          <View style={styles.sbOverMeta}>
            <View style={styles.overLabelWrap}>
              <View style={styles.overAccentTick} />
              <Text maxFontSizeMultiplier={CAP.label} style={styles.overLabel} numberOfLines={1}>{betweenOvers ? 'LAST OVER' : 'THIS OVER'}</Text>
              {freeHit && <View style={styles.freeHitPill}><Text maxFontSizeMultiplier={CAP.fixed} style={styles.freeHitText}>FREE HIT</Text></View>}
              {/* ── PER-BALL SYNC STATE ──────────────────────────────────────
                  SAVING while the write is in flight (which is also why taps are
                  being ignored), SYNCED once the server has the ball, and a
                  tappable RETRY if it was refused — the ball is NOT on the board
                  in that case, so this is the only way it gets recorded. ── */}
              {syncState.status === 'failed' ? (
                <TouchableOpacity accessibilityRole="button"
                  style={[styles.syncPill, styles.syncPillFail]}
                  onPress={retryLastBall}
                  activeOpacity={0.75}>
                  <Icon name="cloud-alert" size={11} color={DS.coral} />
                  <Text maxFontSizeMultiplier={CAP.fixed} style={[styles.syncPillText, { color: DS.coral }]}>NOT SAVED · RETRY</Text>
                </TouchableOpacity>
              ) : syncState.status !== 'idle' && (
                <View style={[styles.syncPill, syncState.status === 'saving' ? styles.syncPillSaving : styles.syncPillOk]}>
                  <Icon
                    name={syncState.status === 'saving' ? 'cloud-upload-outline' : 'cloud-check-outline'}
                    size={11}
                    color={syncState.status === 'saving' ? DS.textVariant : DS.lime} />
                  <Text maxFontSizeMultiplier={CAP.fixed} style={[styles.syncPillText, { color: syncState.status === 'saving' ? DS.textVariant : DS.lime }]}>
                    {syncState.status === 'saving' ? 'SAVING' : 'SYNCED'}
                  </Text>
                </View>
              )}
              {/* ── BALL INTELLIGENCE STATE ──────────────────────────────────
                  Only ever shown when the scorer opted in, and tappable to pause
                  it — the over rate does not care that you wanted analytics, and
                  a scorer falling behind needs to shed the optional work without
                  hunting through a settings screen. Pausing stops the prompt; it
                  does NOT stop scoring and does not discard what was captured. */}
              {biEnabled && (
                <TouchableOpacity hitSlop={8}
                  style={[styles.pillIcon, biPaused ? styles.syncPillSaving : styles.syncPillOk]}
                  onPress={() => { haptic.tick(); setBiPaused((p) => !p); }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel={biPaused ? 'Resume Ball Intelligence' : 'Pause Ball Intelligence'}>
                  <Icon name={biPaused ? 'play-circle-outline' : 'chart-scatter-plot'} size={13}
                    color={biPaused ? DS.textVariant : DS.lime} />
                </TouchableOpacity>
              )}
              {/* Reopen the last delivery's shot. The wrong wedge gets tapped, the
                  sheet gets dismissed, and until this existed the only remedy was
                  undoing a perfectly good ball to rescore it. Shown only when
                  there is actually a delivery to correct. */}
              {biEnabled && !!lastShot && !pendingShot && (
                <TouchableOpacity hitSlop={8}
                  style={[styles.pillIcon, styles.syncPillSaving]}
                  onPress={() => { haptic.tick(); setPendingShot(lastShot); }}
                  activeOpacity={0.75}
                  accessibilityRole="button"
                  accessibilityLabel="Edit the shot for the last delivery">
                  <Icon name="pencil-outline" size={13} color={DS.textVariant} />
                </TouchableOpacity>
              )}
            </View>
            <Text maxFontSizeMultiplier={CAP.label} style={styles.overSummary} numberOfLines={1}>
              <Text maxFontSizeMultiplier={CAP.label} style={styles.overSummaryRuns}>{overRunsSoFar}</Text>
              <Text maxFontSizeMultiplier={CAP.label} style={styles.overSummaryUnit}> {overRunsSoFar === 1 ? 'run' : 'runs'} · {displayOver.length} ball{displayOver.length !== 1 ? 's' : ''}</Text>
            </Text>
          </View>
          <ScrollView ref={overScrollRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.overBalls}>
            {filledOver.map((b, i) =>
            b !== null ? renderBallDot(b, i, i === displayOver.length - 1) :
            <View key={i} style={[styles.overBall, styles.overBallEmpty]}><View style={styles.overBallDot} /></View>
            )}
          </ScrollView>
        </View>
      </View>
    </>
  );
}
