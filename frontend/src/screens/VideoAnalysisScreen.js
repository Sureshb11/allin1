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
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, StatusBar } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { useTabBarClearance } from '../components/AutoHideTabBar';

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
      <ScrollView contentContainerStyle={[s.body, { paddingBottom: 24 + tabClear }]} showsVerticalScrollIndicator={false}>
        <View style={s.hero}>
          <View style={s.heroIcon}><Icon name="video-outline" size={34} color={DS.lime} /></View>
          <View style={s.soonPill}>
            <Icon name="clock-outline" size={13} color={DS.lime} />
            <Text style={s.soonTxt}>COMING SOON</Text>
          </View>
          <Text style={s.title}>Video analysis isn't ready yet</Text>
          <Text style={s.sub}>
            We're building it properly rather than showing you numbers nobody measured. Here's what's planned.
          </Text>
        </View>

        <Text style={s.section}>PLANNED</Text>
        {PLANNED.map((p) => (
          <View key={p.title} style={s.row}>
            <View style={s.rowIcon}><Icon name={p.icon} size={20} color={DS.textMuted} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.rowTitle}>{p.title}</Text>
              <Text style={s.rowDesc}>{p.desc}</Text>
            </View>
          </View>
        ))}

        <Text style={[s.section, { marginTop: 24 }]}>AVAILABLE NOW</Text>
        <TouchableOpacity style={s.cta} activeOpacity={0.85}
          onPress={() => navigation.navigate('MyPerformance')}
          accessibilityRole="button" accessibilityLabel="Open My Performance, your shot analysis">
          <View style={[s.rowIcon, { backgroundColor: DS.lime + '22' }]}>
            <Icon name="chart-scatter-plot" size={20} color={DS.lime} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowTitle}>Your shot analysis</Text>
            <Text style={s.rowDesc}>Wagon wheel and scoring zones from every match scored ball by ball.</Text>
          </View>
          <Icon name="chevron-right" size={20} color={DS.textMuted} />
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
};

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  body: { padding: 16, paddingBottom: 40 },
  hero: { alignItems: 'center', paddingVertical: 24, paddingHorizontal: 8 },
  heroIcon: {
    width: 72, height: 72, borderRadius: 24, alignItems: 'center', justifyContent: 'center',
    backgroundColor: DS.surfaceHigh, marginBottom: 14,
  },
  soonPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 999, backgroundColor: DS.lime + '1F', marginBottom: 12,
  },
  soonTxt: { fontSize: 11, fontWeight: '900', letterSpacing: 1, color: DS.lime },
  title: { fontSize: 20, fontWeight: '800', color: DS.textPrimary, textAlign: 'center', letterSpacing: -0.3 },
  sub: { fontSize: 14, color: DS.textMuted, textAlign: 'center', marginTop: 8, lineHeight: 20 },
  section: { fontSize: 11, fontWeight: '800', letterSpacing: 1, color: DS.textMuted, marginBottom: 10 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16,
    backgroundColor: DS.surface, marginBottom: 10,
  },
  cta: {
    flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16,
    backgroundColor: DS.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: DS.faint,
  },
  rowIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.surfaceHigh },
  rowTitle: { fontSize: 15, fontWeight: '800', color: DS.textPrimary },
  rowDesc: { fontSize: 13, color: DS.textMuted, marginTop: 2, lineHeight: 18 },
});

export default VideoAnalysisScreen;
