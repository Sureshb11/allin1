// A big choice row for the historical-stats flow. `soon` draws it disabled with
// "Coming later" instead of a chevron that led to a "coming soon" alert.
import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../theme/ThemeContext';
import { AppText } from '../../components/ui';
import { radius, space } from '../../theme/tokens';

export default function Choice({ icon, title, blurb, onPress, primary, soon }) {
  const DS = useTheme().colors;
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onPress} disabled={soon}
      accessibilityRole="button" accessibilityState={{ disabled: !!soon }}
      accessibilityLabel={`${title}. ${blurb}${soon ? '. Coming later' : ''}`}
      style={[styles.row, { backgroundColor: primary ? DS.tintAccent : DS.surface, borderColor: primary ? DS.lime : DS.border },
        soon && { opacity: 0.6 }]}>
      <View style={[styles.icon, { backgroundColor: primary ? DS.lime : DS.surfaceHigh }]}>
        <Icon name={icon} size={24} color={primary ? DS.onLime : DS.textSecondary} />
      </View>
      <View style={{ flex: 1, gap: space.xs }}>
        <AppText variant="subhead" weight="800">{title}</AppText>
        <AppText variant="footnote" weight="400" tone="muted">{blurb}</AppText>
      </View>
      {soon
        ? <AppText variant="micro" tone="muted" upper>Later</AppText>
        : <Icon name="chevron-right" size={20} color={primary ? DS.lime : DS.textMuted} />}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.md + 2, padding: space.lg + 2, marginBottom: space.md + 2,
    borderRadius: radius.xl, borderWidth: 1.5,
  },
  icon: { width: 48, height: 48, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
});
