// True while VoiceOver (iOS) or TalkBack (Android) is running. For screens whose
// main control is a gesture a screen reader can't perform (the sport picker's
// honeycomb), so they can start in an equivalent list instead.
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

let cached = false;   // last known value, so a fresh mount starts on the right layout

export default function useScreenReader() {
  const [on, setOn] = useState(cached);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isScreenReaderEnabled?.()
      .then((v) => { cached = !!v; if (alive) setOn(!!v); })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('screenReaderChanged', (v) => { cached = !!v; setOn(!!v); });
    return () => { alive = false; sub?.remove?.(); };
  }, []);
  return on;
}
