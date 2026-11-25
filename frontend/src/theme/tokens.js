// Design tokens — the one place sizes, spacing, corners, depth and motion come
// from (docs/UI-UX-MODERNISATION-PLAN.md, Phase 0). Colours stay in
// ThemeContext's palettes (`DS.*`), because they change with the theme; these
// don't.
//
// The type scale was derived from what the app already uses, so adopting it
// tightens the app rather than redesigning it: the 39 sizes in use today
// (7 … 56, half-sizes included) collapse onto 12 roles, and nothing goes below
// 11pt — the floor for reading a scoreboard outdoors.
//
//   import { type, space, radius, motion, touch, elevation } from '../theme/tokens';
//   <AppText variant="title2">  — prefer the component over raw `type` styles.

import { Platform } from 'react-native';

// ── Type ──────────────────────────────────────────────────────────────────────
// size · weight · lineHeight · letterSpacing · maxScale (cap on the phone's text
// size setting: generous for reading text, tighter for dense labels and big
// numbers that would otherwise push a scoreboard off the screen).
export const type = {
  micro:      { fontSize: 11, fontWeight: '700', lineHeight: 14, letterSpacing: 0.6, maxScale: 1.3 },  // was 7–11.5
  caption:    { fontSize: 12, fontWeight: '600', lineHeight: 16, letterSpacing: 0.2, maxScale: 1.4 },  // was 12, 12.5
  footnote:   { fontSize: 13, fontWeight: '500', lineHeight: 18, letterSpacing: 0,   maxScale: 1.5 },  // was 13, 13.5
  callout:    { fontSize: 14, fontWeight: '500', lineHeight: 20, letterSpacing: 0,   maxScale: 1.6 },  // was 14, 14.5
  subhead:    { fontSize: 15, fontWeight: '600', lineHeight: 20, letterSpacing: 0,   maxScale: 1.6 },  // was 15, 15.5
  body:       { fontSize: 16, fontWeight: '400', lineHeight: 22, letterSpacing: 0,   maxScale: 1.6 },  // was 16
  headline:   { fontSize: 18, fontWeight: '800', lineHeight: 24, letterSpacing: -0.2, maxScale: 1.4 }, // was 17–19
  title3:     { fontSize: 20, fontWeight: '800', lineHeight: 26, letterSpacing: -0.3, maxScale: 1.3 }, // was 20, 21
  title2:     { fontSize: 24, fontWeight: '800', lineHeight: 30, letterSpacing: -0.4, maxScale: 1.3 }, // was 22, 24
  title1:     { fontSize: 28, fontWeight: '900', lineHeight: 34, letterSpacing: -0.5, maxScale: 1.25 },// was 26–30
  largeTitle: { fontSize: 34, fontWeight: '900', lineHeight: 40, letterSpacing: -0.8, maxScale: 1.2 }, // was 32–36
  display:    { fontSize: 44, fontWeight: '900', lineHeight: 50, letterSpacing: -1,   maxScale: 1.15 },// was 40–56
};
export const TYPE_ROLES = Object.keys(type);

export const weight = { regular: '400', medium: '500', semibold: '600', bold: '700', heavy: '800', black: '900' };

// Nearest role for an old raw size — used by the migration codemod and handy
// when converting a screen by hand.
export function roleForSize(size) {
  const n = Number(size);
  if (n < 12) return 'micro';
  if (n < 13) return 'caption';
  if (n < 14) return 'footnote';
  if (n < 15) return 'callout';
  if (n < 16) return 'subhead';
  if (n < 17) return 'body';
  if (n < 20) return 'headline';
  if (n < 22) return 'title3';
  if (n < 26) return 'title2';
  if (n < 32) return 'title1';
  if (n < 40) return 'largeTitle';
  return 'display';
}

// ── Spacing — a 4pt grid ──────────────────────────────────────────────────────
export const space = {
  none: 0, xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24, '3xl': 32, '4xl': 40, '5xl': 48,
};
// The standard screen gutter and the gap between stacked cards.
export const gutter = space.lg;
export const stackGap = space.md;

