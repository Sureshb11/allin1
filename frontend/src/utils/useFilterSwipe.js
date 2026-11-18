import { useMemo, useCallback, useRef, useLayoutEffect } from 'react';
import { Dimensions } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import {
  runOnJS, useSharedValue, useAnimatedStyle, withTiming, withSpring,
  cancelAnimation, Easing,
} from 'react-native-reanimated';
import { haptic } from './haptics';

// Horizontal swipe steps a filter row — the ONE swipe behaviour in the app.
//
// The menus themselves change by tapping a pill; a swipe moves you along the
// filters INSIDE the menu you're on — Matches' All/Live/Upcoming/Completed,
// Teams' My Teams/Opponents/Followed, Leagues' All/Open/Ongoing/Completed,
// a team's or tournament's tabs, the leaderboards, the Scout types.
//
// How it feels (same on every screen):
//   1. DRAG  — the content follows the finger (damped), so the swipe is felt
//      as it happens instead of nothing moving until you let go. At an end of
//      the row with nowhere to go it rubber-bands hard.
//   2. LET GO SHORT — it springs back; nothing changes.
//   3. COMMIT — the content glides out the way you pushed it and fades, the
//      filter changes, and the new content eases in from the other side
//      (`swipe.entering`). A TAP on a filter gets the same entrance, from the
//      side it's on, because the direction is worked out from the row itself.
//
// Clamped, not wrapping: swiping past the last filter landing back on the first
// makes it easy to lose track of where you are.
//
// A swipe off either END goes to `onOverflow(dir)` when given — that chains the
// filter row to the SECTION row above it (Matches → Teams → Tournaments).
//
//   const swipe = useFilterSwipe(FILTERS, status, setStatus);
//   <GestureDetector gesture={swipe}>
//     <Reanimated.View style={[{ flex: 1 }, swipe.contentStyle]}>     // follows the drag
//       <Reanimated.View key={status} style={{ flex: 1 }} entering={swipe.entering}>
//         …list for `status`…
//       </Reanimated.View>
//     </Reanimated.View>
//   </GestureDetector>
//
// @param values     the filter list, in the order it's drawn
// @param current    the selected value
// @param onChange   called with the next value
// @param onOverflow optional; called with +1/-1 when a swipe runs off the end
// @param enabled    false hands the gesture to whatever is above this view.
//                   Panes inside the Pavilion pager pass false: there each
//                   filter is a PAGE and the native pager owns the drag.

const ENTER_MS = 260;
const EXIT_MS = 140;
const EASE_OUT = Easing.out(Easing.cubic);
const SPRING_BACK = { damping: 20, stiffness: 260, mass: 0.6 };

/** Entering animation for content that just replaced the previous filter.
 *  dir = +1 when we moved forward (content arrives from the right). */
export function filterEntering(dir = 1, distance = 36) {
  return () => {
    'worklet';
    return {
      initialValues: { opacity: 0, transform: [{ translateX: dir * distance }] },
      animations: {
        opacity: withTiming(1, { duration: ENTER_MS - 40, easing: EASE_OUT }),
        transform: [{ translateX: withTiming(0, { duration: ENTER_MS, easing: EASE_OUT }) }],
      },
    };
  };
}

