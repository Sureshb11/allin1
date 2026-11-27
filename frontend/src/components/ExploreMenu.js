// ExploreMenu — the way in to the app's secondary features.
//
// Eight finished screens (Marketplace, News, Ground Booking, Quiz, Video
// Analysis, Coaching, Umpires, Premium) had no route to them at all: they were
// listed in a "More" sheet on the Cricket tab that nothing could open. This is
// that menu, opened from the shared header's grid button, so it's one tap away
// from every tab.
//
// Chats, Scout, Grounds and player search aren't here on purpose: the header has
// a chat icon, and the Pavilion tab has Scout (players, teams, coaches) and
// Grounds (every ground, booked from its own page). A second door to the same
// room is just clutter, so "Ground Booking" and "Find players" were removed.
// Ground Booking's date-first list and FindPlayers' search were older copies of
// those two Pavilion pages.
import React from 'react';
import { View, Text, Modal, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { haptic } from '../utils/haptics';
import { type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';

export const EXPLORE_SECTIONS = [
  {
    title: 'Play',
    items: [
      { label: 'Coaching', sub: 'Book a coach', icon: 'human-male-board', screen: 'Coaching', color: '#0EA5E9' },
      { label: 'Umpires', sub: 'Find officials', icon: 'whistle', screen: 'Umpires', color: '#14B8A6' },
      { label: 'Scorer board', sub: 'Match scorers', icon: 'clipboard-list-outline', screen: 'ScorerBoard', color: '#A855F7' },
      { label: 'My bookings', sub: 'Slots you booked', icon: 'calendar-clock', screen: 'MyBookings', color: '#EAB308' },
      { label: 'My grounds', sub: 'Manage bookings', icon: 'calendar-check-outline', screen: 'OwnerBookings', color: '#F97316' },
      { label: 'Get paid', sub: 'Fees to your UPI', icon: 'bank-transfer-in', screen: 'PayoutSetup', color: '#22C55E' },
      { label: 'Video Analysis', sub: 'Coming soon', icon: 'video-outline', screen: 'VideoAnalysis', color: '#06B6D4' },
    ],
  },
  {
    title: 'Community',
    items: [
      { label: 'Clubs', sub: 'Find and join one', icon: 'shield-home-outline', screen: 'Clubs', color: '#6366F1' }, // ui-guard: allow (Explore tiles each carry a fixed accent)
      { label: 'News', sub: 'Latest stories', icon: 'newspaper-variant-outline', screen: 'NewsFeed', color: '#3B82F6' },
      { label: 'Marketplace', sub: 'Buy & sell gear', icon: 'store-outline', screen: 'MarketPlace', color: '#10B981' },
      { label: 'Daily Quiz', sub: 'Test yourself', icon: 'head-question-outline', screen: 'Quiz', color: '#EC4899' },
      { label: 'Premium', sub: "What's included", icon: 'crown-outline', screen: 'Premium', color: 'accent' },
    ],
  },
  // Dev builds only: the design-system preview (screens/UiKitScreen.js).
  ...(__DEV__ ? [{ title: 'Developer', items: [
    { label: 'UI kit', sub: 'Design system v2', icon: 'palette-outline', screen: 'UiKit', color: '#8B5CF6' }, // ui-guard: allow (Explore tiles each carry a fixed accent)
  ] }] : []),
];

export default function ExploreMenu({ visible, onClose }) {
  const navigation = useNavigation();
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // Two columns of tiles; the sheet has 20pt sides and a 12pt gutter.
  const tileW = (width - 40 - 12) / 2;

  const go = (screen) => {
    haptic.tick();
    onClose();
    // `pop`: back to the screen if it's already in this stack, as React Navigation 6 did.
    navigation.navigate(screen, undefined, { pop: true });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable accessible={false} style={s.overlay} onPress={onClose} accessibilityLabel="Close menu">
        {/* The inner Pressable keeps taps on the sheet from closing it. */}
        <Pressable accessible={false} style={[s.sheet, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]} onPress={() => {}}>
          <View style={s.handle} />
          <View style={s.headRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.title}>Explore</Text>
              <Text style={s.subtitle}>Everything else in Local Legends</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} style={s.close} accessibilityRole="button" accessibilityLabel="Close">
              <Icon name="close" size={20} color={DS.textPrimary} />
            </Pressable>
          </View>

          {EXPLORE_SECTIONS.map((sec) => (
            <View key={sec.title} style={{ marginTop: 18 }}>
              <Text style={s.section}>{sec.title}</Text>
              <View style={s.grid}>
                {sec.items.map((it) => {
                  const color = it.color === 'accent' ? DS.lime : it.color;
                  return (
                    <Pressable key={it.screen} onPress={() => go(it.screen)}
                      style={({ pressed }) => [s.tile, { width: tileW }, pressed && s.tilePressed]}
                      accessibilityRole="button" accessibilityLabel={`${it.label}, ${it.sub}`}>
                      <View style={[s.tileIcon, { backgroundColor: color + '22' }]}>
                        <Icon name={it.icon} size={22} color={color} />
                      </View>
                      <View style={{ flex: 1 }}>
                        {/* Two lines each: at large text sizes one line cut them mid-word
                            ("Ground Book…", "Slots you boo…"). */}
                        {/* Capped a little below the app's 1.2×: "Marketplace" is one word, and at 1.2× it broke as "Marketplac / e". */}
                        <Text style={s.tileLabel} numberOfLines={2} maxFontSizeMultiplier={1.1}>{it.label}</Text>
                        <Text style={s.tileSub} numberOfLines={2}>{it.sub}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: fixed.blackA(0.55) },
  sheet: {
    backgroundColor: DS.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28,
    paddingHorizontal: 20, paddingTop: 10,
  },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: radiusScale.full, backgroundColor: DS.faint, marginBottom: 14 },
  headRow: { flexDirection: 'row', alignItems: 'center' },
  title: { fontSize: typeScale.title2.fontSize, fontWeight: '800', letterSpacing: -0.3, color: DS.textPrimary },
  subtitle: { fontSize: typeScale.footnote.fontSize, color: DS.textMuted, marginTop: 2 },
  close: { width: 36, height: 36, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.surfaceHigh },
  section: { fontSize: typeScale.micro.fontSize, fontWeight: '800', letterSpacing: 1, color: DS.textMuted, textTransform: 'uppercase', marginBottom: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: {
    flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 64,
    paddingHorizontal: 12, paddingVertical: 10, borderRadius: radiusScale.lg,
    backgroundColor: DS.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: DS.faint,
  },
  tilePressed: { opacity: 0.75, transform: [{ scale: 0.98 }] },
  tileIcon: { width: 40, height: 40, borderRadius: radiusScale.md, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.textPrimary },
  tileSub: { fontSize: typeScale.caption.fontSize, color: DS.textMuted, marginTop: 1 },
});