// ── Corners ───────────────────────────────────────────────────────────────────
export const radius = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28, full: 999 };
// A rounded box inside a rounded box looks right when the inner radius is the
// outer one less the padding between them (concentric corners — the rule iOS 26
// applies to everything inside its bars).
export const concentric = (outer, padding) => Math.max(radius.xs, outer - padding);

// ── Touch ─────────────────────────────────────────────────────────────────────
// 44pt (iOS) / 48dp (Android) is the floor for anything tappable.
export const touch = {
  min: Platform.OS === 'android' ? 48 : 44,
  hitSlop: { top: 8, bottom: 8, left: 8, right: 8 },
};

const StyleSheetHairline = Platform.OS === 'ios' ? 0.5 : 1;

// ── Depth ─────────────────────────────────────────────────────────────────────
// Raised surfaces read differently per theme: shadows vanish on a black page, so
// dark mode lifts with a lighter surface and a hairline; light mode uses a soft
// shadow; sunlight mode — whose whole premise is "no washes" — uses a solid
// border only. level 0 = flat on the page, 3 = floating (sheets, the dock).
export function elevation(DS, level = 1) {
  const L = Math.max(0, Math.min(3, level));
  const surfaces = [DS.bg, DS.surface, DS.surfaceHigh, DS.surfaceHighest];
  if (DS.mode === 'sunlight') {
    return { backgroundColor: DS.surface, borderWidth: L ? 1.5 : 0, borderColor: DS.border };
  }
  if (DS.mode === 'dark') {
    return {
      backgroundColor: surfaces[L],
      borderWidth: L ? 1 : 0,
      borderColor: L ? 'rgba(255,255,255,0.06)' : 'transparent',
      ...(L >= 3 ? { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 12 } : null),
    };
  }
  const shadow = [
    null,
    { shadowOpacity: 0.06, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 },
    { shadowOpacity: 0.09, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
    { shadowOpacity: 0.14, shadowRadius: 20, shadowOffset: { width: 0, height: 10 }, elevation: 10 },
  ][L];
  return {
    backgroundColor: DS.surface,
    borderWidth: L ? StyleSheetHairline : 0,
    borderColor: DS.border,
    ...(shadow ? { shadowColor: '#000', ...shadow } : null),
  };
}
// ── Motion ────────────────────────────────────────────────────────────────────
// Durations for fades and colour changes; springs for anything that moves.
// `spring.*` are react-native-reanimated withSpring configs; `rnSpring.*` the
// equivalent for React Native's Animated.spring. Both are switched off by
// useReducedMotion() when the user has Reduce Motion on.
export const motion = {
  duration: { fast: 120, base: 200, slow: 320 },
  spring: {
    snappy: { damping: 22, stiffness: 320, mass: 1 },   // presses, toggles
    gentle: { damping: 20, stiffness: 160, mass: 1 },   // sheets, layout changes
    bouncy: { damping: 11, stiffness: 220, mass: 1 },   // celebrations only
  },
  rnSpring: {
    snappy: { speed: 40, bounciness: 0 },
    gentle: { speed: 16, bounciness: 6 },
    bouncy: { speed: 14, bounciness: 12 },
  },
  pressScale: 0.97,
};

// ── Layering ──────────────────────────────────────────────────────────────────
export const layer = { base: 0, raised: 10, sticky: 20, dock: 30, sheet: 40, toast: 50 };

// Colours that are the same in every theme ON PURPOSE — not palette colours.
// Shadows are black whatever the theme; text and scrims that sit on a photo or
// on a saturated hero card are white / black for the photo's sake, not the
// theme's. Naming them here keeps raw hex out of screens and says why.
// (Anything that SHOULD follow the theme belongs in ThemeContext's palettes.)
export const fixed = {
  shadow: '#000000',
  white: '#ffffff',
  black: '#000000',
  whatsapp: '#25D366',                                   // WhatsApp share buttons, by their brand
  whiteA: (a) => `rgba(255,255,255,${a})`,               // white at an alpha (text / hairlines on photos)
  blackA: (a) => `rgba(0,0,0,${a})`,                     // scrims and shades over photos
};
