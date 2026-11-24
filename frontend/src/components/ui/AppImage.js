// AppImage — a remote image that never jumps, flashes white or breaks blank.
//
//   <AppImage uri={url} ratio={16 / 9} radius={12} />           a fixed shape (covers, cards)
//   <AppImage uri={url} autoRatio={[0.8, 1.91]} />             the photo's own shape, clamped
//   <AppImage uri={url} style={{ width: 64, height: 64 }} />    a box the caller sizes
//
// - The box has its size before the image arrives: a fixed `ratio`, or the
//   photo's own shape from utils/imageRatio (warmed by the feed) clamped to
//   `autoRatio` so a panorama or a tall screenshot can't take over.
// - Until it loads, the box is a soft placeholder (a theme surface with a gentle
//   pulse, still under Reduce Motion); the image then fades in on the native driver.
// - If it fails, the placeholder stays and shows an icon instead of nothing.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, View } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useTheme } from '../../theme/ThemeContext';
import { motion } from '../../theme/tokens';
import { useImageRatio } from '../../utils/imageRatio';
import useReducedMotion from '../../utils/useReducedMotion';

export default function AppImage({
  uri, ratio, autoRatio, radius = 0, resizeMode = 'cover', style, imageStyle,
  fallbackIcon = 'image-outline', accessibilityLabel, children,
}) {
  const DS = useTheme().colors;
  const reduced = useReducedMotion();
  const measured = useImageRatio(autoRatio ? uri : null, autoRatio ? 1 : undefined);
  const shape = ratio || (autoRatio ? Math.min(autoRatio[1], Math.max(autoRatio[0], measured || 1)) : undefined);
  const [state, setState] = useState(uri ? 'loading' : 'error');
  const fade = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0.6)).current;

  useEffect(() => { setState(uri ? 'loading' : 'error'); fade.setValue(0); }, [uri, fade]);

  useEffect(() => {
    if (state !== 'loading' || reduced) { pulse.setValue(0.6); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 700, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0.6, duration: 700, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [state, reduced, pulse]);

  const onLoad = () => {
    setState('loaded');
    if (reduced) fade.setValue(1);
    else Animated.timing(fade, { toValue: 1, duration: motion?.duration?.base || 220, useNativeDriver: true }).start();
  };

  return (
    <View
      accessible={!!accessibilityLabel} accessibilityRole={accessibilityLabel ? 'image' : undefined} accessibilityLabel={accessibilityLabel}
      style={[{ overflow: 'hidden', borderRadius: radius, backgroundColor: DS.surfaceHigh }, shape ? { width: '100%', aspectRatio: shape } : null, style]}>
      {state !== 'loaded' && (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', opacity: state === 'error' ? 1 : pulse }}>
          {state === 'error'
            ? <Icon name={fallbackIcon} size={28} color={DS.textMuted} />
            : <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: DS.surfaceHighest || DS.surfaceHigh }} />}
        </Animated.View>
      )}
      {!!uri && state !== 'error' && (
        <Animated.Image
          source={{ uri }} resizeMode={resizeMode} onLoad={onLoad} onError={() => setState('error')}
          style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: fade }, imageStyle]} />
      )}
      {children}
    </View>
  );
}
