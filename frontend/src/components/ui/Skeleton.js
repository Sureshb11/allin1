// Skeleton — a placeholder shaped like the content that's loading.
//
//   <Skeleton width={120} height={14} />            a line
//   <Skeleton circle size={40} />                    an avatar
//   <Skeleton.Text lines={3} />                      a paragraph (last line shorter)
//   <Skeleton.Row />                                 avatar + two lines, like a ListRow
//
// Theme colours, a gentle opacity pulse on the native driver (cheap even with
// dozens on screen), static under Reduce Motion, and the loop always stops on
// unmount. Replaces components/Skeleton.js (light greys in dark mode) and
// components/Shimmer.js (a loop that never stopped).
import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { radius as R, space } from '../../theme/tokens';
import useReducedMotion from '../../utils/useReducedMotion';

function usePulse() {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    if (reduced) { v.setValue(0.7); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0.55, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [reduced, v]);
  return v;
}

export default function Skeleton({ width = '100%', height = 14, circle = false, size, radius, style }) {
  const DS = useTheme().colors;
  const opacity = usePulse();
  const w = circle ? (size || height) : width;
  const h = circle ? (size || height) : height;
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{
        width: w, height: h, opacity,
        borderRadius: circle ? 999 : (radius ?? R.sm),
        backgroundColor: DS.mode === 'sunlight' ? DS.border : DS.surfaceHighest,
      }, style]}
    />
  );
}

Skeleton.Text = function SkeletonText({ lines = 2, lineHeight = 12, gap = space.sm, lastWidth = '60%', style }) {
  return (
    <View style={[{ gap }, style]}>
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton key={i} height={lineHeight} width={i === lines - 1 && lines > 1 ? lastWidth : '100%'} />
      ))}
    </View>
  );
};

Skeleton.Row = function SkeletonRow({ avatar = 40, style }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md }, style]}>
      <Skeleton circle size={avatar} />
      <View style={{ flex: 1 }}><Skeleton.Text lines={2} lineHeight={12} lastWidth="45%" /></View>
    </View>
  );
};
