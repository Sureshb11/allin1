// The score bar burned into a phone stream (GoLiveScreen). It is an ordinary
// React Native view, captured to a PNG with react-native-view-shot whenever the
// score changes and handed to the native encoder, which lays it across the
// bottom of every video frame — so it is in the YouTube video, the archive and
// fullscreen, not just in our app.
//
// Same source as the OBS overlay (/overlay/:id): the /live-summary payload.
// Fixed colours, not the theme: it is drawn into video, where light mode means
// nothing.
import React, { forwardRef } from 'react';
import { teamCode } from '../utils/names';
import { View, Text, StyleSheet } from 'react-native';

export const BAR_WIDTH = 640;    // laid out at 640pt, captured at 1280px wide
export const BAR_HEIGHT = 84;

const LIME = '#abd600';
// The team block fits about nine capitals. A short name wins; a long name
// becomes its initials ("Chennai Super Strikers" → "CSS") rather than being
// cut off mid-word in the video.
const teamTag = (t) => {
  const name = String(t?.shortName || t?.name || '').trim().toUpperCase();
  if (name.length <= 9) return name;
  // One long word ("THUNDERBOLTS") stays whole and the text shrinks to fit;
  // several become their initials, the same code the app uses (utils/names).
  return name.split(/\s+/).filter(Boolean).length > 1 ? teamCode(t) : name.slice(0, 14);
};

const dotStyle = (b) => {
  if (b.isWicket) return { bg: '#ff4d4d', fg: '#fff', label: 'W' };
  const offBat = !b.extraType || b.extraType === 'noBall';
  if (offBat && b.runs === 6) return { bg: '#f5c968', fg: '#14161f', label: '6' };
  if (offBat && b.runs === 4) return { bg: '#00AEEF', fg: '#fff', label: '4' };
  if (b.extraType === 'wide') return { bg: 'rgba(245,201,104,0.25)', fg: '#f5c968', label: `${b.extras > 1 ? b.extras : ''}wd` };
  if (b.extraType === 'noBall') return { bg: 'rgba(245,201,104,0.25)', fg: '#f5c968', label: `${b.runs || ''}nb` };
  if (b.extraType === 'bye' || b.extraType === 'legBye') return { bg: 'rgba(255,255,255,0.12)', fg: '#dfe2f3', label: `${b.extras}${b.extraType === 'bye' ? 'b' : 'lb'}` };
  return { bg: 'rgba(255,255,255,0.12)', fg: '#dfe2f3', label: b.runs ? String(b.runs) : '•' };
};

const batLine = (p, star) => (p ? `${p.name}${star ? '*' : ''}  ${p.runs} (${p.balls})` : '');

const ScoreBarOverlay = forwardRef(function ScoreBarOverlay({ summary }, ref) {
  const live = summary?.live;
  if (!live) return <View ref={ref} collapsable={false} style={styles.empty} />;
  const chase = live.target && live.required != null;
  const rate = chase
    ? (live.required > 0 ? `Need ${live.required} off ${live.ballsRemaining}` : 'Target reached')
    : `CRR ${Number(live.runRate || 0).toFixed(2)}`;
  const balls = (live.thisOver || []).slice(-8);
  return (
    <View ref={ref} collapsable={false} style={styles.wrap}>
      <View style={styles.bar}>
        <View style={styles.teamBlock}>
          <Text style={styles.team} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6}>{teamTag(live.battingTeam)}</Text>
          <Text style={styles.vs} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>v {teamTag(live.bowlingTeam)}</Text>
        </View>
        <View style={styles.scoreBlock}>
          <Text style={styles.score}>{live.runs}/{live.wickets}</Text>
          <Text style={styles.overs}>{live.overs}{live.maxOvers ? ` / ${live.maxOvers}` : ''} ov</Text>
        </View>
        <View style={styles.batBlock}>
          <Text style={styles.bat} numberOfLines={1}>{batLine(live.striker, true)}</Text>
          <Text style={[styles.bat, styles.batDim]} numberOfLines={1}>{batLine(live.nonStriker, false)}</Text>
        </View>
        <View style={styles.rightBlock}>
          <Text style={styles.bowl} numberOfLines={1}>
            {live.bowler ? `${live.bowler.name}  ${live.bowler.wickets}-${live.bowler.runs} (${live.bowler.overs})` : ''}
          </Text>
          <View style={styles.dots}>
            {balls.map((b, i) => {
              const d = dotStyle(b);
              return (
                <View key={i} style={[styles.dot, { backgroundColor: d.bg }]}>
                  <Text style={[styles.dotText, { color: d.fg }]}>{d.label}</Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>
      <View style={styles.strip}>
        <Text style={styles.stripText} numberOfLines={1}>{rate}{chase && live.required > 0 ? `  ·  RRR ${Number(live.requiredRunRate || 0).toFixed(2)}` : ''}</Text>
        <Text style={styles.brand}>LOCAL ✦ LEGENDS</Text>
      </View>
    </View>
  );
});

export default ScoreBarOverlay;

const styles = StyleSheet.create({
  empty: { width: BAR_WIDTH, height: BAR_HEIGHT },
  wrap: { width: BAR_WIDTH, height: BAR_HEIGHT, paddingHorizontal: 16, paddingBottom: 8, justifyContent: 'flex-end' },
  bar: {
    flexDirection: 'row', alignItems: 'center', height: 48, borderRadius: 10, overflow: 'hidden',
    backgroundColor: 'rgba(12,16,28,0.9)',
  },
  teamBlock: { width: 96, height: '100%', justifyContent: 'center', paddingHorizontal: 10, backgroundColor: LIME },
  team: { fontSize: 14, fontWeight: '900', color: '#11150a', letterSpacing: 0.4 },
  vs: { fontSize: 9, fontWeight: '800', color: 'rgba(17,21,10,0.7)', marginTop: 1 },
  scoreBlock: { width: 104, alignItems: 'center', justifyContent: 'center' },
  score: { fontSize: 22, fontWeight: '900', color: '#ffffff', letterSpacing: -0.3, fontVariant: ['tabular-nums'] },
  overs: { fontSize: 10, fontWeight: '800', color: '#9aa3b8', marginTop: -1 },
  batBlock: { flex: 1, paddingHorizontal: 10, borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.1)' },
  bat: { fontSize: 12, fontWeight: '800', color: '#ffffff' },
  batDim: { color: '#b4bbcc', marginTop: 2 },
  rightBlock: { width: 190, paddingHorizontal: 10, borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.1)' },
  bowl: { fontSize: 11, fontWeight: '800', color: '#dfe2f3' },
  dots: { flexDirection: 'row', gap: 3, marginTop: 4 },
  dot: { minWidth: 16, height: 16, paddingHorizontal: 2, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  dotText: { fontSize: 8, fontWeight: '900' },
  strip: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: 3, paddingHorizontal: 10,
  },
  stripText: {
    fontSize: 10, fontWeight: '900', color: '#ffffff', letterSpacing: 0.4,
    backgroundColor: 'rgba(12,16,28,0.85)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: 'hidden',
  },
  brand: {
    fontSize: 9, fontWeight: '900', color: LIME, letterSpacing: 1.2,
    backgroundColor: 'rgba(12,16,28,0.85)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: 'hidden',
  },
});
