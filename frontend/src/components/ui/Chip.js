// Chip — a filter or choice. Selected chips fill with the accent tint; in
// sunlight mode (no washes) they get a solid accent border instead.
//
//   <Chip label="Chennai" icon="map-marker" selected={city === 'chennai'} onPress={…} />
//   <Chip label="Filters" icon="tune-variant" count={2} onPress={openSheet} />
import React from 'react';
import { Pressable } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../theme/ThemeContext';
import { radius, space, touch, radius as radiusScale } from '../../theme/tokens';
import { haptic } from '../../utils/haptics';
import AppText from './AppText';

export default function Chip({ label, icon, selected = false, count, onPress, disabled = false, style }) {
  const DS = useTheme().colors;
  const sunlight = DS.mode === 'sunlight';
  const fg = selected ? (sunlight ? DS.textPrimary : DS.lime) : DS.textSecondary;
  return (
    <Pressable
      onPress={() => { if (disabled) return; haptic.tick?.(); onPress?.(); }}
      disabled={disabled}
      hitSlop={touch.hitSlop}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      accessibilityLabel={count ? `${label}, ${count} selected` : label}
      style={({ pressed }) => [{
        height: 36, paddingHorizontal: space.md, borderRadius: radius.full,
        flexDirection: 'row', alignItems: 'center', gap: space.xs + 2,
        backgroundColor: selected ? (sunlight ? DS.surface : DS.tintAccentStrong) : DS.surfaceHigh,
        borderWidth: selected ? (sunlight ? 2 : 1) : (sunlight ? 1.5 : 0),
        borderColor: selected ? (sunlight ? DS.lime : DS.borderAccent) : DS.border,
        opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
      }, style]}
    >
      {!!icon && <Icon name={icon} size={16} color={fg} />}
      <AppText variant="footnote" weight={selected ? '800' : '600'} color={fg} numberOfLines={1}>{label}</AppText>
      {!!count && (
        <AppText variant="micro" color={DS.onLime} maxFontSizeMultiplier={1}
          style={{ backgroundColor: DS.lime, borderRadius: radiusScale.sm, minWidth: 18, paddingHorizontal: 5, textAlign: 'center', overflow: 'hidden' }}>
          {count}
        </AppText>
      )}
    </Pressable>
  );
}
