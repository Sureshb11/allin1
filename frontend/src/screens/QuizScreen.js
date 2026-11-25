import { useTheme, useThemedStyles } from "../theme/ThemeContext";import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, ActivityIndicator } from
'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import legendsApi from '../services/LegendsApi';








import { showToast } from '../components/Toast';
import EmptyState, { LoadingState } from '../components/EmptyState';
import { type as typeScale, radius as radiusScale } from '../theme/tokens';
// Theme tokens, not fixed hex: Medium's #d97706 and Hard's #ef4444 were picked
// for the dark theme only.
const diffColor = (DS, d) => ({ Easy: DS.success, Medium: DS.warn, Hard: DS.dangerTxt }[d] || DS.lime);

const formatTime = (seconds) => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

const QuizScreen = ({ navigation }) => {
const DS = useTheme().colors;const styles = useThemedStyles(makeStyles);
  const [quiz, setQuiz] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(0);
  const [answers, setAnswers] = useState({});
  const [timeLeft, setTimeLeft] = useState(300);
  const [quizStarted, setQuizStarted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submitted = useRef(false);   // the timer and a Submit tap could both fire

  useLayoutEffect(() => {
    navigation.setOptions({
      headerShown: true,
      headerBackVisible: true,
      headerTitle: 'Daily Quiz',
    });
  }, [navigation]);

  useEffect(() => {loadQuiz();}, []);

  useEffect(() => {
    let timer;
    if (quizStarted && timeLeft > 0) {
      timer = setTimeout(() => setTimeLeft((t) => t - 1), 1000);
    } else if (timeLeft === 0 && quizStarted) {
      handleSubmitQuiz();
    }
    return () => clearTimeout(timer);
  }, [timeLeft, quizStarted]);

  const loadQuiz = async () => {
    try {
      const res = await legendsApi.getDailyQuiz();
      // A failed load read as "No quiz today".
      setFailed(!res.success);
      if (res.success) setQuiz(res.data);
    } catch { setFailed(true); } finally
    {setLoading(false);}
  };

  const handleStartQuiz = () => {
    setQuizStarted(true);
    setTimeLeft(quiz.duration || 300);
  };

  const handleAnswerSelect = (qIdx, aIdx) => setAnswers((prev) => ({ ...prev, [qIdx]: aIdx }));

  const handleNext = () => {
    if (currentQuestion < quiz.questions.length - 1) setCurrentQuestion((q) => q + 1);else
    handleSubmitQuiz();
  };

  const handlePrev = () => {if (currentQuestion > 0) setCurrentQuestion((q) => q - 1);};

  const handleSubmitQuiz = async () => {
    if (submitted.current) return;
    submitted.current = true;
    setSubmitting(true);
    try {
      const res = await legendsApi.submitQuiz(quiz.id, answers);
      // replace, not navigate: back from the result shouldn't reopen a quiz
      // that's already been scored.
      if (res.success) navigation.replace('QuizResult', { quizId: quiz.id, answers, result: res.data });
      else { submitted.current = false; showToast(res.error || 'Please try again.', 'error', 4000, { title: 'Couldn’t submit your answers' }); }
    } catch { submitted.current = false; showToast('Couldn’t submit your answers. Please try again.', 'error'); }
    finally { setSubmitting(false); }
  };

  if (loading) {
    return <LoadingState label="Loading today's quiz…" />;
  }

  if (!quiz) {
    const retry = () => { setLoading(true); loadQuiz(); };
    return (
      <View style={styles.container}>
        {failed
          ? <EmptyState icon="cloud-off-outline" title="Couldn't load today's quiz" subtitle="Check your connection and try again."
              action={{ label: 'Try again', icon: 'refresh', onPress: retry }} />
          : <EmptyState icon="help-circle-outline" title="No quiz today" subtitle="A new one appears each day. Check back tomorrow."
              action={{ label: 'Refresh', icon: 'refresh', onPress: retry }} />}
      </View>);
  }

  if (!quizStarted) {
    const diff = quiz.difficulty || 'Medium';
    return (
      <View style={styles.container}>

        <View style={styles.introBody}>
          <Text style={styles.quizTitle}>{quiz.title}</Text>
          {!!quiz.description && <Text style={styles.quizDesc}>{quiz.description}</Text>}

          <View style={styles.detailRow}>
            <View style={styles.detailBox}>
              <Icon name="format-list-numbered" size={22} color={DS.lime} />
              <Text style={styles.detailVal}>{quiz.questions?.length ?? 0}</Text>
              <Text style={styles.detailLbl}>Questions</Text>
            </View>
            <View style={styles.detailBox}>
              <Icon name="timer-outline" size={22} color={DS.blue} />
              <Text style={styles.detailVal}>{formatTime(quiz.duration || 300)}</Text>
              <Text style={styles.detailLbl}>Time Limit</Text>
            </View>
            <View style={styles.detailBox}>
              <Icon name="speedometer" size={22} color={diffColor(DS, diff)} />
              <Text style={[styles.detailVal, { color: diffColor(DS, diff) }]}>{diff}</Text>
              <Text style={styles.detailLbl}>Difficulty</Text>
            </View>
          </View>

          {/* It promised "Top 10 — 100 points, Top 50 — 50, everyone 10".
              The server gives 10 points per correct answer and your rank among
              today's players (routes/quizzes.js) — so that's what it says. */}
          <View style={styles.rewardsCard}>
            <View style={styles.rewardsHeader}>
              <Icon name="trophy-outline" size={16} color={DS.lime} />
              <Text style={styles.rewardsTitle}>Scoring</Text>
            </View>
            <Text style={styles.rewardLine}>10 points for each correct answer, and your rank among everyone who played today.</Text>
          </View>

          <TouchableOpacity style={styles.startBtn} onPress={handleStartQuiz} accessibilityRole="button">
            <Icon name="play-circle" size={20} color={DS.bg} />
            <Text style={styles.startBtnText}>Start Quiz</Text>
          </TouchableOpacity>
        </View>
      </View>);

  }

  const question = quiz.questions[currentQuestion];
  const progress = (currentQuestion + 1) / quiz.questions.length * 100;
  const isLast = currentQuestion === quiz.questions.length - 1;
  const timerColor = timeLeft < 60 ? DS.live : DS.textPrimary;

  return (
    <View style={styles.container}>
      {/* progress + timer strip; the shared stack header above clears the status bar */}
      <View style={[styles.hero, { paddingTop: 12 }]}>
        <View style={styles.heroProgress}>
          <View style={[styles.heroProgressFill, { width: `${progress}%` }]} />
        </View>
        <View style={styles.heroMeta} accessible
          accessibilityLabel={`Question ${currentQuestion + 1} of ${quiz.questions.length}, ${formatTime(timeLeft)} left`}>
          <Text style={styles.heroCount}>{currentQuestion + 1} / {quiz.questions.length}</Text>
          <View style={styles.timerPill}>
            <Icon name="timer-outline" size={14} color={timerColor} />
            <Text style={[styles.timerText, { color: timerColor }]}>{formatTime(timeLeft)}</Text>
          </View>
        </View>
      </View>

      <View style={styles.questionCard}>
        <Text style={styles.questionText}>{question.question}</Text>
      </View>

      <FlatList
        accessibilityRole="radiogroup"
        data={question.options}
        keyExtractor={(_, i) => i.toString()}
        contentContainerStyle={styles.optionsList}
        renderItem={({ item, index }) => {
          const selected = answers[currentQuestion] === index;
          return (
            <TouchableOpacity
              style={[styles.option, selected && styles.optionSelected]}
              onPress={() => handleAnswerSelect(currentQuestion, index)}
              activeOpacity={0.8}
              accessibilityRole="radio" accessibilityState={{ checked: selected }}
              accessibilityLabel={`${String.fromCharCode(65 + index)}: ${item}`}>
              
              <View style={[styles.optionLetter, selected && styles.optionLetterSelected]}>
                <Text style={[styles.optionLetterText, selected && { color: DS.bg }]}>
                  {String.fromCharCode(65 + index)}
                </Text>
              </View>
              <Text style={[styles.optionText, selected && styles.optionTextSelected]}>{item}</Text>
              {selected && <Icon name="check-circle" size={18} color={DS.lime} />}
            </TouchableOpacity>);

        }} />
      

      <View style={styles.navRow}>
        <TouchableOpacity
          style={[styles.navBtn, currentQuestion === 0 && styles.navBtnDisabled]}
          onPress={handlePrev}
          disabled={currentQuestion === 0}
          accessibilityRole="button" accessibilityState={{ disabled: currentQuestion === 0 }}>
          
          <Icon name="arrow-left" size={18} color={currentQuestion === 0 ? DS.textMuted : DS.textPrimary} />
          <Text style={[styles.navBtnText, currentQuestion === 0 && { color: DS.textMuted }]}>Previous</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.nextBtn, submitting && { opacity: 0.6 }]} onPress={handleNext} disabled={submitting}
          accessibilityRole="button" accessibilityState={{ busy: submitting }}>
          {submitting ? <ActivityIndicator size="small" color={DS.onLime} /> : <>
            <Text style={styles.nextBtnText}>{isLast ? 'Submit' : 'Next'}</Text>
            <Icon name={isLast ? 'check' : 'arrow-right'} size={18} color={DS.onLime} />
          </>}
        </TouchableOpacity>
      </View>
    </View>);

};

