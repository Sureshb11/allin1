// Card — a raised surface. Depth comes from tokens.elevation, which knows that a
// shadow is invisible on a black page and that sunlight mode wants a border.
//
//   <Card>…</Card>                         level 1, 16pt padding
//   <Card level={2} onPress={open}>…</Card>  pressable, springs on press
//   <Card padding="none">…</Card>           edge-to-edge media
import React, { useRef } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { elevation, radius as R, space, motion } from '../../theme/tokens';

export default function Card({
  level = 1, padding = 'lg', radius = 'lg', onPress, accessibilityLabel, style, children, ...rest
}) {
  const DS = useTheme().colors;
  const scale = useRef(new Animated.Value(1)).current;
  const base = [
    elevation(DS, level),
    { borderRadius: R[radius] ?? radius, padding: space[padding] ?? padding, overflow: 'hidden' },
    style,
  ];
  if (!onPress) return <View style={base} {...rest}>{children}</View>;
  const to = (v) => Animated.spring(scale, { toValue: v, useNativeDriver: true, ...motion.rnSpring.snappy }).start();
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable onPress={onPress} onPressIn={() => to(0.985)} onPressOut={() => to(1)}
        accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={base} {...rest}>
        {children}
      </Pressable>
    </Animated.View>
  );
}
