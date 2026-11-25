import React, { useEffect } from 'react';
import { View, StyleSheet, StatusBar } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Steps } from '../components/ui';
import { space, type } from '../theme/tokens';
import useReducedMotion from '../utils/useReducedMotion';
import { HS_STEPS } from './historicalStats/StepLayout';
import Animated, { 
  useSharedValue, 
  useAnimatedProps, 
  withTiming, 
  withSpring,
  Easing,
  FadeInDown,
  FadeIn
} from 'react-native-reanimated';
import Svg, { Path, Circle } from 'react-native-svg';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { haptic } from '../utils/haptics';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedCircle = Animated.createAnimatedComponent(Circle);

export default function HistoricalStatsSuccessScreen({ navigation, route }) {
  const { colors: DS, isDark } = useTheme();
  const s = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const sport = route.params?.sport;

  const checkProgress = useSharedValue(0);
  const circleProgress = useSharedValue(0);
  const scaleAnim = useSharedValue(0.5);

  useEffect(() => {
    // Under Reduce Motion the tick is simply there (the haptic still plays).
    if (reduceMotion) {
      scaleAnim.value = 1; circleProgress.value = 1; checkProgress.value = 1;
      haptic.success();
      return undefined;
    }
    // Sequence the success animations
    scaleAnim.value = withSpring(1, { damping: 12, stiffness: 90 });
    circleProgress.value = withTiming(1, { duration: 600, easing: Easing.out(Easing.cubic) });
    
    const t = setTimeout(() => {
      checkProgress.value = withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) });
      haptic.success();
    }, 400);
    return () => clearTimeout(t);
  }, [scaleAnim, circleProgress, checkProgress, reduceMotion]);

  const circleProps = useAnimatedProps(() => {
    const circumference = 2 * Math.PI * 46; // r=46
    return {
      strokeDasharray: circumference,
      strokeDashoffset: circumference * (1 - circleProgress.value),
    };
  });

  const checkProps = useAnimatedProps(() => {
    const length = 100; // approximate length of checkmark path
    return {
      strokeDasharray: length,
      strokeDashoffset: length * (1 - checkProgress.value),
    };
  });

  return (
    <View style={[s.screen, { paddingTop: insets.top + space.lg, paddingBottom: insets.bottom }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={DS.bg} />
      <Steps steps={HS_STEPS} current={2} style={{ marginHorizontal: space.xl }} />
      
      <View style={s.body}>
        <Animated.View style={[s.iconContainer, { transform: [{ scale: scaleAnim }] }]}>
          <Svg width="120" height="120" viewBox="0 0 100 100">
            {/* Background glowing circle */}
            <Circle cx="50" cy="50" r="46" fill={DS.lime + '1a'} />
            
            {/* Animated border circle */}
            <AnimatedCircle 
              cx="50" cy="50" r="46" 
              fill="transparent" 
              stroke={DS.lime} 
              strokeWidth="4"
              strokeLinecap="round"
              animatedProps={circleProps}
              transform="rotate(-90 50 50)" // Start from top
            />

            {/* Animated Checkmark */}
            <AnimatedPath
              d="M30 50 L45 65 L70 35"
              fill="transparent"
              stroke={DS.lime}
              strokeWidth="6"
              strokeLinecap="round"
              strokeLinejoin="round"
              animatedProps={checkProps}
            />
          </Svg>
        </Animated.View>

        <Animated.Text entering={reduceMotion ? undefined : FadeInDown.duration(500).delay(600)} style={s.h1} accessibilityRole="header">
          Stats submitted
        </Animated.Text>
        
        <Animated.Text entering={reduceMotion ? undefined : FadeInDown.duration(500).delay(700)} style={s.sub}>
          An admin checks your screenshots, then your past stats appear on your profile. Profile shows where it's up to.
        </Animated.Text>
      </View>

      <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(600).delay(900)} style={s.footer}>
        {/* Reset, so you can't swipe back onto this screen. The sport rides
            along: it was dropped, and MainApp fell back to its default. */}
        <Button label="Continue" icon="arrow-right" iconRight size="lg" fullWidth
          onPress={() => {
            haptic.impact();
            navigation.reset({ index: 0, routes: [{ name: 'MainApp', params: sport ? { sport } : undefined }] });
          }} />
      </Animated.View>
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: DS.bg },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 },
  
  iconContainer: {
    width: 120, height: 120,
    marginBottom: 40,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: DS.lime,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },

  // Animated.Text can't be AppText, so these take the type roles directly.
  h1: { ...type.title1, color: DS.textPrimary, textAlign: 'center' },
  sub: { ...type.body, color: DS.textMuted, marginTop: space.lg, textAlign: 'center' },

  footer: { paddingHorizontal: space.xl, paddingBottom: space.xl },
});