const makeStyles = (DS) => StyleSheet.create({
  container: { flex: 1, backgroundColor: DS.bg },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: DS.bg, gap: 12 },

  hero: {
    backgroundColor: DS.surfaceLow, paddingTop: 52, paddingBottom: 16, paddingHorizontal: 16,
    flexDirection: 'row', alignItems: 'center', gap: 8
  },
  heroTitle: { fontSize: typeScale.title3.fontSize, fontWeight: '800', color: DS.textPrimary },

  introBody: { padding: 16, gap: 16 },
  quizTitle: { fontSize: typeScale.title2.fontSize, fontWeight: '900', color: DS.textPrimary, textAlign: 'center' },
  quizDesc: { fontSize: typeScale.callout.fontSize, color: DS.textVariant, textAlign: 'center', lineHeight: 20 },
  detailRow: { flexDirection: 'row', gap: 10 },
  detailBox: {
    flex: 1, backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg,
    padding: 14, alignItems: 'center', gap: 4
  },
  detailVal: { fontSize: typeScale.body.fontSize, fontWeight: '900', color: DS.textPrimary },
  detailLbl: { fontSize: typeScale.micro.fontSize, color: DS.textMuted, fontWeight: '600' },
  rewardsCard: {
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.lg, padding: 16, gap: 6
  },
  rewardsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  rewardsTitle: { fontSize: typeScale.subhead.fontSize, fontWeight: '800', color: DS.textPrimary },
  rewardLine: { fontSize: typeScale.footnote.fontSize, color: DS.textVariant, lineHeight: 20 },
  startBtn: {
    backgroundColor: DS.lime, borderRadius: radiusScale.md, paddingVertical: 15,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8
  },
  startBtnText: { fontSize: typeScale.body.fontSize, fontWeight: '800', color: DS.bg },

  heroProgress: { height: 4, backgroundColor: DS.surfaceHighest, borderRadius: radiusScale.full, marginBottom: 10, flex: 1 },
  heroProgressFill: { height: '100%', backgroundColor: DS.lime, borderRadius: radiusScale.xs },
  heroMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  heroCount: { fontSize: typeScale.footnote.fontSize, fontWeight: '700', color: DS.textMuted },
  timerPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.full, paddingHorizontal: 10, paddingVertical: 4
  },
  timerText: { fontSize: typeScale.footnote.fontSize, fontWeight: '800' },

  questionCard: {
    backgroundColor: DS.surfaceHigh, margin: 16, borderRadius: radiusScale.lg, padding: 16
  },
  questionText: { fontSize: typeScale.headline.fontSize, fontWeight: '700', color: DS.textPrimary, lineHeight: 28 },
  optionsList: { paddingHorizontal: 16, gap: 10 },
  option: {
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, padding: 14,
    flexDirection: 'row', alignItems: 'center', gap: 12
  },
  optionSelected: { backgroundColor: DS.lime + '1A' },
  optionLetter: {
    width: 30, height: 30, borderRadius: radiusScale.full, backgroundColor: DS.surfaceHighest,
    alignItems: 'center', justifyContent: 'center'
  },
  optionLetterSelected: { backgroundColor: DS.lime },
  optionLetterText: { fontSize: typeScale.footnote.fontSize, fontWeight: '900', color: DS.textPrimary },
  optionText: { flex: 1, fontSize: typeScale.subhead.fontSize, color: DS.textPrimary, lineHeight: 20 },
  optionTextSelected: { color: DS.lime, fontWeight: '700' },

  navRow: {
    flexDirection: 'row', gap: 10, padding: 16, backgroundColor: DS.surfaceLow
  },
  navBtn: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: DS.surfaceHigh, borderRadius: radiusScale.md, paddingVertical: 12
  },
  navBtnDisabled: { opacity: 0.4 },
  navBtnText: { fontSize: typeScale.callout.fontSize, fontWeight: '700', color: DS.textPrimary },
  nextBtn: {
    flex: 1, backgroundColor: DS.lime, borderRadius: radiusScale.md, paddingVertical: 12,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6
  },
  nextBtnText: { fontSize: typeScale.callout.fontSize, fontWeight: '800', color: DS.bg },

  emptyTitle: { fontSize: typeScale.headline.fontSize, fontWeight: '700', color: DS.textVariant },
  refreshBtn: { backgroundColor: DS.lime, borderRadius: radiusScale.md, paddingHorizontal: 24, paddingVertical: 10 },
  refreshBtnText: { fontSize: typeScale.subhead.fontSize, fontWeight: '700', color: DS.bg }
});

export default QuizScreen;