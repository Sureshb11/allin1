// Video Analysis — not built yet, and this screen now says so.
//
// It used to look finished: an "Upload" sheet that took a title and a duration
// (no file picker — no footage was ever uploaded) and an "Analyse" button whose
// backend wrote Math.random() counts and three canned sentences, shown here as
// "Analysis results". That told players something about their game that nobody
// had measured.
//
// Until real video analysis exists, this explains what's planned and sends
// people to the analysis that IS real today: the shot data captured while a
// match is scored (wagon wheel, scoring zones), on My Performance.
import React, { useLayoutEffect } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, StatusBar } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { useTabBarClearance } from '../components/AutoHideTabBar';
import { AppText } from '../components/ui';
import { radius, space } from '../theme/tokens';

const PLANNED = [
  { icon: 'movie-open-play-outline', title: 'Upload match footage', desc: 'Add video of your innings or spell from your phone.' },
  { icon: 'play-box-multiple-outline', title: 'Automatic highlights', desc: 'Boundaries and wickets clipped from the footage, ready to share.' },
  { icon: 'target', title: 'Technique review', desc: 'Footwork, bat path and release, frame by frame.' },
];

const VideoAnalysisScreen = ({ navigation }) => {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const tabClear = useTabBarClearance();   // the last card sat under the floating dock

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: true, headerTitle: 'Video Analysis' });
  }, [navigation]);

  return (
    <View style={s.container}>
      <StatusBar barStyle={DS.mode === 'dark' ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: space.xxl + tabClear }]} showsVerticalScrollIndicator={false}>
        <View style={s.hero}>
          <View style={s.heroIcon}><Icon name="video-outline" size={34} color={DS.lime} /></View>
          <View style={s.soonPill}>
            <Icon name="clock-outline" size={13} color={DS.lime} />
            <AppText variant="micro" weight="900" tone="accent" upper>Coming soon</AppText>
          </View>
          <AppText variant="title3" align="center" accessibilityRole="header">Video analysis isn't ready yet</AppText>
          <AppText variant="callout" weight="400" tone="muted" align="center" style={{ marginTop: space.sm }}>
            We're building it properly rather than showing you numbers nobody measured. Here's what's planned.
          </AppText>
        </View>

        <AppText variant="micro" tone="muted" upper accessibilityRole="header" style={s.section}>Planned</AppText>
        {PLANNED.map((p) => (
          <View key={p.title} style={s.row} accessible accessibilityLabel={`${p.title}. ${p.desc}`}>
            <View style={s.rowIcon}><Icon name={p.icon} size={20} color={DS.textMuted} /></View>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="subhead" weight="800">{p.title}</AppText>
              <AppText variant="footnote" weight="400" tone="muted">{p.desc}</AppText>
            </View>
          </View>
        ))}

        <AppText variant="micro" tone="muted" upper accessibilityRole="header" style={[s.section, { marginTop: space.xxl }]}>Available now</AppText>
        <TouchableOpacity style={s.cta} activeOpacity={0.85}
          onPress={() => navigation.navigate('MyPerformance')}
          accessibilityRole="button" accessibilityLabel="Your shot analysis. Wagon wheel and scoring zones from every match scored ball by ball">
          <View style={[s.rowIcon, { backgroundColor: DS.tintAccent }]}>
            <Icon name="chart-scatter-plot" size={20} color={DS.lime} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="subhead" weight="800">Your shot analysis</AppText>
            <AppText variant="footnote" weight="400" tone="muted">Wagon wheel and scoring zones from every match scored ball by ball.</AppText>
          </View>
          <Icon name="chevron-right" size={20} color={DS.textMuted} />
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  body: { padding: space.lg },
  hero: { alignItems: 'center', paddingVertical: space.xxl, paddingHorizontal: space.sm },
  heroIcon: {
    width: 72, height: 72, borderRadius: radius.xxl - 4, alignItems: 'center', justifyContent: 'center',
    backgroundColor: DS.surfaceHigh, marginBottom: space.md + 2,
  },
  soonPill: {
    flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm + 2, paddingVertical: space.xs,
    borderRadius: radius.full, backgroundColor: DS.tintAccent, marginBottom: space.md,
  },
  section: { marginBottom: space.sm + 2 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md + 2, borderRadius: radius.lg,
    backgroundColor: DS.surface, marginBottom: space.sm + 2,
  },
  cta: {
    flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md + 2, borderRadius: radius.lg,
    backgroundColor: DS.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: DS.border,
  },
  rowIcon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.surfaceHigh },
});

export default VideoAnalysisScreen;
