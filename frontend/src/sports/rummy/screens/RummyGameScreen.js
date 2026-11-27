// RummyGameScreen — the Pool-Rummy score board (real data via /rummy).
// Settings header, per-player totals, round-by-round table, ENTER SCORE modal
// (with drop/full quick-fills), add-player & share. Winner derived server-side.

import { useState, useCallback, useMemo } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar,
  Modal, TextInput, Share, KeyboardAvoidingView, Platform,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, TextField } from '../../../components/ui';
import { radius, space, type, type as typeScale, radius as radiusScale } from '../../../theme/tokens';
import legendsApi from '../../../services/LegendsApi';
import { useTheme } from '../../../theme/ThemeContext';

import { showToast } from '../../../components/Toast';
import ScreenHeader, { HeaderAction } from '../../../components/ScreenHeader';
import EmptyState, { LoadingState } from '../../../components/EmptyState';
export default function RummyGameScreen({ navigation, route }) {
  const C = useTheme().colors;
  // Rummy/Arena screens use the brighter lime accent (per the design system).
  const A = useMemo(() => ({ ...C, lime: C.limeBright }), [C]);
  const s = useMemo(() => makeStyles(A), [A]);
  const insets = useSafeAreaInsets();
  const { gameId } = route.params || {};
  const [game, setGame] = useState(null);
  const [loading, setLoading] = useState(true);
  const [, setFailed] = useState(false);   // only !game matters for the failed state
  const [adding, setAdding] = useState(false);     // the Add player sheet
  const [newName, setNewName] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [enter, setEnter] = useState(false);
  const [vals, setVals] = useState({});           // { playerId: "score" }
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(() => {
    legendsApi.getRummyGame(gameId).then((res) => {
      setFailed(!res.success);
      if (res.success) setGame(res.data);
      setLoading(false);
    });
  }, [gameId]);

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  // A failed load spun for ever, with no header to leave by.
  if (!game) {
    return (
      <View style={s.root}>
        <ScreenHeader title="Rummy" />
        {loading
          ? <LoadingState label="Loading the score board…" />
          : <EmptyState icon="cloud-off-outline" title="Couldn't load this game" subtitle="Check your connection and try again."
              action={{ label: 'Try again', icon: 'refresh', onPress: () => { setLoading(true); refresh(); } }} />}
      </View>
    );
  }

  const activePlayers = game.players.filter((p) => !p.eliminated);
  const openEnter = () => {
    const init = {};
    activePlayers.forEach((p) => { init[p.id] = ''; });
    setVals(init);
    setEnter(true);
  };

  const submitRound = async () => {
    setSaving(true);
    const scores = activePlayers.map((p) => ({ playerId: p.id, value: parseInt(vals[p.id], 10) || 0 }));
    const res = await legendsApi.addRummyRound(gameId, scores);
    setSaving(false);
    if (res.success) { setGame(res.data); setEnter(false); }
    else showToast(res.error || 'Could not save the round.', 'error');
  };

  // Alert.prompt is iOS-only; on Android this told you to use New Game, which
  // can't add anyone to a game in progress. A small sheet works on both, and
  // a failure now says so.
  const addPlayer = () => { setMenu(false); setNewName(''); setAdding(true); };
  const submitPlayer = async () => {
    const n = newName.trim();
    if (!n) return;
    setAddBusy(true);
    const res = await legendsApi.addRummyPlayer(gameId, n);
    setAddBusy(false);
    if (!res.success) { showToast(res.error || 'Couldn’t add the player.', 'error'); return; }
    setGame(res.data);
    setAdding(false);
    showToast(`${n} joined the game`, 'success');
  };

  const shareGame = async () => {
    setMenu(false);
    const lines = game.players.map((p) => `${p.name}: ${p.total}${p.eliminated ? ' (OUT)' : ''}`).join('\n');
    try { await Share.share({ message: `🃏 ${game.name}\nPool ${game.totalScore} · ${game.roundsCompleted} rounds\n\n${lines}${game.winner ? `\n\n🏆 ${game.winner.name} wins!` : ''}` }); } catch {}
  };

  return (
    <View style={s.root}>
      <StatusBar barStyle={C.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={A.navy1} />

      {/* header */}
      <ScreenHeader
        title={game.name}
        right={<>
          <HeaderAction icon="share-variant" accessibilityLabel="Share" onPress={shareGame} />
          <HeaderAction icon="dots-vertical" accessibilityLabel="More options" onPress={() => setMenu(true)} />
        </>} />

      {/* settings strip */}
      <View style={s.settings}>
        <View style={s.setRow}><Text style={s.setItem}>Pool: <Text style={s.setVal}>{game.totalScore}</Text></Text><Text style={s.setItem}>Open drop: <Text style={s.setVal}>{game.openDrop}</Text></Text></View>
        <View style={s.setRow}><Text style={s.setItem}>Middle: <Text style={s.setVal}>{game.middleDrop}</Text></Text><Text style={s.setItem}>Full: <Text style={s.setVal}>{game.fullCount}</Text></Text></View>
        <Text style={s.rounds}>Rounds Completed: {game.roundsCompleted}</Text>
      </View>

      {/* player totals header — outside the ScrollView, so it stays put while the
          rounds scroll. It had no cell over the round-number column, so every
          player's scores sat under the wrong part of the header. */}
      <View style={s.playerRow}>
        <View style={s.roundNumHead}><Text style={s.roundNumHeadTxt}>RD</Text></View>
        {game.players.map((p) => (
          <View key={p.id} style={[s.playerCol, p.eliminated && s.playerColOut]} accessible
            accessibilityLabel={`${p.name}, ${p.total}${p.eliminated ? ', out' : `, ${game.totalScore - p.total} left`}${p.id === game.winner?.id ? ', winner' : ''}`}>
            <Text style={[s.playerName, p.eliminated && s.outName]} numberOfLines={1}>{p.name}</Text>
            <Text style={[s.playerTotal, p.eliminated ? { color: A.dangerTxt } : (p.id === game.winner?.id ? { color: A.lime } : null)]}>{p.total}</Text>
            <Text style={[s.playerLeft, p.eliminated && { color: A.dangerTxt }]}>{p.eliminated ? 'OUT' : `${game.totalScore - p.total} left`}</Text>
          </View>
        ))}
      </View>

      {/* rounds table */}
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 16 }}>
        {game.rounds.length === 0 ? (
          <EmptyState icon="cards-outline" title="No rounds yet. Tap ENTER SCORE." />
        ) : (
          game.rounds.map((r) => (
            <View key={r.id} style={s.roundRow} accessible
              accessibilityLabel={`Round ${r.roundNumber}: ${game.players.map((p) => `${p.name} ${r.scores[p.id] == null ? 'no score' : r.scores[p.id] === 0 ? 'won' : r.scores[p.id]}`).join(', ')}`}>
              <Text style={s.roundNum}>{String(r.roundNumber).padStart(2, '0')}</Text>
              {game.players.map((p) => {
                const v = r.scores[p.id];
                return <Text key={p.id} style={[s.roundCell, v === 0 ? { color: A.lime } : null]}>{v == null ? '·' : (v === 0 ? '—' : v)}</Text>;
              })}
            </View>
          ))
        )}
      </ScrollView>

      {/* footer */}
      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        {game.winner ? (
          // An icon, not 🏆 — the bundled font has no glyph for it and drew "?".
          <View style={s.winBanner} accessible accessibilityLabel={`${game.winner.name} wins`}>
            <Icon name="trophy" size={20} color={A.lime} />
            <Text style={s.winTxt}>{game.winner.name} WINS</Text>
          </View>
        ) : (
          <Button label="Enter score" size="lg" fullWidth onPress={openEnter} />
        )}
      </View>

      {/* menu */}
      <Modal visible={menu} transparent animationType="fade" onRequestClose={() => setMenu(false)}>
        <TouchableOpacity accessible={false} style={s.menuBackdrop} activeOpacity={1} onPress={() => setMenu(false)}>
          <View style={s.menu}>
            <TouchableOpacity style={s.menuItem} onPress={addPlayer} accessibilityRole="button"><Icon name="account-plus" size={18} color={A.ink} /><Text style={s.menuTxt}>Add Player</Text></TouchableOpacity>
            <TouchableOpacity style={s.menuItem} onPress={shareGame} accessibilityRole="button"><Icon name="share-variant" size={18} color={A.ink} /><Text style={s.menuTxt}>Share</Text></TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* enter score */}
      <Modal visible={enter} transparent animationType="slide" onRequestClose={() => setEnter(false)}>
        <View style={s.sheetBackdrop}>
          <TouchableOpacity accessibilityRole="button" style={{ flex: 1 }} activeOpacity={1} onPress={() => setEnter(false)} />
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={s.sheet}>
              <View style={s.grab} />
              <Text style={s.sheetTitle}>Round {game.roundsCompleted + 1} — enter scores</Text>
              <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
                {activePlayers.map((p) => (
                  <View key={p.id} style={s.entRow}>
                    <Text style={s.entName} numberOfLines={1}>{p.name}</Text>
                    <View style={s.quickRow}>
                      {[['W', 0, 'Won'], ['OD', game.openDrop, 'Open drop'], ['MD', game.middleDrop, 'Middle drop'], ['F', game.fullCount, 'Full count']].map(([lbl, val, long]) => (
                        <TouchableOpacity key={lbl} style={s.quick} onPress={() => setVals((v) => ({ ...v, [p.id]: String(val) }))}
                          accessibilityRole="button" accessibilityLabel={`${p.name}: ${long}, ${val}`}>
                          <Text style={s.quickTxt}>{lbl}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                    <TextInput
                      style={s.entInput}
                      accessibilityLabel={`${p.name}'s score`}
                      value={vals[p.id]}
                      onChangeText={(t) => setVals((v) => ({ ...v, [p.id]: t.replace(/[^0-9]/g, '') }))}
                      keyboardType="number-pad" placeholder="0" placeholderTextColor={A.inkDim} maxLength={3}
                    />
                  </View>
                ))}
              </ScrollView>
              <Button label="Save round" size="lg" fullWidth loading={saving} onPress={submitRound} style={{ marginTop: space.md }} />
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* add player */}
      <Modal visible={adding} transparent animationType="slide" onRequestClose={() => setAdding(false)}>
        <View style={s.sheetBackdrop}>
          <TouchableOpacity accessibilityRole="button" style={{ flex: 1 }} activeOpacity={1} onPress={() => setAdding(false)} accessibilityLabel="Close" />
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <View style={[s.sheet, { gap: space.md }]}>
              <View style={s.grab} />
              <Text style={s.sheetTitle}>Add a player</Text>
              <TextField label="Name" value={newName} onChangeText={setNewName} autoFocus autoCapitalize="words"
                returnKeyType="done" onSubmitEditing={submitPlayer} placeholder="Their name" />
              <Button label="Add to game" size="lg" fullWidth loading={addBusy} disabled={!newName.trim()} onPress={submitPlayer} />
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (A) => StyleSheet.create({
  root: { flex: 1, backgroundColor: A.navy1 },  // ScreenHeader clears the status bar
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingTop: 6, paddingBottom: 8 },
  iconBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: A.ink, fontSize: typeScale.headline.fontSize, fontWeight: '800', marginHorizontal: 4 },

  settings: { backgroundColor: A.navy2, paddingHorizontal: 18, paddingVertical: 10, gap: 4 },
  setRow: { flexDirection: 'row', justifyContent: 'space-between' },
  setItem: { color: A.inkDim, fontSize: typeScale.footnote.fontSize },
  setVal: { color: A.ink, fontWeight: '800' },
  rounds: { color: A.lime, fontSize: typeScale.footnote.fontSize, fontWeight: '800', textAlign: 'center', marginTop: 2 },

  playerRow: { flexDirection: 'row', backgroundColor: A.cell, borderBottomWidth: 1, borderBottomColor: A.line },
  playerCol: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRightWidth: 1, borderRightColor: A.line },
  playerColOut: { backgroundColor: A.tintDanger },
  // Same width as each round row's number column, so the columns line up.
  roundNumHead: { width: 40, alignItems: 'center', justifyContent: 'center', borderRightWidth: 1, borderRightColor: A.line },
  roundNumHeadTxt: { ...type.micro, color: A.inkDim },
  playerName: { color: A.ink, fontSize: typeScale.footnote.fontSize, fontWeight: '800' },
  outName: { color: A.dangerTxt, textDecorationLine: 'line-through' },
  playerTotal: { color: A.ink, fontSize: typeScale.title2.fontSize, fontWeight: '900', marginTop: 2 },
  playerLeft: { ...type.micro, letterSpacing: 0, color: A.inkDim, marginTop: 1 },

  empty: { alignItems: 'center', paddingTop: 60, gap: 10 },
  emptyTxt: { color: A.inkDim, fontSize: typeScale.footnote.fontSize },
  roundRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, borderBottomWidth: 1, borderBottomColor: A.line },
  roundNum: { width: 40, textAlign: 'center', color: A.inkDim, fontSize: typeScale.callout.fontSize, fontWeight: '800' },
  roundCell: { flex: 1, textAlign: 'center', color: A.ink, fontSize: typeScale.body.fontSize, fontWeight: '700' },

  footer: { padding: 16, borderTopWidth: 1, borderTopColor: A.line },
  winBanner: { flexDirection: 'row', gap: space.sm, justifyContent: 'center', backgroundColor: A.cellHi, borderRadius: radius.full, paddingVertical: space.lg, alignItems: 'center' },
  winTxt: { color: A.lime, fontSize: typeScale.headline.fontSize, fontWeight: '900' },

  menuBackdrop: { flex: 1, backgroundColor: A.overlay },
  menu: { position: 'absolute', top: 90, right: 12, backgroundColor: A.cell, borderRadius: radiusScale.md, paddingVertical: 6, minWidth: 180, borderWidth: 1, borderColor: A.line },
  menuItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13 },
  menuTxt: { color: A.ink, fontSize: typeScale.subhead.fontSize, fontWeight: '600' },

  sheetBackdrop: { flex: 1, backgroundColor: A.overlay },
  sheet: { backgroundColor: A.navy2, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, paddingBottom: 26 },
  grab: { width: 40, height: 4, borderRadius: radiusScale.full, backgroundColor: A.cellHi, alignSelf: 'center', marginBottom: 12 },
  sheetTitle: { color: A.ink, fontSize: typeScale.body.fontSize, fontWeight: '800', marginBottom: 12 },
  entRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8 },
  entName: { width: 70, color: A.ink, fontSize: typeScale.callout.fontSize, fontWeight: '700' },
  quickRow: { flexDirection: 'row', gap: 6, flex: 1 },
  quick: { flex: 1, backgroundColor: A.cell, borderRadius: radiusScale.sm, paddingVertical: 8, alignItems: 'center', borderWidth: 1, borderColor: A.line },
  quickTxt: { color: A.lime, fontSize: typeScale.caption.fontSize, fontWeight: '800' },
  entInput: { width: 54, backgroundColor: A.cell, borderRadius: radiusScale.sm, paddingVertical: 8, textAlign: 'center', color: A.ink, fontSize: typeScale.body.fontSize, fontWeight: '800', borderWidth: 1, borderColor: A.line },
  saveBtn: { backgroundColor: A.lime, borderRadius: radiusScale.lg, paddingVertical: 15, alignItems: 'center', marginTop: 14 },
  saveTxt: { color: A.navy0, fontSize: typeScale.subhead.fontSize, fontWeight: '900' },
});
