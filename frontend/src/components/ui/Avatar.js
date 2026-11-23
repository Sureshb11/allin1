// Avatar — a player or team picture, with initials when there's no picture.
// One component in place of HexAvatar / PlayerAvatar / BatsmanAvatar for new
// work (those stay until their screens are converted).
//
//   <Avatar name="Chennai Chargers" uri={logoUrl} size={44} />
//   <Avatar name="Rahul Dev" size={32} ring />                 accent ring (e.g. "on strike")
//   <Avatar name="QA Test XI A" shape="rounded" />             team crest shape
//
// Initials sit on a tinted surface, never a pale pastel disc: those glared on
// the dark theme (the old podium avatars).
import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import AppText from './AppText';

export function initialsOf(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export default function Avatar({ name, uri, size = 40, shape = 'circle', ring = false, style }) {
  const DS = useTheme().colors;
  const [failed, setFailed] = useState(false);
  const r = shape === 'rounded' ? Math.round(size * 0.28) : size / 2;
  const showImage = !!uri && !failed;
  const variant = size >= 56 ? 'title3' : size >= 40 ? 'subhead' : size >= 28 ? 'caption' : 'micro';
  return (
    <View
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[{
        width: size, height: size, borderRadius: r, overflow: 'hidden',
        alignItems: 'center', justifyContent: 'center',
        backgroundColor: DS.mode === 'sunlight' ? DS.surface : DS.tintAccentStrong,
        borderWidth: ring ? 2 : DS.mode === 'sunlight' ? 1.5 : 0,
        borderColor: ring ? DS.lime : DS.border,
      }, style]}
    >
      {showImage
        ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} onError={() => setFailed(true)} />
        : <AppText variant={variant} tone="accent" weight="800" maxFontSizeMultiplier={1}>{initialsOf(name)}</AppText>}
    </View>
  );
}
