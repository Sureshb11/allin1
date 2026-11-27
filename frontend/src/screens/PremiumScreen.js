// Premium — what you get, honestly (Explore → Premium).
//
// Nothing is charged: everything below is free for everyone. This screen used
// to promise things the app doesn't do — "24/7 premium support", "unlimited
// storage", "AI-powered video analysis", "booking discounts" on premium grounds.
// Now it lists only what's really here (each row opens it), with real limits,
// and says plainly what isn't built yet.
import React, { useLayoutEffect } from 'react';
import { View, StyleSheet, ScrollView, StatusBar } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { AppText, Card, ListRow } from '../components/ui';
import { radius, space } from '../theme/tokens';

// Only what's built. `screen` opens it; no screen means it lives elsewhere in
// the flow (live streaming starts from a match you're scoring).
const INCLUDED = [
  { icon: 'scoreboard-outline', title: 'Ball-by-ball scoring', sub: 'Live scorecards, D/L targets, Super Overs', screen: 'MyCricketTab' },
  { icon: 'chart-line', title: 'Career stats and rankings', sub: 'Your career board, shot profile and leaderboards', screen: 'Pavilion' },
  { icon: 'trophy-outline', title: 'Tournaments', sub: 'Fixtures, points table and entry fees', screen: 'Tournaments' },
  { icon: 'broadcast', title: 'Live stream from your phone', sub: 'Score bar on the video · 8 matches a month, 5 hours each' },
  { icon: 'stadium', title: 'Ground booking', sub: 'Book slots and pay the ground online', screen: 'Pavilion', tab: 'Grounds' },
  { icon: 'account-search-outline', title: 'Find players and teams', sub: 'Scout listings, player search and chat', screen: 'Pavilion', tab: 'Scout' },
];
const NOT_YET = [
  { icon: 'video-outline', title: 'Video analysis', sub: 'Uploading match video and breaking down technique' },
];

export default function PremiumScreen({ navigation }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: true, headerBackVisible: true, headerTitle: 'Premium' });
  }, [navigation]);

  const open = (screen, tab) => (screen === 'MyCricketTab'
    ? navigation.navigate('MyCricketTab', { screen: 'Home', pop: true })
    : navigation.navigate(screen, tab ? { tab } : undefined, { pop: true }));

  return (
    <View style={styles.container}>
      <StatusBar barStyle={DS.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
        <View style={styles.hero} accessible accessibilityRole="header"
          accessibilityLabel="Everything is free. There's no paid plan; every feature here is included for everyone.">
          <View style={styles.heroIcon}><Icon name="crown-outline" size={28} color={DS.medalGold} /></View>
          <AppText variant="title2">Everything is free</AppText>
          <AppText variant="callout" weight="400" tone="secondary" align="center">
            There's no paid plan. Every feature below is included for everyone.
          </AppText>
        </View>

        <AppText variant="micro" tone="muted" upper accessibilityRole="header">Included</AppText>
        <Card padding="none">
          {INCLUDED.map((f, i) => (
            <ListRow key={f.title} icon={f.icon} title={f.title} subtitle={f.sub}
              numberOfLines={2} chevron={!!f.screen} onPress={f.screen ? () => open(f.screen, f.tab) : undefined}
              divider={i < INCLUDED.length - 1} />
          ))}
        </Card>

        <AppText variant="micro" tone="muted" upper accessibilityRole="header">Not built yet</AppText>
        <Card padding="none">
          {NOT_YET.map((f) => (
            <ListRow key={f.title} icon={f.icon} title={f.title} subtitle={f.sub} numberOfLines={2} trailing="Coming later" />
          ))}
        </Card>
      </ScrollView>
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  body: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
  hero: { alignItems: 'center', gap: space.sm, paddingVertical: space.lg },
  heroIcon: {
    width: 56, height: 56, borderRadius: radius.full, backgroundColor: DS.tintGold,
    alignItems: 'center', justifyContent: 'center', marginBottom: space.xs,
  },
});
