// Quiz result — where the Daily Quiz lands after Submit (it used to land on a
// "coming soon" placeholder, after the answers had already been scored).
//
// Everything shown comes from POST /quizzes/submit: { score, total, rank,
// points }. Ten points a correct answer, so correct = score / 10. There's no
// streak: the API doesn't keep one, and inventing it would be worse than
// leaving it out.
import React, { useEffect, useLayoutEffect } from 'react';
import { ScrollView, Share, StyleSheet, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { AppText, Button, Card } from '../components/ui';
import EmptyState from '../components/EmptyState';
import { radius, space } from '../theme/tokens';
import { haptic } from '../utils/haptics';
import { fmtNumber } from '../utils/format';

const PER_QUESTION = 10;

// One line that fits the score, not a generic "Well done".
function verdict(pct) {
  if (pct >= 100) return 'A perfect round';
  if (pct >= 80) return 'Sharp. Nearly all of them';
  if (pct >= 50) return 'More right than wrong';
  if (pct > 0) return 'A tough one today';
  return 'None this time. Tomorrow’s another quiz';
}

export default function QuizResultScreen({ route, navigation }) {
  const DS = useTheme().colors;
  const styles = useThemedStyles(makeStyles);
  const result = route.params?.result;

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: true, headerTitle: 'Quiz result' });
  }, [navigation]);

  const score = Number(result?.score) || 0;
  const total = Number(result?.total) || 0;
  const questions = Math.round(total / PER_QUESTION);
  const correct = Math.round(score / PER_QUESTION);
  const pct = total ? Math.round((score / total) * 100) : 0;

  useEffect(() => {
    if (!result) return;
    if (pct >= 50) haptic.success(); else haptic.impact?.();
  }, [result, pct]);

  if (!result) {
    return (
      <EmptyState icon="help-circle-outline" title="No result to show"
        subtitle="Take today’s quiz to see how you did."
        action={{ label: 'Back to the quiz', onPress: () => navigation.goBack() }} />
    );
  }

  const share = () => Share.share({
    message: `I got ${correct}/${questions} in today’s Local Legends quiz${result.rank ? ` and I’m #${result.rank} so far` : ''}. Can you beat it?`,
  }).catch(() => {});

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.body}>
      {/* The score, big, with the share of right answers as a ring. */}
      <View style={styles.hero} accessible accessibilityLabel={`${correct} of ${questions} correct, ${pct} percent. ${verdict(pct)}.`}>
        <View style={[styles.ring, { borderColor: pct >= 50 ? DS.lime : DS.border }]}>
          <AppText variant="display" tabular>{correct}</AppText>
          <AppText variant="footnote" tone="muted" tabular>of {questions}</AppText>
        </View>
        <AppText variant="title2" align="center" style={{ marginTop: space.lg }}>{verdict(pct)}</AppText>
        <AppText variant="callout" tone="secondary" align="center" style={{ marginTop: space.xs }}>
          {pct}% correct
        </AppText>
      </View>

      <View style={styles.stats}>
        <Stat DS={DS} icon="podium" label="Rank today" value={result.rank ? `#${fmtNumber(result.rank)}` : '—'} />
        <Stat DS={DS} icon="star-circle-outline" label="Points earned" value={fmtNumber(result.points ?? score)} />
      </View>

      <Card level={1} style={{ marginTop: space.lg }}>
        <AppText variant="footnote" tone="muted">
          The rank counts everyone who has played today’s quiz so far, so it can move as more people play.
          A new quiz is up every day.
        </AppText>
      </Card>

      <View style={styles.actions}>
        <Button label="Share result" icon="share-variant" variant="secondary" onPress={share} style={{ flex: 1 }} />
        <Button label="Done" onPress={() => navigation.goBack()} style={{ flex: 1 }} />
      </View>
    </ScrollView>
  );

}

// Card drops accessibilityLabel unless it's pressable, so the label sits on
// the inner view: one element, read as "Rank today: #3".
function Stat({ DS, icon, label, value }) {
  return (
    <Card level={1} style={{ flex: 1 }}>
      <View accessible accessibilityLabel={`${label}: ${value}`}>
        <Icon name={icon} size={22} color={DS.lime} />
        <AppText variant="title2" tabular style={{ marginTop: space.sm }}>{value}</AppText>
        <AppText variant="caption" tone="muted">{label}</AppText>
      </View>
    </Card>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  root: { flex: 1, backgroundColor: DS.bg },
  body: { padding: space.lg, paddingBottom: space['3xl'] },
  hero: { alignItems: 'center', paddingVertical: space.xl },
  ring: {
    width: 148, height: 148, borderRadius: radius.full, borderWidth: 6,
    alignItems: 'center', justifyContent: 'center', backgroundColor: DS.surface,
  },
  stats: { flexDirection: 'row', gap: space.md },
  actions: { flexDirection: 'row', gap: space.md, marginTop: space.xl },
});
