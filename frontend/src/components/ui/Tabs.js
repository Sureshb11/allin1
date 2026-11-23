// Tabs — one control for the three tab styles the app uses today.
//
//   variant="pills"      section switcher (Pavilion's My Stats / Rankings / Scout)
//   variant="segmented"  two to four equal options (Players / Teams)
//   variant="underline"  sub-views inside a screen (Wins / Win % / Runs)
//
//   <Tabs variant="segmented" value={side} onChange={setSide}
//     items={[{ key: 'players', label: 'Players' }, { key: 'teams', label: 'Teams' }]} />
//
// The plan's rule: at most two visible levels of these above content.
import React from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../theme/ThemeContext';
import { radius, space, touch } from '../../theme/tokens';
import { haptic } from '../../utils/haptics';
import AppText from './AppText';

export default function Tabs({ items = [], value, onChange, variant = 'underline', scrollable, style }) {
  const DS = useTheme().colors;
  const pick = (k) => { if (k !== value) { haptic.tick?.(); onChange?.(k); } };

  if (variant === 'segmented') {
    return (
      <View accessibilityRole="tablist" style={[{
        flexDirection: 'row', padding: 3, borderRadius: radius.full, backgroundColor: DS.surfaceHigh,
        borderWidth: DS.mode === 'sunlight' ? 1.5 : 0, borderColor: DS.border,
      }, style]}>
        {items.map((it) => {
          const on = it.key === value;
          return (
            <Pressable key={it.key} onPress={() => pick(it.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
              accessibilityLabel={it.label}
              style={{ flex: 1, minHeight: 36, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center',
                backgroundColor: on ? DS.lime : 'transparent', flexDirection: 'row', gap: space.xs + 2 }}>
              {!!it.icon && <Icon name={it.icon} size={16} color={on ? DS.onLime : DS.textSecondary} />}
              <AppText variant="footnote" weight="800" color={on ? DS.onLime : DS.textSecondary} numberOfLines={1}>{it.label}</AppText>
            </Pressable>
          );
        })}
      </View>
    );
  }

  const Wrap = (scrollable ?? variant === 'pills') ? ScrollView : View;
  const wrapProps = Wrap === ScrollView
    ? { horizontal: true, showsHorizontalScrollIndicator: false, style: [{ flexGrow: 0, flexShrink: 0 }, style],
        contentContainerStyle: { gap: variant === 'pills' ? space.sm : space.xl, paddingHorizontal: space.lg } }
    : { style: [{ flexDirection: 'row', gap: space.xl, paddingHorizontal: space.lg }, style] };

  return (
    <Wrap accessibilityRole="tablist" {...wrapProps}>
      {items.map((it) => {
        const on = it.key === value;
        if (variant === 'pills') {
          return (
            <Pressable key={it.key} onPress={() => pick(it.key)} accessibilityRole="tab" accessibilityState={{ selected: on }}
              accessibilityLabel={it.label}
              style={{ minHeight: 40, paddingHorizontal: space.lg, borderRadius: radius.full, flexDirection: 'row', alignItems: 'center',
                gap: space.xs + 2, backgroundColor: on ? DS.lime : DS.surfaceHigh,
                borderWidth: DS.mode === 'sunlight' && !on ? 1.5 : 0, borderColor: DS.border }}>
              {!!it.icon && <Icon name={it.icon} size={16} color={on ? DS.onLime : DS.textSecondary} />}
              <AppText variant="footnote" weight="800" color={on ? DS.onLime : DS.textSecondary}>{it.label}</AppText>
              {it.count != null && <AppText variant="micro" color={on ? DS.onLime : DS.textMuted}>{it.count}</AppText>}
            </Pressable>
          );
        }
        return (
          <Pressable key={it.key} onPress={() => pick(it.key)} hitSlop={touch.hitSlop} accessibilityRole="tab"
            accessibilityState={{ selected: on }} accessibilityLabel={it.label}
            style={{ minHeight: 40, justifyContent: 'center', borderBottomWidth: 2.5, borderBottomColor: on ? DS.lime : 'transparent' }}>
            <AppText variant="subhead" weight={on ? '800' : '600'} color={on ? DS.lime : DS.textMuted}>
              {it.label}{it.count != null ? `  ${it.count}` : ''}
            </AppText>
          </Pressable>
        );
      })}
    </Wrap>
  );
}
