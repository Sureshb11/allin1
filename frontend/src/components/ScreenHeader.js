// ScreenHeader — the ONE header every pushed screen uses.
//
// Before this, each screen drew its own: four back-arrow icons at five sizes,
// titles at ten font sizes, and a dozen screens showed the native stack header
// AND their own title block under it ("Marketplace" twice). Now:
//
//   • Screens that keep the native header get this automatically — HomeStack's
//     `screenOptions.header` renders <NavScreenHeader/> from the route options
//     (headerTitle / title, headerSubtitle, headerRight). Nothing per screen.
//   • Screens that draw their header inline render <ScreenHeader/> directly:
//
//       <ScreenHeader title="Find a Coach" />
//       <ScreenHeader title="Umpires" subtitle="12 near you" right={<AddButton/>} />
//
// It clears the status bar / notch / Dynamic Island itself (safe-area inset),
// so callers never pad for it.
import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { type as typeScale, radius as radiusScale } from '../theme/tokens';

export const HEADER_TOKENS = {
  backIcon: 'arrow-left',
  backSize: 22,
  titleSize: 20,
  gutter: 16,
};

export default function ScreenHeader({
  title,
  subtitle,
  right,
  onBack,
  back = true,
  backIcon = HEADER_TOKENS.backIcon,
  style,
  titleStyle,
}) {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  const goBack = onBack || (() => navigation.goBack());

  return (
    <View style={[s.bar, { paddingTop: insets.top + 8 }, style]}>
      {back ? (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={backIcon === 'close' ? 'Close' : 'Go back'}
          hitSlop={8}
          onPress={goBack}
          style={s.back}>
          <Icon name={backIcon} size={HEADER_TOKENS.backSize} color={DS.textPrimary} />
        </TouchableOpacity>
      ) : null}
      <View style={s.titleBox}>
        {typeof title === 'string' || typeof title === 'number' ? (
          <Text style={[s.title, titleStyle]} numberOfLines={1} accessibilityRole="header">{title}</Text>
        ) : title}
        {!!subtitle && <Text style={s.subtitle} numberOfLines={1}>{subtitle}</Text>}
      </View>
      {right ? <View style={s.right}>{right}</View> : null}
    </View>
  );
}

/** Adapter for @react-navigation/stack's `header` option. */
export function NavScreenHeader({ navigation, route, options, back }) {
  const raw = options.headerTitle !== undefined ? options.headerTitle : options.title;
  const title = typeof raw === 'function' ? raw({ children: route.name }) : (raw ?? route.name);
  return (
    <ScreenHeader
      title={title}
      subtitle={options.headerSubtitle}
      right={typeof options.headerRight === 'function' ? options.headerRight({}) : options.headerRight}
      back={!!back && options.headerBackVisible !== false}
      onBack={() => navigation.goBack()}
    />
  );
}

/** A compact accent pill for a header's right slot ("Sell", "Upload" …). */
// `busy` swaps the icon for a spinner and ignores taps — a header Save that
// stayed live during the request could be tapped twice.
export function HeaderAction({ icon, label, onPress, accessibilityLabel, busy }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      accessibilityState={{ busy: !!busy, disabled: !!busy }}
      disabled={!!busy}
      hitSlop={6}
      onPress={onPress}
      style={label ? s.pill : s.iconBtn}>
      {busy ? <ActivityIndicator size="small" color={label ? DS.onLime : DS.textPrimary} />
        : !!icon && <Icon name={icon} size={label ? 14 : 20} color={label ? DS.onLime : DS.textPrimary} />}
      {!!label && <Text style={s.pillText}>{label}</Text>}
    </TouchableOpacity>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingBottom: 12, paddingHorizontal: HEADER_TOKENS.gutter,
    backgroundColor: DS.surfaceLow,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: DS.mode === 'dark' ? 'transparent' : DS.border,
  },
  back: { width: 38, height: 38, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center', marginLeft: -8 },
  titleBox: { flex: 1, minWidth: 0 },
  title: { fontSize: HEADER_TOKENS.titleSize, fontWeight: '800', letterSpacing: -0.3, color: DS.textPrimary },
  subtitle: { fontSize: typeScale.caption.fontSize, fontWeight: '600', color: DS.textMuted, marginTop: 1 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    backgroundColor: DS.lime, borderRadius: radiusScale.full, paddingHorizontal: 12, paddingVertical: 7,
  },
  pillText: { fontSize: typeScale.caption.fontSize, fontWeight: '800', letterSpacing: 0.3, color: DS.onLime },
  iconBtn: { width: 38, height: 38, borderRadius: radiusScale.full, alignItems: 'center', justifyContent: 'center' },
});
