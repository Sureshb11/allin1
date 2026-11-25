// StatusPill — a match / tournament / booking state, the same everywhere.
//
//   <StatusPill status="live" />          red, pulsing dot (still under Reduce Motion)
//   <StatusPill status="final" />
//   <StatusPill status="registering" label="Open · 3 slots" />
//
// Statuses map straight from the API's strings, so callers pass what they have:
// match ('live', 'scheduled', 'completed', 'break', 'abandoned'), tournament
// ('registration'), booking ('requested', 'pending_payment', 'confirmed',
// 'declined', 'cancelled').
import React, { useEffect, useRef } from 'react';
import { Animated, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { radius, space, radius as radiusScale } from '../../theme/tokens';
import useReducedMotion from '../../utils/useReducedMotion';
import AppText from './AppText';

const KIND = {
  live:            { label: 'LIVE',        tone: 'live',    dot: true },
  break:           { label: 'BREAK',       tone: 'warn' },
  scheduled:       { label: 'UPCOMING',    tone: 'neutral' },
  upcoming:        { label: 'UPCOMING',    tone: 'neutral' },
  completed:       { label: 'FINAL',       tone: 'accent' },
  final:           { label: 'FINAL',       tone: 'accent' },
  abandoned:       { label: 'ABANDONED',   tone: 'muted' },
  registration:    { label: 'REGISTERING', tone: 'accent' },
  registering:     { label: 'REGISTERING', tone: 'accent' },
  requested:       { label: 'REQUESTED',   tone: 'warn' },
  pending_payment: { label: 'PAY NOW',     tone: 'warn' },
  confirmed:       { label: 'CONFIRMED',   tone: 'accent' },
  declined:        { label: 'DECLINED',    tone: 'danger' },
  cancelled:       { label: 'CANCELLED',   tone: 'muted' },
};

// A palette colour at an opacity — so a tint always matches its theme's own
// warn/accent colour (light mode's warn is red, dark's is amber).
const withAlpha = (hex, a) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

function colours(DS, tone) {
  const sunlight = DS.mode === 'sunlight';
  switch (tone) {
    case 'live':   return { fg: DS.live, bg: sunlight ? DS.surface : DS.tintDanger, border: sunlight ? DS.live : DS.borderDanger };
    case 'danger': return { fg: DS.dangerTxt, bg: sunlight ? DS.surface : DS.tintDanger, border: sunlight ? DS.dangerTxt : DS.borderDanger };
    case 'warn':   return { fg: DS.warn, bg: sunlight ? DS.surface : withAlpha(DS.warn, 0.12), border: sunlight ? DS.warn : withAlpha(DS.warn, 0.35) };
    case 'accent': return { fg: DS.lime, bg: sunlight ? DS.surface : DS.tintAccent, border: sunlight ? DS.lime : DS.borderAccent };
    case 'muted':  return { fg: DS.textMuted, bg: DS.surfaceHigh, border: DS.border };
    default:       return { fg: DS.textSecondary, bg: DS.surfaceHigh, border: DS.border };
  }
}

export default function StatusPill({ status, label, size = 'md', style }) {
  const DS = useTheme().colors;
  const k = KIND[String(status || '').toLowerCase()] || { label: String(status || '').toUpperCase(), tone: 'neutral' };
  const C = colours(DS, k.tone);
  const reduced = useReducedMotion();
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!k.dot || reduced) { pulse.setValue(1); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.3, duration: 650, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [k.dot, reduced, pulse]);
  const small = size === 'sm';
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={label || k.label}
      style={[{
        alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: space.xs + 1,
        height: small ? 20 : 24, paddingHorizontal: small ? space.sm : space.sm + 2, borderRadius: radius.full,
        backgroundColor: C.bg, borderWidth: 1, borderColor: C.border,
      }, style]}
    >
      {k.dot && <Animated.View style={{ width: 6, height: 6, borderRadius: radiusScale.full, backgroundColor: C.fg, opacity: pulse }} />}
      <AppText variant="micro" weight="900" color={C.fg} maxFontSizeMultiplier={1.2}>{label || k.label}</AppText>
    </View>
  );
}
