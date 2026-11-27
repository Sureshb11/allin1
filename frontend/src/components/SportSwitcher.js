// SportSwitcher — change the active sport. Lives on the Profile screen; switching
// confirms, persists the primary sport, and reloads the app scoped to the new sport
// (resets RootStack → MainApp). Sports list mirrors the dashboard set (no Rummy, which
// has its own dedicated flow). Pass `navigation`.
import { useState } from 'react';
import { View, Text, TouchableOpacity, Modal, ScrollView, StyleSheet, Alert } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';

import legendsApi from '../services/LegendsApi';
import { getSelectedSport, setSelectedSport } from '../utils/selectedSport';
import { SPORTS } from '../sports/dashboard';
import { isSportLive } from '../sports';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { type as typeScale, radius as radiusScale } from '../theme/tokens';

export default function SportSwitcher({ navigation, current: currentOverride, variant }) {
  const C = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const current = currentOverride || getSelectedSport().sport || SPORTS[0];

  const switchTo = (sport) => {
    setOpen(false);
    if (sport.id === current.id) return;
    // Unfinished sports are listed (so the roadmap is visible) but can't be
    // entered — this is the same gate the Arena picker applies.
    if (!isSportLive(sport.id)) {
      Alert.alert(
        `${sport.name} is coming soon`,
        `We're building ${sport.name} out properly. Cricket is ready to play now.`,
        [{ text: 'Got it' }],
      );
      return;
    }
    Alert.alert(
      `Switch to ${sport.name}?`,
      `Local Legends will reload and show everything for ${sport.name}.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Switch',
          onPress: async () => {
            setSelectedSport(sport, null);
            try { await legendsApi.selectPrimarySport(sport.id); } catch {}
            // From the tabs, the RootStack is an ancestor; from Rummy, `navigation`
            // IS the root stack. Either way, reset to MainApp scoped to the new sport.
            const root = navigation?.getParent?.('RootStack') || navigation;
            root?.reset?.({ index: 0, routes: [{ name: 'MainApp', params: { sport } }] });
          },
        },
      ],
    );
  };

  // Profile → change sport: open the full Arena picker instead of the sheet.
  // SportPicker lives on the RootStack (sibling of MainApp); selecting a sport
  // there resets the stack into that sport, and back returns to the profile.
  const openArenaPicker = () => {
    const root = navigation?.getParent?.('RootStack') || navigation;
    root?.navigate?.('SportPicker');
  };

  return (
    <View>
      {variant === 'iconButton'
        ? (
          <TouchableOpacity hitSlop={8} style={s.actionItem} activeOpacity={0.85} onPress={openArenaPicker}
            accessibilityRole="button" accessibilityLabel={`Switch sport, now ${current.name || 'cricket'}`}>
            <View style={{ alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={current.icon} size={24} color={C.lime} />
              <View style={{ position: 'absolute', bottom: -6, right: -10, backgroundColor: C.surface, borderRadius: radiusScale.sm, padding: 2, borderWidth: 1.5, borderColor: C.bg }}>
                <Icon name="swap-horizontal" size={10} color={C.lime} />
              </View>
            </View>
            {/* The user requested to remove the label name */}
          </TouchableOpacity>
        )
        : (
          // Branded card: the sport reads as the active context (lime-tinted
          // tile + kicker) and "Change" is a real pill affordance rather than
          // muted grey text, which was easy to miss on the Rummy home.
          <TouchableOpacity accessibilityRole="button" style={s.selector} activeOpacity={0.9} onPress={() => setOpen(true)}>
            <View style={s.iconBox}>
              <Icon name={current.icon} size={22} color={C.lime} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.kicker}>NOW PLAYING</Text>
              <Text style={s.selectorText} numberOfLines={1}>{current.name}</Text>
            </View>
            <View style={s.changeBtn}>
              <Icon name="swap-horizontal" size={15} color={C.lime} />
              <Text style={s.changeTxt}>Change</Text>
            </View>
          </TouchableOpacity>
        )}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={s.modalContainer}>
          <TouchableOpacity accessibilityRole="button" style={s.dismiss} activeOpacity={1} onPress={() => setOpen(false)} />
          <View style={s.sheet}>
            <View style={s.handle} />
            <Text style={s.sheetTitle}>Select Sport</Text>
            <ScrollView nestedScrollEnabled showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 32 }}>
              {SPORTS.map((sport) => {
                const active = current.id === sport.id;
                const live = isSportLive(sport.id);
                return (
                  <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: !!(active) }} key={sport.id} style={[s.item, active && s.itemActive]} onPress={() => switchTo(sport)}>
                    <View style={[s.itemIcon, { backgroundColor: active ? C.lime : C.surfaceHighest }]}>
                      <Icon name={sport.icon} size={24} color={active ? C.bg : C.textMuted} />
                    </View>
                    <Text numberOfLines={1} style={[s.itemLabel, active && { color: C.lime, fontWeight: '700' },
                      !live && { color: C.textMuted }]}>{sport.name}</Text>
                    {active && <Icon name="check-circle" size={20} color={C.lime} />}
                    {!live && !active && <Text style={s.soonTag}>SOON</Text>}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const makeStyles = (C) => StyleSheet.create({
  // Icon-button variant (Profile action bar) — matches ProfileScreen's ActionIcon.
  actionItem: { alignItems: 'center', gap: 6, width: 64 },
  actionLabel: { fontSize: typeScale.micro.fontSize, fontWeight: '700', color: C.textVariant },

  selector: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: C.surface, borderRadius: radiusScale.xl, padding: 14,
    borderWidth: 1, borderColor: C.lime + '33',
  },
  iconBox: {
    width: 46, height: 46, borderRadius: radiusScale.lg,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: C.lime + '1A', borderWidth: 1, borderColor: C.lime + '2E',
  },
  kicker: { fontSize: typeScale.micro.fontSize, fontWeight: '800', letterSpacing: 1.2, color: C.lime, marginBottom: 2 },
  selectorText: { fontSize: typeScale.headline.fontSize, fontWeight: '800', color: C.textPrimary },
  changeBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: radiusScale.full,
    backgroundColor: C.lime + '14', borderWidth: 1, borderColor: C.lime + '3D',
  },
  changeTxt: { fontSize: typeScale.caption.fontSize, fontWeight: '800', color: C.lime },

  modalContainer: { flex: 1, backgroundColor: C.overlay },
  dismiss: { flex: 1 },
  sheet: { maxHeight: '70%', backgroundColor: C.bg, borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 16, borderTopWidth: 1, borderColor: C.line },
  handle: { width: 40, height: 4, borderRadius: radiusScale.full, backgroundColor: C.surfaceHighest, alignSelf: 'center', marginBottom: 12 },
  sheetTitle: { color: C.textPrimary, fontSize: typeScale.headline.fontSize, fontWeight: '800', marginBottom: 10 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  itemActive: {},
  itemIcon: { width: 42, height: 42, borderRadius: radiusScale.md, alignItems: 'center', justifyContent: 'center' },
  itemLabel: { flex: 1, color: C.textPrimary, fontSize: typeScale.subhead.fontSize, fontWeight: '600' },
  soonTag: { fontSize: typeScale.micro.fontSize, fontWeight: '800', letterSpacing: 1, color: C.textMuted },
});
