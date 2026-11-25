// FilterSheet + FilterButton — the plan's rule for filters: at most two visible
// layers of tabs above content; everything past that lives in this sheet,
// behind a button that says how many filters are on.
//
//   const sheet = useRef(null);
//   <FilterButton count={active} onPress={() => sheet.current?.present()} />
//   <FilterSheet ref={sheet} resultLabel={`Show ${n} players`} onReset={reset}
//     sections={[
//       { key: 'sort', title: 'Rank by', value: boardId, onChange: setBoardId,
//         options: [{ key: 'runs', label: 'Runs' }, …] },
//       { key: 'where', title: 'Where', value: placeKey, onChange: pickPlace,
//         options: [{ key: null, label: 'Everywhere', icon: 'earth' }, …] },
//     ]} />
//
// Choices apply as you tap them — the list behind the sheet updates, and the
// footer button reports the count — so there's no separate Apply step to forget.
import React, { forwardRef } from 'react';
import { Pressable, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../theme/ThemeContext';
import { radius, space, touch, radius as radiusScale } from '../../theme/tokens';
import { haptic } from '../../utils/haptics';
import AppText from './AppText';
import Button from './Button';
import Chip from './Chip';
import Sheet from './Sheet';

export function FilterButton({ count = 0, onPress, label = 'Filters', style }) {
  const DS = useTheme().colors;
  const on = count > 0;
  return (
    <Pressable onPress={() => { haptic.tick?.(); onPress?.(); }} hitSlop={touch.hitSlop}
      accessibilityRole="button" accessibilityLabel={on ? `${label}, ${count} on` : label}
      style={({ pressed }) => [{
        minHeight: 44, paddingHorizontal: space.md, borderRadius: radius.full, flexDirection: 'row', alignItems: 'center',
        gap: space.xs + 2, backgroundColor: on ? DS.tintAccent : DS.surfaceHigh,
        borderWidth: 1, borderColor: on ? DS.borderAccent : DS.border, opacity: pressed ? 0.8 : 1,
      }, style]}>
      <Icon name="tune-variant" size={18} color={on ? DS.lime : DS.textSecondary} />
      <AppText variant="footnote" weight="800" color={on ? DS.lime : DS.textSecondary}>{label}</AppText>
      {on && (
        <View style={{ minWidth: 18, height: 18, borderRadius: radiusScale.full, paddingHorizontal: 5, backgroundColor: DS.lime, alignItems: 'center', justifyContent: 'center' }}>
          <AppText variant="micro" color={DS.onLime} tabular>{count}</AppText>
        </View>
      )}
    </Pressable>
  );
}

const FilterSheet = forwardRef(function FilterSheet({ title = 'Filters', sections = [], resultLabel = 'Show results', onReset, canReset }, ref) {
  const close = () => ref?.current?.dismiss();
  return (
    <Sheet ref={ref} title={title}
      footer={(
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          {onReset ? <Button label="Reset" variant="secondary" disabled={canReset === false} onPress={onReset} /> : null}
          <View style={{ flex: 1 }}><Button label={resultLabel} fullWidth onPress={close} /></View>
        </View>
      )}>
      <View style={{ paddingHorizontal: space.xl, gap: space.xl, paddingBottom: space.sm }}>
        {sections.filter((sec) => sec.options?.length).map((sec) => (
          <View key={sec.key} style={{ gap: space.md }}>
            <AppText variant="micro" tone="muted" upper>{sec.title}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
              {sec.options.map((o) => (
                <Chip key={String(o.key)} label={o.label} icon={o.icon} count={o.count}
                  selected={o.key === sec.value}
                  onPress={() => { if (o.key !== sec.value) sec.onChange?.(o.key); }} />
              ))}
            </View>
            {sec.note ? <AppText variant="caption" weight="400" tone="muted">{sec.note}</AppText> : null}
          </View>
        ))}
      </View>
    </Sheet>
  );
});

export default FilterSheet;
