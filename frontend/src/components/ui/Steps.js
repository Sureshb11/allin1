// Steps — where you are in a flow that spans several screens.
//
//   <Steps steps={MATCH_STEPS} current={0} />      Create · Toss · Openers · Score
//
// Done steps show a tick, the current one is filled with the accent, the rest
// wait in a quiet surface. The strip is one screen-reader element: "Step 1 of
// 4, Create".
import React from 'react';
import { View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../theme/ThemeContext';
import { space, radius as radiusScale } from '../../theme/tokens';
import AppText from './AppText';

/** Starting a cricket match: Start match → Toss & XI → openers → the scoring pad. */
export const MATCH_STEPS = ['Create', 'Toss', 'Openers', 'Score'];

const DOT = 20;

export default function Steps({ steps = MATCH_STEPS, current = 0, style }) {
  const DS = useTheme().colors;
  const line = (on, hidden) => (
    <View style={{ flex: 1, height: 2, borderRadius: radiusScale.full, backgroundColor: hidden ? 'transparent' : on ? DS.lime : DS.border }} />
  );
  return (
    <View
      accessible
      accessibilityLabel={`Step ${current + 1} of ${steps.length}, ${steps[current]}`}
      style={[{ flexDirection: 'row' }, style]}>
      {steps.map((label, i) => {
        const done = i < current;
        const now = i === current;
        return (
          <View key={label} style={{ flex: 1, alignItems: 'center', gap: space.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
              {line(i <= current, i === 0)}
              <View style={{
                width: DOT, height: DOT, borderRadius: DOT / 2, alignItems: 'center', justifyContent: 'center',
                backgroundColor: now ? DS.lime : done ? DS.tintAccentStrong : DS.surfaceHigh,
                borderWidth: !now && !done && DS.mode === 'sunlight' ? 1.5 : 0, borderColor: DS.border,
              }}>
                {done
                  ? <Icon name="check" size={13} color={DS.lime} />
                  : <AppText variant="micro" color={now ? DS.onLime : DS.textMuted} maxFontSizeMultiplier={1}>{i + 1}</AppText>}
              </View>
              {line(i < current, i === steps.length - 1)}
            </View>
            <AppText variant="micro" weight={now ? '800' : '600'} numberOfLines={1}
              tone={now ? 'primary' : done ? 'secondary' : 'muted'} maxFontSizeMultiplier={1.2}>
              {label}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}
