// AppText — text in one of the 12 type roles, in a theme colour.
//
//   <AppText variant="title2">Matches</AppText>
//   <AppText variant="micro" tone="muted" upper>THIS OVER</AppText>
//   <AppText variant="display" tabular>153/4</AppText>
//
// Replaces raw fontSize/fontWeight. Each role caps how far the phone's text-size
// setting can grow it (tokens.type[*].maxScale), so reading text scales freely
// while a scoreboard can't push itself off the screen.
import React from 'react';
import { Text } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { type } from '../../theme/tokens';

// Semantic colours → palette keys. `accent` follows the active sport's colour.
const TONES = {
  primary: 'textPrimary',
  secondary: 'textSecondary',
  muted: 'textMuted',
  accent: 'lime',
  danger: 'dangerTxt',
  warn: 'warn',
  onAccent: 'onLime',
  live: 'live',
};

export default function AppText({
  variant = 'body', tone = 'primary', color, weight, align, upper = false, tabular = false,
  style, children, maxFontSizeMultiplier, ...rest
}) {
  const DS = useTheme().colors;
  const t = type[variant] || type.body;
  return (
    <Text
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? t.maxScale}
      style={[
        {
          fontSize: t.fontSize,
          lineHeight: t.lineHeight,
          letterSpacing: t.letterSpacing,
          fontWeight: weight || t.fontWeight,
          color: color || DS[TONES[tone]] || DS.textPrimary,
        },
        align && { textAlign: align },
        upper && { textTransform: 'uppercase' },
        tabular && { fontVariant: ['tabular-nums'] },
        style,
      ]}
      {...rest}
    >
      {children}
    </Text>
  );
}