export function useFilterSwipe(values, current, onChange, onOverflow, enabled = true) {
  const width = Dimensions.get('window').width;
  const dragX = useSharedValue(0);
  const fade = useSharedValue(1);
  // Which ways can this row move right now? Read on the UI thread during the
  // drag so the rubber-band is right without a JS round-trip.
  const canBack = useSharedValue(true);
  const canFwd = useSharedValue(true);

  const index = Array.isArray(values) ? values.indexOf(current) : -1;
  const len = Array.isArray(values) ? values.length : 0;
  // An overflow handler may say which ways it can actually go (onOverflow.can =
  // { back, fwd }) — Matches has nothing before it, Tournaments nothing after.
  // Without that, the outermost edge would glide out, find nowhere to go and
  // fade back: it should rubber-band like any other dead end.
  const ovBack = !!onOverflow && (onOverflow.can ? onOverflow.can.back !== false : true);
  const ovFwd = !!onOverflow && (onOverflow.can ? onOverflow.can.fwd !== false : true);
  useLayoutEffect(() => {
    canBack.value = index > 0 || ovBack;
    canFwd.value = (index >= 0 && index < len - 1) || ovFwd;
  }, [index, len, ovBack, ovFwd, canBack, canFwd]);

  // Direction of the most recent change — tap OR swipe — for the entrance.
  const prev = useRef(current);
  const dirRef = useRef(1);
  if (prev.current !== current) {
    const a = Array.isArray(values) ? values.indexOf(prev.current) : -1;
    if (a >= 0 && index >= 0 && a !== index) dirRef.current = index > a ? 1 : -1;
    prev.current = current;
  }

  // New content is on screen (it mounts with its own entrance at opacity 0), so
  // put the drag layer back in the same commit — no frame of the old offset.
  useLayoutEffect(() => {
    cancelAnimation(dragX);
    cancelAnimation(fade);
    dragX.value = 0;
    fade.value = 1;
  }, [current, dragX, fade]);

  const resetTimer = useRef(null);
  const step = useCallback((dir) => {
    clearTimeout(resetTimer.current);
    // If nothing re-renders `current` (an overflow to another section that
    // doesn't touch this row), still bring the layer back once the swap is done.
    resetTimer.current = setTimeout(() => {
      dragX.value = 0;
      fade.value = withTiming(1, { duration: 120 });
    }, 320);
    if (!Array.isArray(values) || values.length < 2) return;
    const from = index < 0 ? 0 : index;
    const next = Math.max(0, Math.min(values.length - 1, from + dir));
    if (next === from) {
      // Off the end of this row: carry the swipe outward to the next section.
      if (onOverflow) { haptic.tick(); onOverflow(dir); }
      return;
    }
    dirRef.current = dir;
    haptic.tick();
    onChange(values[next]);
  }, [values, index, onChange, onOverflow, dragX, fade]);

  const gesture = useMemo(() => Gesture.Pan()
    .enabled(enabled !== false)
    // Claim a horizontal drag, but only a deliberate one: these screens are
    // vertical lists whose scrolling must stay untouched.
    .activeOffsetX([-20, 20])
    .failOffsetY([-12, 12])
    .onUpdate((e) => {
      'worklet';
      const t = e.translationX;
      const open = t < 0 ? canFwd.value : canBack.value;
      // Soft rubber-band: moves with the finger at first, then eases toward a
      // limit (no hard stop, and never so far that a blank strip opens up —
      // there's no neighbouring page to reveal). At a dead end the limit is
      // small: the row is saying "that's all".
      const limit = open ? 72 : 22;
      const s = t < 0 ? -1 : 1;
      dragX.value = s * limit * (1 - Math.exp(-Math.abs(t) * 0.6 / limit));
    })
    .onEnd((e) => {
      'worklet';
      const t = e.translationX;
      const dir = t < 0 ? 1 : -1;           // swipe left = forward
      const open = dir > 0 ? canFwd.value : canBack.value;
      const far = Math.abs(t) > 60;
      const fast = Math.abs(e.velocityX) > 500 && Math.abs(t) > 24;
      if (!open || (!far && !fast)) {
        dragX.value = withSpring(0, SPRING_BACK);
        return;
      }
      // Glide out the way it was pushed, then switch.
      dragX.value = withTiming(-dir * Math.min(96, width * 0.25), { duration: EXIT_MS, easing: EASE_OUT });
      fade.value = withTiming(0, { duration: EXIT_MS, easing: EASE_OUT }, (done) => {
        if (done) runOnJS(step)(dir);
      });
    })
    .onFinalize((e, success) => {
      'worklet';
      if (!success) dragX.value = withSpring(0, SPRING_BACK);
    }), [step, enabled, width, dragX, fade, canBack, canFwd]);

  const contentStyle = useAnimatedStyle(() => ({
    opacity: fade.value,
    transform: [{ translateX: dragX.value }],
  }));

  // Ride along on the gesture object so existing call sites keep passing
  // `swipe` straight to <GestureDetector>.
  gesture.contentStyle = contentStyle;
  gesture.entering = filterEntering(dirRef.current);
  gesture.direction = dirRef.current;
  return gesture;
}

export default useFilterSwipe;
