// GradientButton — the signature "Action-Taker" CTA from the Kinetic Athlete
// design system. A 135° lime gradient (lime #abd600 → limeBright #c4f82a)
// that simulates the high-contrast aesthetic of athletic gear.
//
// Shared across every sport so primary actions (Start Match, Create, Verify…)
// look identical app-wide.
//
//   <GradientButton label="Start Match" icon="cricket" onPress={…} />
//
// Props: label, icon (MaterialCommunityIcons name, optional), onPress,
// disabled, loading, style (outer), textStyle, iconRight (bool), height.

import { useEffect, useState } from 'react';
import { TouchableOpacity, Text, View, ActivityIndicator, StyleSheet, LayoutAnimation } from 'react-native';
import Svg, { Defs, LinearGradient as SvgGrad, Stop, Rect } from 'react-native-svg';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../theme/ThemeContext';
import { haptic } from '../utils/haptics';
import { type as typeScale, radius as radiusScale, fixed } from '../theme/tokens';

export default function GradientButton({
  label,
  icon,
  onPress,
  disabled = false,
  loading = false,
  style,
  textStyle,
  iconRight = false,
  height = 54,
  // 'lime' = the default athletic-green CTA. 'blue' follows the app's
  // "solid blue = commit action" rule (Start / Score / View Summary), so the
  // match-lifecycle screens stay on-theme instead of reading as all-green.
  variant = 'lime',
}) {
  const c = useTheme().colors;
  const [size, setSize] = useState({ w: 0, h: height });

  const blue = variant === 'blue';
  const from = blue ? c.blueDeep : c.lime;
  const to = blue ? c.blueDeep : c.limeBright;
  const fallbackInk = c.mode === 'dark' ? fixed.black : fixed.white;
  const ink = blue ? (c.onBlue || fixed.white) : (c.onLime || fallbackInk);

  const IconEl = icon ? <Icon name={icon} size={20} color={ink} /> : null;

  const press = () => { haptic.impact(); onPress?.(); };

  useEffect(() => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
  }, [loading]);

  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      activeOpacity={0.9}
      onPress={press}
      disabled={disabled || loading}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={[
        styles.btn, 
        { height, opacity: disabled ? 0.5 : 1 }, 
        c.mode === 'dark' ? {
          shadowColor: from, shadowOpacity: 0.25, shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 }, elevation: 6
        } : {},
        style,
        loading && { width: height, alignSelf: 'center', borderRadius: height / 2 }
      ]}
    >
      {/* 135° gradient fill (top-left → bottom-right) behind the content */}
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
        <Defs>
          <SvgGrad id="cta" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={from} stopOpacity="1" />
            <Stop offset="1" stopColor={to} stopOpacity="1" />
          </SvgGrad>
        </Defs>
        <Rect x="0" y="0" width={size.w || 400} height={size.h || height} fill="url(#cta)" />
      </Svg>

      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator color={ink} />
        ) : (
          <>
            {!iconRight && IconEl}
            {!!label && <Text style={[styles.label, { color: ink }, textStyle]}>{label}</Text>}
            {iconRight && IconEl}
          </>
        )}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  btn: {
    borderRadius: radiusScale.lg,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 2, elevation: 2 },
  label: { fontSize: typeScale.body.fontSize, fontWeight: '800', letterSpacing: 0.8 },
});
