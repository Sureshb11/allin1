// Button — the app's one button.
//
//   <Button label="Start match" onPress={go} />                       primary
//   <Button label="Cancel" variant="secondary" />
//   <Button label="See all" variant="ghost" size="sm" icon="chevron-right" iconRight />
//   <Button label="Delete team" variant="destructive" loading={busy} />
//   <Button label="Cancel booking" variant="secondary" tone="danger" />   quiet, red text
//
// Sizes: sm 36 · md 44 (the touch floor) · lg 52. A spring press-scale on the
// native driver and a haptic: impact for primary/destructive, tick otherwise.
import React, { useRef } from 'react';
import { Animated, Pressable, ActivityIndicator } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../theme/ThemeContext';
import { radius, space, motion, touch } from '../../theme/tokens';
import { haptic } from '../../utils/haptics';
import AppText from './AppText';

const SIZES = {
  sm: { height: 36, px: space.md, text: 'footnote', icon: 16 },
  md: { height: Math.max(44, touch.min), px: space.lg, text: 'subhead', icon: 18 },
  lg: { height: 52, px: space.xl, text: 'headline', icon: 20 },
};

function palette(DS, variant, tone) {
  // tone="danger" on secondary/ghost: a step that undoes something, without a full red slab.
  if (tone === 'danger' && variant === 'secondary') return { bg: DS.surfaceHigh, fg: DS.dangerTxt, border: DS.border };
  if (tone === 'danger' && variant === 'ghost') return { bg: 'transparent', fg: DS.dangerTxt, border: 'transparent' };
  switch (variant) {
    case 'secondary':   return { bg: DS.surfaceHigh, fg: DS.textPrimary, border: DS.border };
    case 'ghost':       return { bg: 'transparent', fg: DS.lime, border: 'transparent' };
    case 'destructive': return { bg: DS.danger, fg: '#ffffff', border: DS.danger };
    case 'primary':
    default:            return { bg: DS.lime, fg: DS.onLime, border: DS.lime };
  }
}

export default function Button({
  label, onPress, variant = 'primary', tone, size = 'md', icon, iconRight = false, loading = false,
  disabled = false, fullWidth = false, haptics = true, style, accessibilityLabel, ...rest
}) {
  const DS = useTheme().colors;
  const S = SIZES[size] || SIZES.md;
  const C = palette(DS, variant, tone);
  const scale = useRef(new Animated.Value(1)).current;
  const off = disabled || loading;

  const pressTo = (to) => Animated.spring(scale, { toValue: to, useNativeDriver: true, ...motion.rnSpring.snappy }).start();
  const handlePress = (e) => {
    if (off) return;
    if (haptics) (variant === 'primary' || variant === 'destructive' ? haptic.impact : haptic.tick)?.();
    onPress?.(e);
  };

  const iconEl = icon ? <Icon name={icon} size={S.icon} color={C.fg} /> : null;
  return (
    <Animated.View style={[{ transform: [{ scale }] }, fullWidth && { alignSelf: 'stretch' }, style]}>
      <Pressable
        onPress={handlePress}
        onPressIn={() => !off && pressTo(motion.pressScale)}
        onPressOut={() => pressTo(1)}
        disabled={off}
        hitSlop={size === 'sm' ? touch.hitSlop : undefined}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel || label}
        accessibilityState={{ disabled: off, busy: loading }}
        style={{
          height: S.height, paddingHorizontal: S.px, borderRadius: radius.full,
          backgroundColor: C.bg, borderWidth: variant === 'secondary' ? 1 : 0, borderColor: C.border,
          flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm,
          opacity: disabled ? 0.45 : 1,
        }}
        {...rest}
      >
        {loading ? <ActivityIndicator color={C.fg} /> : (
          <>
            {!iconRight && iconEl}
            {!!label && <AppText variant={S.text} weight="800" color={C.fg} numberOfLines={1}>{label}</AppText>}
            {iconRight && iconEl}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}
