// IconButton — an icon-only control that is always big enough to hit and always
// says what it does.
//
//   <IconButton icon="share-variant" label="Share match" onPress={share} />
//   <IconButton icon="bell-outline" label="Notifications" badge={5} />
//   <IconButton icon="close" label="Close" variant="filled" size={36} />
//
// `label` is required: it's what VoiceOver / TalkBack read, since there's no
// text to read. The visual can be small; the tap area never drops below the
// 44pt / 48dp floor.
import React from 'react';
import { Pressable, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../theme/ThemeContext';
import { touch, radius as radiusScale } from '../../theme/tokens';
import { haptic } from '../../utils/haptics';
import AppText from './AppText';

export default function IconButton({
  icon, label, onPress, variant = 'plain', size = 40, iconSize, color, badge, disabled = false, selected = false, style, ...rest
}) {
  const DS = useTheme().colors;
  if (__DEV__ && !label) console.warn(`IconButton "${icon}" needs a label — screen readers have nothing to read.`);
  const bg = variant === 'filled' ? DS.surfaceHigh : variant === 'tinted' ? DS.tintAccentStrong : 'transparent';
  const fg = color || (variant === 'tinted' || selected ? DS.lime : DS.textPrimary);
  const pad = Math.max(0, (touch.min - size) / 2);   // grow the hit area, not the visual
  return (
    <Pressable
      onPress={(e) => { if (disabled) return; haptic.tick?.(); onPress?.(e); }}
      disabled={disabled}
      hitSlop={{ top: pad, bottom: pad, left: pad, right: pad }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected }}
      style={({ pressed }) => [{
        width: size, height: size, borderRadius: size / 2, backgroundColor: bg,
        alignItems: 'center', justifyContent: 'center',
        opacity: disabled ? 0.4 : pressed ? 0.6 : 1,
      }, style]}
      {...rest}
    >
      <Icon name={icon} size={iconSize || Math.round(size * 0.55)} color={fg} />
      {!!badge && (
        <View style={{
          position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: radiusScale.full,
          backgroundColor: DS.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: DS.bg,
        }}>
          <AppText variant="micro" color="#ffffff" maxFontSizeMultiplier={1}>{badge > 99 ? '99+' : String(badge)}</AppText>
        </View>
      )}
    </Pressable>
  );
}
