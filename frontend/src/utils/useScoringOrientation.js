// Landscape scoring: the one screen allowed to turn sideways.
//
// A scorer at the boundary often has the phone on a tripod, held sideways. The
// rest of the app is portrait (AppDelegate starts the window portrait-only; the
// Android manifest says portrait), so this hook opens the lock only while the
// scoring screen is focused and closes it again the moment it isn't — pushing
// the Scorecard, going back, or the screen unmounting.
//
// While focused it follows the scorer's last choice from the rotate button:
//   'landscape' → locked sideways (either way up), so a tripod-mounted phone
//                 doesn't flip if someone nudges it;
//   'portrait'  → locked upright;
//   none yet    → unlocked: it turns with the phone (if auto-rotate is on).
// The choice is remembered on the phone across matches.
import { useCallback, useState } from 'react';
import { useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from '@react-navigation/native';
import RNOrientationDirector, { Orientation } from 'react-native-orientation-director';

const KEY = 'scoring.orientation';

function apply(choice) {
  try {
    if (choice === 'landscape') RNOrientationDirector.lockTo(Orientation.landscape);
    else if (choice === 'portrait') RNOrientationDirector.lockTo(Orientation.portrait);
    else RNOrientationDirector.unlock();
  } catch { /* no native module (tests): stay as we are */ }
}

function lockPortrait() {
  try { RNOrientationDirector.lockTo(Orientation.portrait); } catch { /* as above */ }
}

export function useScoringOrientation() {
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  const [choice, setChoice] = useState(null);

  useFocusEffect(useCallback(() => {
    let live = true;
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (!live) return;
        const c = v === 'landscape' || v === 'portrait' ? v : null;
        setChoice(c);
        apply(c);
      })
      .catch(() => { if (live) apply(null); });
    return () => { live = false; lockPortrait(); };
  }, []));

  // The rotate button: turn to whichever way the screen isn't showing now.
  const toggle = useCallback(() => {
    const next = landscape ? 'portrait' : 'landscape';
    setChoice(next);
    apply(next);
    AsyncStorage.setItem(KEY, next).catch(() => {});
  }, [landscape]);

  return { landscape, choice, toggle };
}
