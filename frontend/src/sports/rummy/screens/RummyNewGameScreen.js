// RummyNewGameScreen — configure a new Pool-Rummy game (name, scores, players).

import { useState, useEffect, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, StatusBar, TextInput, KeyboardAvoidingView, Platform } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../../../components/ui';
import legendsApi from '../../../services/LegendsApi';
import { useTheme } from '../../../theme/ThemeContext';

import { showToast } from '../../../components/Toast';
import ScreenHeader from '../../../components/ScreenHeader';
import { type as typeScale, radius as radiusScale } from '../../../theme/tokens';
// Module scope. Declared inside the screen these were a new component type on
// every keystroke, so React remounted the TextInput instead of updating it —
// the class of bug that makes a field drop focus mid-typing.
const NumField = ({ label, value, onChange, s }) => (
  <View style={s.numField}>
    <Text style={s.numLabel}>{label}</Text>
    <TextInput
      style={s.numInput}
      accessibilityLabel={label}
      value={value}
      onChangeText={(t) => onChange(t.replace(/[^0-9]/g, ''))}
      keyboardType="number-pad"
      maxLength={4}
    />
  </View>
);

const Check = ({ on, s, A }) => (
  <View style={[s.check, on && { backgroundColor: A.lime, borderColor: A.lime }]}>
    {on && <Icon name="check" size={14} color={A.navy0} />}
  </View>
);

