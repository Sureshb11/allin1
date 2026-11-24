// Skeleton — a placeholder shaped like the content that's loading.
//
//   <Skeleton width={120} height={14} />            a line
//   <Skeleton circle size={40} />                    an avatar
//   <Skeleton.Text lines={3} />                      a paragraph (last line shorter)
//   <Skeleton.Row />                                 avatar + two lines, like a ListRow
//   <Skeleton.List rows={6} />                       a screen of rows — the loading state of a list
//   <Skeleton.List card rows={3} />                  the same as cards (feeds, bookings, tournaments)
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
      {avatar ? <Skeleton circle size={avatar} /> : null}
      <View style={{ flex: 1 }}><Skeleton.Text lines={2} lineHeight={12} lastWidth="45%" /></View>
    </View>
  );
};

// A whole list's loading state, shaped like its rows, in place of a spinner.
// `card` draws each row as a surface card with a footer line; `avatar={0}`
// leaves the leading circle out (news, tournaments). Not announced to screen
// readers row by row — the container says "Loading".
Skeleton.List = function SkeletonList({ rows = 6, card = false, avatar = 40, style }) {
  const DS = useTheme().colors;
  const items = Array.from({ length: rows });
  return (
    <View accessible accessibilityLabel="Loading" accessibilityRole="progressbar"
      style={[{ paddingHorizontal: space.lg, paddingTop: space.md, gap: card ? space.md : 0 }, style]}>
      {items.map((_, i) => (card ? (
        <View key={i} style={{ backgroundColor: DS.surface, borderRadius: R.lg, borderWidth: 1, borderColor: DS.border, padding: space.lg, gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            {avatar ? <Skeleton circle size={avatar} /> : null}
            <View style={{ flex: 1 }}><Skeleton.Text lines={2} lineHeight={12} lastWidth="55%" /></View>
          </View>
          <Skeleton height={32} radius={R.sm} width="40%" />
        </View>
      ) : (
        <Skeleton.Row key={i} avatar={avatar || 0}
          style={{ borderBottomWidth: i < rows - 1 ? 1 : 0, borderBottomColor: DS.border }} />
      )))}
    </View>
  );
};
