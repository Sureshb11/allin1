// EmptyState / LoadingState — the two "nothing to show yet" faces of a screen.
//
// Every list used to draw its own: icons from 15 to 56pt, titles named
// emptyText / emptyTitle, subtitles emptySub / emptySubText / emptySubtext, each
// at its own size and colour. One component now, so an empty list reads the
// same everywhere:
//
//   <EmptyState icon="stadium" title="No grounds available" subtitle="Check back soon" />
//   <EmptyState compact icon="poll" title="No leaders yet" />          // inside a card
//   <EmptyState icon="whistle" title="No umpires" action={{ label: 'Register', onPress }} />
//
//   if (loading) return <LoadingState />;                              // full-screen
import React from 'react';
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme, useThemedStyles } from '../theme/ThemeContext';
import { type as typeScale, radius as radiusScale } from '../theme/tokens';

export default function EmptyState({ icon = 'inbox-outline', title, subtitle, action, compact = false, style }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  return (
    <View style={[s.wrap, compact && s.wrapCompact, style]} accessibilityRole="summary">
      <View style={[s.iconCircle, compact && s.iconCircleCompact]}>
        <Icon name={icon} size={compact ? 22 : 28} color={DS.lime} />
      </View>
      {!!title && <Text style={[s.title, compact && s.titleCompact]}>{title}</Text>}
      {!!subtitle && <Text style={s.subtitle}>{subtitle}</Text>}
      {!!action && (
        <TouchableOpacity accessibilityRole="button" onPress={action.onPress} style={s.action} disabled={action.disabled}>
          {!!action.icon && <Icon name={action.icon} size={16} color={DS.onLime} />}
          <Text style={s.actionText}>{action.label}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

export function LoadingState({ label, style }) {
  const DS = useTheme().colors;
  const s = useThemedStyles(makeStyles);
  return (
    <View style={[s.loading, style]} accessibilityRole="progressbar" accessibilityLabel={label || 'Loading'}>
      <ActivityIndicator size="large" color={DS.lime} />
      {!!label && <Text style={s.loadingText}>{label}</Text>}
    </View>
  );
}

const makeStyles = (DS) => StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: 48, paddingHorizontal: 32, gap: 8 },
  wrapCompact: { paddingVertical: 24, paddingHorizontal: 16, gap: 6 },
  iconCircle: {
    width: 64, height: 64, borderRadius: radiusScale.full, marginBottom: 6,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: DS.tintAccent, borderWidth: 1, borderColor: DS.borderAccent,
  },
  iconCircleCompact: { width: 48, height: 48, borderRadius: radiusScale.full, marginBottom: 2 },
  title: { fontSize: typeScale.body.fontSize, fontWeight: '800', letterSpacing: -0.2, color: DS.textPrimary, textAlign: 'center' },
  titleCompact: { fontSize: typeScale.callout.fontSize },
  subtitle: { fontSize: typeScale.footnote.fontSize, lineHeight: 19, color: DS.textMuted, textAlign: 'center', maxWidth: 300 },
  action: {
    marginTop: 10, flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: DS.lime, borderRadius: radiusScale.full, paddingHorizontal: 18, paddingVertical: 10,
  },
  actionText: { fontSize: typeScale.footnote.fontSize, fontWeight: '800', letterSpacing: 0.3, color: DS.onLime },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: DS.bg },
  loadingText: { fontSize: typeScale.footnote.fontSize, fontWeight: '600', color: DS.textMuted },
});
