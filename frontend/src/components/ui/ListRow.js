// ListRow — the standard row: leading avatar/icon, title and subtitle, trailing
// value or chevron. At least 56pt tall; the whole row is the tap target.
//
//   <ListRow title="Chennai Chargers" subtitle="6 matches · 2W" avatar={{ name, uri }} chevron onPress={open} />
//   <ListRow icon="bell-outline" title="Notifications" trailing="On" />
//   <ListRow title="Log out" tone="danger" icon="logout" onPress={confirmLogout} />
import React from 'react';
import { Pressable, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../theme/ThemeContext';
import { space, radius } from '../../theme/tokens';
import AppText from './AppText';
import Avatar from './Avatar';

export default function ListRow({
  title, subtitle, icon, avatar, leading, trailing, chevron = false, onPress, tone = 'primary',
  divider = false, disabled = false, numberOfLines = 1, accessibilityLabel, style,
}) {
  const DS = useTheme().colors;
  const fg = tone === 'danger' ? DS.dangerTxt : DS.textPrimary;
  const lead = leading || (avatar ? <Avatar size={40} {...avatar} /> : icon ? (
    <View style={{ width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
      backgroundColor: tone === 'danger' ? DS.tintDanger : DS.tintAccent }}>
      <Icon name={icon} size={20} color={tone === 'danger' ? DS.dangerTxt : DS.lime} />
    </View>
  ) : null);
  const content = (
    <>
      {lead}
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="subhead" color={fg} numberOfLines={numberOfLines}>{title}</AppText>
        {!!subtitle && <AppText variant="footnote" tone="muted" numberOfLines={numberOfLines} style={{ marginTop: 2 }}>{subtitle}</AppText>}
      </View>
      {typeof trailing === 'string' || typeof trailing === 'number'
        ? <AppText variant="callout" tone="secondary" tabular>{trailing}</AppText>
        : trailing}
      {chevron && <Icon name="chevron-right" size={22} color={DS.textMuted} />}
    </>
  );
  const rowStyle = ({ pressed } = {}) => [{
    minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md,
    paddingVertical: space.sm, paddingHorizontal: space.lg,
    backgroundColor: pressed ? DS.surfaceHigh : 'transparent',
    borderBottomWidth: divider ? 1 : 0, borderBottomColor: DS.border,
    opacity: disabled ? 0.45 : 1,
  }, style];
  if (!onPress) return <View style={rowStyle()}>{content}</View>;
  return (
    <Pressable onPress={onPress} disabled={disabled} style={rowStyle}
      accessibilityRole="button" accessibilityLabel={accessibilityLabel || [title, subtitle, typeof trailing === 'string' ? trailing : null].filter(Boolean).join(', ')}>
      {content}
    </Pressable>
  );
}
