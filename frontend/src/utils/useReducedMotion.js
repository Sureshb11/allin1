// True while the user has Reduce Motion on (iOS) / "Remove animations" (Android).
// Anything decorative — idle loops, pulses, springy entrances — checks this and
// settles straight to its end state instead. User-initiated feedback that
// carries meaning (a wicket shake) may stay, kept brief.
import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

let cached = false;   // last known value, so a fresh mount doesn't animate once before the answer arrives

export default function useReducedMotion() {
  const [reduced, setReduced] = useState(cached);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((v) => { cached = !!v; if (alive) setReduced(!!v); })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => { cached = !!v; setReduced(!!v); });
    return () => { alive = false; sub?.remove?.(); };
  }, []);
  return reduced;
}
