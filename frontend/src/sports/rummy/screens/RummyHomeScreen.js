// RummyHomeScreen — entry for the Pool-Rummy score board.
// Start a new game or continue/view existing ones (real data via /rummy).

import { useState, useCallback, useMemo } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, TextInput,
  KeyboardAvoidingView, Platform, RefreshControl,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { showToast } from '../../../components/Toast';
import { Skeleton } from '../../../components/ui';
import { radius, space, type, type as typeScale, radius as radiusScale } from '../../../theme/tokens';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import SportIcon from '../../../components/SportIcon';
import SportSwitcher from '../../../components/SportSwitcher';
import legendsApi from '../../../services/LegendsApi';
import { useTheme } from '../../../theme/ThemeContext';

import EmptyState from '../../../components/EmptyState';
export default function RummyHomeScreen({ navigation }) {
  const C = useTheme().colors;
  // Rummy/Arena screens use the brighter lime accent (per the design system).
  const A = useMemo(() => ({ ...C, lime: C.limeBright }), [C]);
  const s = useMemo(() => makeStyles(A), [A]);
  const insets = useSafeAreaInsets();
  const [games, setGames] = useState([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [roster, setRoster] = useState([]);
  const [newPlayer, setNewPlayer] = useState('');
  const [adding, setAdding] = useState(false);

  const loadRoster = useCallback(() => {
    legendsApi.getRummyRosterPlayers().then((res) => setRoster(res?.data || []));
  }, []);

  // A failed load read as "No games yet". Games already on screen stay.
  const loadGames = useCallback(() => {
    setLoading(true);
    return legendsApi.getRummyGames().then((res) => {
      setFailed(!res?.success);
      if (res?.success) setGames(res.data || []);
      setLoading(false);
    });
  }, []);
  useFocusEffect(useCallback(() => { loadGames(); loadRoster(); }, [loadGames, loadRoster]));
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => { setRefreshing(true); loadRoster(); await loadGames(); setRefreshing(false); };

  const addPlayer = async () => {
    const name = newPlayer.trim();
    if (!name || adding) return;
    if (roster.some((p) => p.name.toLowerCase() === name.toLowerCase())) { setNewPlayer(''); return; }
    setAdding(true);
    const res = await legendsApi.addRummyRosterPlayer(name);
    setAdding(false);
    if (res.success && res.data) {
      setRoster((cur) => (cur.some((p) => p.id === res.data.id) ? cur : [...cur, res.data]));
      setNewPlayer('');
    }
  };

  // A tap on a chip removed the player at once, with no label and no way back.
  // Now it says what it does, and offers Undo (re-adding them) for 5s.
  const removePlayer = async (p) => {
    setRoster((cur) => cur.filter((x) => x.id !== p.id));
    // Synthetic `game:<name>` ids come from past-game history (no roster row to delete).
    const synthetic = typeof p.id === 'string' && p.id.startsWith('game:');
    if (!synthetic) await legendsApi.deleteRummyRosterPlayer(p.id);
    showToast(`Removed ${p.name}`, 'info', 5000, {
      haptic: false,
      action: { label: 'Undo', onPress: async () => {
        if (synthetic) { setRoster((cur) => (cur.some((x) => x.id === p.id) ? cur : [...cur, p])); return; }
        const res = await legendsApi.addRummyRosterPlayer(p.name);
        if (res.success && res.data) setRoster((cur) => (cur.some((x) => x.id === res.data.id) ? cur : [...cur, res.data]));
        else showToast(res.error || `Couldn’t add ${p.name} back`, 'error');
      } },
    });
  };

  return (
    <View style={[s.root, { paddingTop: insets.top }]}>
      {/* Theme-aware: the surface is white on the light theme, so light-content
          would render the clock/battery white-on-white (invisible). */}
      <StatusBar barStyle={C.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={A.navy1} />
      <View style={s.header}>
        <SportIcon id="rummy" size={22} color={A.lime} />
        <Text style={s.title}>RUMMY</Text>
      </View>

      {/* The "add a player" field sits mid-page; the keyboard used to cover it. */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={A.lime} colors={[A.lime]} />}
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
        <View style={{ marginBottom: 16 }}>
          <SportSwitcher navigation={navigation} current={{ id: 'rummy', name: 'Rummy', icon: 'cards-playing-outline' }} />
        </View>

        <TouchableOpacity accessibilityRole="button" style={s.cta} activeOpacity={0.9} onPress={() => navigation.navigate('RummyNewGame')}>
          <View style={s.ctaIcon}><Icon name="plus" size={26} color={A.navy0} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.ctaTitle}>Start New Game</Text>
            <Text style={s.ctaSub}>Pool rummy · set scores & players</Text>
          </View>
          <Icon name="chevron-right" size={24} color={A.navy0} />
        </TouchableOpacity>

        <Text style={s.sectionTitle}>Players</Text>
        <Text style={s.sectionHint}>Add the people who play. They’ll be ready to pick when you start a game.</Text>
        <View style={s.addRow}>
          <TextInput
            style={s.input}
            value={newPlayer}
            onChangeText={setNewPlayer}
            onSubmitEditing={addPlayer}
            placeholder="Add a player name"
            placeholderTextColor={A.inkDim}
            returnKeyType="done"
            blurOnSubmit={false}
          />
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add player" hitSlop={8} style={[s.addBtn, (!newPlayer.trim() || adding) && { opacity: 0.5 }]} onPress={addPlayer} disabled={!newPlayer.trim() || adding}>
            <Icon name="plus" size={22} color={A.navy0} />
          </TouchableOpacity>
        </View>
        {roster.length === 0 ? (
          <Text style={s.hint}>No players yet. Add at least two to start a game.</Text>
        ) : (
          <View style={s.chips}>
            {roster.map((p) => (
              <TouchableOpacity key={p.id} style={s.chip} activeOpacity={0.7} onPress={() => removePlayer(p)}
                accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`}>
                <Text numberOfLines={1} style={s.chipTxt}>{p.name}</Text>
                <Icon name="close" size={14} color={A.inkDim} />
              </TouchableOpacity>
            ))}
          </View>
        )}

        <Text style={s.sectionTitle}>Your Games</Text>
        {loading && !games.length ? (
          <Skeleton.List rows={3} card avatar={0} />
        ) : failed && !games.length ? (
          <EmptyState compact icon="cloud-off-outline" title="Couldn't load your games" subtitle="Check your connection and try again."
            action={{ label: 'Try again', icon: 'refresh', onPress: loadGames }} />
        ) : games.length === 0 ? (
          <EmptyState icon="cards-playing-outline" title="No games yet. Start one above." />
        ) : (
          games.map((g) => (
            <TouchableOpacity key={g.id} style={s.gameCard} activeOpacity={0.85}
              onPress={() => navigation.navigate('RummyGame', { gameId: g.id })}
              accessibilityRole="button"
              accessibilityLabel={`${g.name}, ${g.players.length} players, ${g.roundsCompleted} rounds, pool ${g.totalScore}${g.winner ? `, won by ${g.winner.name}` : ', active'}`}>
              <View style={{ flex: 1 }}>
                <Text style={s.gameName} numberOfLines={1}>{g.name}</Text>
                <Text style={s.gameMeta}>
                  {g.players.length} players · {g.roundsCompleted} rounds · pool {g.totalScore}
                </Text>
              </View>
              {g.winner
                ? <View style={s.wonPill}><Icon name="trophy" size={12} color={A.navy0} /><Text numberOfLines={1} style={s.wonTxt}>{g.winner.name}</Text></View>
                : <View style={s.livePill}><Text style={s.liveTxt}>ACTIVE</Text></View>}
            </TouchableOpacity>
          ))
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const makeStyles = (A) => StyleSheet.create({
  root: { flex: 1, backgroundColor: A.navy1 },   // top inset applied in render (was a fixed 44)
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 10 },
  backBtn: { width: 38, height: 38, borderRadius: radiusScale.md, backgroundColor: A.cell, alignItems: 'center', justifyContent: 'center', marginRight: 2 },
  title: { fontSize: typeScale.title3.fontSize, fontWeight: '900', color: A.ink, letterSpacing: 0.6 },

  cta: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: A.lime, borderRadius: radiusScale.xl, padding: 18 },
  ctaIcon: { width: 44, height: 44, borderRadius: radiusScale.md, backgroundColor: A.navy0 + '1F', alignItems: 'center', justifyContent: 'center' },
  ctaTitle: { color: A.navy0, fontSize: typeScale.headline.fontSize, fontWeight: '900' },
  // navy0 is the theme's on-lime ink (white on light's deep-green card,
  // near-black on dark's bright-green) — a hardcoded dark value was
  // illegible on the light theme.
  ctaSub: { color: A.navy0 + 'B3', fontSize: typeScale.caption.fontSize, fontWeight: '600', marginTop: 2 },

  sectionTitle: { color: A.ink, fontSize: typeScale.body.fontSize, fontWeight: '800', marginTop: 22, marginBottom: 4 },
  sectionHint: { color: A.inkDim, fontSize: typeScale.caption.fontSize, marginBottom: 12 },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  input: { flex: 1, backgroundColor: A.navy2, borderRadius: radiusScale.md, paddingHorizontal: 14, paddingVertical: 12, color: A.ink, fontSize: typeScale.subhead.fontSize, borderWidth: 1, borderColor: A.line },
  addBtn: { width: 46, height: 46, borderRadius: radiusScale.md, backgroundColor: A.lime, alignItems: 'center', justifyContent: 'center' },
  hint: { color: A.inkDim, fontSize: typeScale.footnote.fontSize, marginTop: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: A.cellHi, borderRadius: radiusScale.xl, paddingHorizontal: 12, paddingVertical: 7 },
  chipTxt: { color: A.ink, fontSize: typeScale.callout.fontSize, fontWeight: '600' },
  empty: { alignItems: 'center', paddingVertical: 30, gap: 8 },
  emptyTxt: { color: A.inkDim, fontSize: typeScale.footnote.fontSize },

  gameCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: A.cell, borderRadius: radiusScale.lg, padding: 14, marginBottom: 10, borderWidth: 1, borderColor: A.line },
  gameName: { color: A.ink, fontSize: typeScale.subhead.fontSize, fontWeight: '800' },
  gameMeta: { color: A.inkDim, fontSize: typeScale.caption.fontSize, marginTop: 2 },
  livePill: { backgroundColor: A.tintAccent, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: space.xs },
  liveTxt: { ...type.micro, color: A.lime },
  wonPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: A.lime, borderRadius: radiusScale.sm, paddingHorizontal: 9, paddingVertical: 4 },
  wonTxt: { ...type.micro, fontWeight: '900', color: A.navy0 },
});