export default function RummyNewGameScreen({ navigation }) {
  const C = useTheme().colors;
  // Rummy/Arena screens use the brighter lime accent (per the design system).
  const A = useMemo(() => ({ ...C, lime: C.limeBright }), [C]);
  const s = useMemo(() => makeStyles(A), [A]);
  const insets = useSafeAreaInsets();
  const [autoName, setAutoName] = useState(true);
  const [name, setName] = useState('');
  const [totalScore, setTotalScore] = useState('250');
  const [openDrop, setOpenDrop] = useState('25');
  const [middleDrop, setMiddleDrop] = useState('50');
  const [fullCount, setFullCount] = useState('80');
  const [adjustReentry, setAdjustReentry] = useState(false);
  const [roster, setRoster] = useState([]);       // [{ id, name }] managed on the landing screen
  const [selected, setSelected] = useState([]);   // names chosen for THIS game
  const [newPlayer, setNewPlayer] = useState('');
  const [starting, setStarting] = useState(false);

  // Load the saved roster, and pre-select the logged-in user (like the reference's "*you").
  useEffect(() => {
    legendsApi.getRummyRosterPlayers().then((res) => setRoster(res?.data || []));
    legendsApi.getMe().then((res) => {
      const u = res?.success && res.data?.user;
      const me = u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : '';
      if (me) {
        setRoster((cur) => (cur.some((p) => p.name.toLowerCase() === me.toLowerCase()) ? cur : [{ id: `me-${me}`, name: me }, ...cur]));
        setSelected((cur) => (cur.includes(me) ? cur : [me, ...cur]));
      }
    });
  }, []);

  const toggle = (nm) =>
    setSelected((cur) => (cur.includes(nm) ? cur.filter((x) => x !== nm) : [...cur, nm]));

  // Add a brand-new player: save to the roster and select for this game.
  const addPlayer = async () => {
    const n = newPlayer.trim();
    if (!n) return;
    setNewPlayer('');
    if (!roster.some((p) => p.name.toLowerCase() === n.toLowerCase())) {
      const res = await legendsApi.addRummyRosterPlayer(n);
      const added = res?.data || { id: `tmp-${n}`, name: n };
      setRoster((cur) => (cur.some((p) => p.name.toLowerCase() === n.toLowerCase()) ? cur : [...cur, added]));
    }
    setSelected((cur) => (cur.some((x) => x.toLowerCase() === n.toLowerCase()) ? cur : [...cur, n]));
  };

  const start = async () => {
    if (selected.length < 2) return showToast('Select at least 2 players.', 'info', 3400, { title: 'Add players' });
    setStarting(true);
    const res = await legendsApi.createRummyGame({
      name: autoName ? undefined : name.trim(),
      totalScore: +totalScore || 250, openDrop: +openDrop || 25,
      middleDrop: +middleDrop || 50, fullCount: +fullCount || 80,
      adjustReentry, players: selected,
    });
    setStarting(false);
    if (res.success) {
      navigation.replace('RummyGame', { gameId: res.data.id });
    } else {
      showToast(res.error || 'Could not start the game.', 'error');
    }
  };

  // The keyboard lifts the form and the START bar with it (the bar used to be
  // pinned absolutely, under the keyboard while you typed a player's name).
  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar barStyle={C.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={A.navy1} />
      <ScreenHeader title="New Game" />

      <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
        keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}>
        {/* Name */}
        <View style={s.card}>
          <Text style={s.cardTitle}>Game Name</Text>
          <TextInput
            style={[s.textInput, autoName && { opacity: 0.4 }]}
            accessibilityLabel="Game name"
            placeholder="Game Name"
            placeholderTextColor={A.inkDim}
            value={autoName ? '' : name}
            onChangeText={setName}
            editable={!autoName}
          />
          <TouchableOpacity style={s.checkRow} onPress={() => setAutoName((v) => !v)}
            accessibilityRole="checkbox" accessibilityState={{ checked: autoName }} accessibilityLabel="Use auto generated name">
            <Check s={s} A={A} on={autoName} />
            <Text style={s.checkLabel}>Use auto generated name</Text>
          </TouchableOpacity>
        </View>

        {/* Scores */}
        <View style={s.card}>
          <Text style={s.cardTitle}>Game Scores</Text>
          <View style={s.numRow}>
            <NumField s={s} label="Total score" value={totalScore} onChange={setTotalScore} />
            <NumField s={s} label="Open drop" value={openDrop} onChange={setOpenDrop} />
          </View>
          <View style={s.numRow}>
            <NumField s={s} label="Middle drop" value={middleDrop} onChange={setMiddleDrop} />
            <NumField s={s} label="Full count" value={fullCount} onChange={setFullCount} />
          </View>
          <TouchableOpacity style={s.checkRow} onPress={() => setAdjustReentry((v) => !v)}
            accessibilityRole="checkbox" accessibilityState={{ checked: adjustReentry }}
            accessibilityLabel="Adjust re-entry score to highest player score plus 1">
            <Check s={s} A={A} on={adjustReentry} />
            <Text style={s.checkLabel}>Adjust re-entry score to highest player score +1</Text>
          </TouchableOpacity>
        </View>

        {/* Players */}
        <View style={s.card}>
          <Text style={s.cardTitle}>Select Players</Text>
          <Text style={[s.hint, { marginBottom: 12 }]}>Tap to include players in this game. Add a new name to save it to your roster.</Text>
          <View style={s.addRow}>
            <TextInput
              style={[s.textInput, { flex: 1, marginBottom: 0 }]}
              placeholder="Add a new player"
              accessibilityLabel="New player name"
              placeholderTextColor={A.inkDim}
              value={newPlayer}
              onChangeText={setNewPlayer}
              onSubmitEditing={addPlayer}
              returnKeyType="done"
              blurOnSubmit={false}
            />
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Add player" hitSlop={8} style={s.addBtn} onPress={addPlayer}>
              <Icon name="plus" size={22} color={A.navy0} />
            </TouchableOpacity>
          </View>
          {roster.length === 0 ? (
            <Text style={[s.hint, { marginTop: 12 }]}>No saved players yet. Type a name above and tap +.</Text>
          ) : (
            <View style={s.chips}>
              {roster.map((p) => {
                const on = selected.includes(p.name);
                return (
                  <TouchableOpacity key={p.id} style={[s.chip, on && s.chipOn]} onPress={() => toggle(p.name)}
                    accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={p.name}>
                    <Icon name={on ? 'check' : 'plus'} size={14} color={on ? A.navy0 : A.inkDim} />
                    <Text numberOfLines={1} style={[s.chipTxt, on && s.chipTxtOn]}>{p.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
          {selected.length < 2 && (
            <Text style={[s.hint, { marginTop: 12 }]}>Select {2 - selected.length} more player{selected.length === 1 ? '' : 's'} to start.</Text>
          )}
        </View>
      </ScrollView>

      {/* Clears the home indicator by the real inset (it was a fixed 28). */}
      <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 16) }]}>
        <Button label="Start game" size="lg" fullWidth onPress={start} loading={starting} disabled={selected.length < 2}
          accessibilityHint={selected.length < 2 ? 'Select at least 2 players first' : undefined} />
      </View>
    </KeyboardAvoidingView>
  );
}

const makeStyles = (A) => StyleSheet.create({
  root: { flex: 1, backgroundColor: A.navy1 },  // ScreenHeader clears the status bar
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 10 },
  backBtn: { padding: 4 },
  title: { fontSize: typeScale.title3.fontSize, fontWeight: '800', color: A.ink },

  card: { backgroundColor: A.cell, borderRadius: radiusScale.lg, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: A.line },
  cardTitle: { color: A.ink, fontSize: typeScale.body.fontSize, fontWeight: '800', marginBottom: 12 },
  textInput: { backgroundColor: A.navy2, borderRadius: radiusScale.md, paddingHorizontal: 14, paddingVertical: 12, color: A.ink, fontSize: typeScale.subhead.fontSize, marginBottom: 12, borderWidth: 1, borderColor: A.line },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  check: { width: 22, height: 22, borderRadius: radiusScale.sm, borderWidth: 2, borderColor: A.inkDim, alignItems: 'center', justifyContent: 'center' },
  checkLabel: { color: A.ink, fontSize: typeScale.callout.fontSize, flex: 1 },

  numRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  numField: { flex: 1, backgroundColor: A.navy2, borderRadius: radiusScale.md, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: A.line },
  numLabel: { color: A.lime, fontSize: typeScale.micro.fontSize, fontWeight: '700' },
  numInput: { color: A.ink, fontSize: typeScale.headline.fontSize, fontWeight: '800', paddingVertical: 2 },

  addRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  addBtn: { width: 46, height: 46, borderRadius: radiusScale.md, backgroundColor: A.lime, alignItems: 'center', justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: A.cellHi, borderRadius: radiusScale.xl, paddingHorizontal: 12, paddingVertical: 7, borderWidth: 1, borderColor: 'transparent' },
  chipOn: { backgroundColor: A.lime, borderColor: A.lime },
  chipTxt: { color: A.ink, fontSize: typeScale.footnote.fontSize, fontWeight: '700' },
  chipTxtOn: { color: A.navy0 },
  hint: { color: A.inkDim, fontSize: typeScale.footnote.fontSize },

  footer: { padding: 16, backgroundColor: A.navy1, borderTopWidth: 1, borderTopColor: A.line },
});
