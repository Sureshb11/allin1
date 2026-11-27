// Before the first ball: pick the openers and the opening bowler.
//
// Split out of ScoringScreen.js with no change in behaviour: the JSX is as it
// was, and every value it reads comes from the screen's `sc` object (state,
// setters, handlers, styles). The screen still owns all of it.
import { Dimensions, ScrollView, StatusBar, Text, TouchableOpacity, View } from 'react-native';
import { SheetModal } from '../../components/SheetModal';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { roleLabel } from '../../utils/squadOrder';
import { Steps } from '../../components/ui';
import { space } from '../../theme/tokens';

export function SetupScreen({ sc }) {
  const {
    DS, isInnings2, superOver, battingTeamName, battingXI, bowlingTeamName, bowlingXI, canStart, currentBowler, inningsLabel,
    isDark, navigation, nonStriker, setCurrentBowler, setNonStriker, setScoringReady, setSetupSelecting,
    setStriker, setup, setupSelecting, striker, styles,
  } = sc;
  return (
    <>
      <View style={styles.root}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />

        {/* Header */}
        <View style={setup.header}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" hitSlop={8} onPress={() => navigation.goBack()} style={setup.backBtn}>
            <Icon name="arrow-left" size={22} color={DS.textPrimary} />
          </TouchableOpacity>
          <View>
            <Text style={setup.headerTitle}>SELECT PLAYERS</Text>
            <Text style={setup.headerSub}>{battingTeamName} vs {bowlingTeamName}</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={setup.body}>
          {/* Step 3 of starting a match — the strip Start match and Toss & XI
              showed. Not for the second innings or a Super Over: that's a
              restart mid-match, not the opening flow. */}
          {!isInnings2 && !superOver && <Steps current={2} style={{ marginBottom: space.lg }} />}
          {/* Innings banner */}
          <View style={setup.inningsBanner}>
            <Icon name="cricket" size={16} color={DS.lime} />
            <Text style={setup.inningsText}>
              {battingTeamName || 'Batting Team'} — {inningsLabel}
            </Text>
          </View>

          
          {/* Setup Slots Redesign */}
          <View style={setup.slotsContainer}>
            <View style={setup.batterSlots}>
              <TouchableOpacity accessibilityRole="button" style={setup.slotCard} activeOpacity={0.7} onPress={() => setSetupSelecting('striker')}>
                <Text style={setup.slotLabel}>STRIKER</Text>
                {striker ? (
                  <View style={setup.slotFilled}>
                    <View style={[setup.slotAvatar, { backgroundColor: DS.lime }]}><Text style={[setup.slotAvatarText, {color: DS.bg}]}>{striker.name.charAt(0)}</Text></View>
                    <Text style={setup.slotName} numberOfLines={1}>{striker.name}</Text>
                    <Icon name="cricket" size={16} color={DS.textMuted} />
                  </View>
                ) : (
                  <View style={setup.slotEmpty}><Icon name="plus" size={16} color={DS.textMuted} /><Text style={setup.slotEmptyText}>Select</Text></View>
                )}
              </TouchableOpacity>

              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Swap strike" hitSlop={8} style={setup.swapBtn} activeOpacity={0.7} onPress={() => {
                const t = striker; setStriker(nonStriker); setNonStriker(t);
              }}>
                <Icon name="swap-vertical" size={20} color={DS.textPrimary} />
              </TouchableOpacity>

              <TouchableOpacity accessibilityRole="button" style={setup.slotCard} activeOpacity={0.7} onPress={() => setSetupSelecting('nonstriker')}>
                <Text style={setup.slotLabel}>NON-STRIKER</Text>
                {nonStriker ? (
                  <View style={setup.slotFilled}>
                    <View style={[setup.slotAvatar, { backgroundColor: DS.surfaceHighest }]}><Text style={setup.slotAvatarText}>{nonStriker.name.charAt(0)}</Text></View>
                    <Text style={setup.slotName} numberOfLines={1}>{nonStriker.name}</Text>
                    <Icon name="cricket" size={16} color={DS.textMuted} />
                  </View>
                ) : (
                  <View style={setup.slotEmpty}><Icon name="plus" size={16} color={DS.textMuted} /><Text style={setup.slotEmptyText}>Select</Text></View>
                )}
              </TouchableOpacity>
            </View>

            <TouchableOpacity accessibilityRole="button" style={[setup.slotCard, { marginTop: 16 }]} activeOpacity={0.7} onPress={() => setSetupSelecting('bowler')}>
              <Text style={setup.slotLabel}>OPENING BOWLER</Text>
              {currentBowler ? (
                <View style={setup.slotFilled}>
                  <View style={[setup.slotAvatar, { backgroundColor: DS.coral }]}><Text style={[setup.slotAvatarText, {color: DS.bg}]}>{currentBowler.name.charAt(0)}</Text></View>
                  <Text style={setup.slotName} numberOfLines={1}>{currentBowler.name}</Text>
                  <Icon name="baseball" size={16} color={DS.textMuted} />
                </View>
              ) : (
                <View style={setup.slotEmpty}><Icon name="plus" size={16} color={DS.textMuted} /><Text style={setup.slotEmptyText}>Select Bowler</Text></View>
              )}
            </TouchableOpacity>
          </View>
          
          {/* Summary */}
          {canStart &&
          <View style={setup.summary}>
              <View style={setup.summaryRow}>
                <Icon name="crosshairs-gps" size={14} color={DS.lime} />
                <Text style={setup.summaryText}><Text style={{ color: DS.lime }}>Striker:</Text> {striker.name}</Text>
              </View>
              <View style={setup.summaryRow}>
                <Icon name="account" size={14} color={DS.textMuted} />
                <Text style={setup.summaryText}><Text style={{ color: DS.textVariant }}>Non-striker:</Text> {nonStriker.name}</Text>
              </View>
              <View style={setup.summaryRow}>
                <Icon name="weather-windy" size={14} color={DS.coral} />
                <Text style={setup.summaryText}><Text style={{ color: DS.coral }}>Bowler:</Text> {currentBowler.name}</Text>
              </View>
            </View>
          }

          <View style={{ height: 120 }} />
        </ScrollView>

        {/* Start Scoring CTA */}
        <View style={setup.footer}>
          <TouchableOpacity accessibilityRole="button"
            style={[setup.startBtn, !canStart && setup.startBtnDisabled]}
            onPress={() => canStart && setScoringReady(true)}
            disabled={!canStart}>
            
            <Icon name="play-circle" size={22} color={canStart ? DS.onBlue : DS.textMuted} />
            <Text style={[setup.startBtnText, !canStart && { color: DS.textMuted }]}>
              START SCORING
            </Text>
          </TouchableOpacity>
          {!canStart &&
          <Text style={setup.hintText}>Select striker, non-striker and bowler to continue</Text>
          }
        </View>

      <SheetModal visible={!!setupSelecting} transparent animationType="slide" onRequestClose={() => setSetupSelecting(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHandle} />
            <Text style={styles.modalTitle}>
              Select {setupSelecting === 'striker' ? 'Striker' : setupSelecting === 'nonstriker' ? 'Non-Striker' : 'Bowler'}
            </Text>
            <Text style={styles.modalSub}>
              {setupSelecting === 'bowler' ? bowlingTeamName : battingTeamName}
            </Text>
            <ScrollView style={{ maxHeight: Dimensions.get('window').height * 0.6, marginTop: 10 }}>
              {(setupSelecting === 'bowler' ? bowlingXI : battingXI).map(p => {
                // filter out already selected for the other slot
                if (setupSelecting === 'striker' && nonStriker?.id === p.id) return null;
                if (setupSelecting === 'nonstriker' && striker?.id === p.id) return null;
                
                return (
                  <TouchableOpacity accessibilityRole="button" key={p.id} style={setup.modalRow} onPress={() => {
                    if (setupSelecting === 'striker') setStriker(p);
                    if (setupSelecting === 'nonstriker') setNonStriker(p);
                    if (setupSelecting === 'bowler') setCurrentBowler(p);
                    setSetupSelecting(null);
                  }}>
                    <View style={setup.modalAvatar}>
                      <Text style={setup.modalAvatarText}>{p.name.charAt(0)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={setup.modalRowName}>{p.name}</Text>
                      {/* Folded, and silent when the role says nothing. */}
                      {!!roleLabel(p.role, 'cricket') && <Text style={setup.modalRowRole}>{roleLabel(p.role, 'cricket')}</Text>}
                    </View>
                    <Icon name="chevron-right" size={20} color={DS.textMuted} />
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <TouchableOpacity accessibilityRole="button" style={styles.modalClose} onPress={() => setSetupSelecting(null)}>
              <Text style={styles.modalCloseText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SheetModal>
      </View>
    </>
  );
}
