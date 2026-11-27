// ─────────────────────────────────────────────────────────────────────────────
// LiveBall — Phase 4/5 spectator companion (per the poster spec).
//
// Rendered by the live ScorecardScreen as a full-screen overlay: the dock has
// slid away (useDockLock) and only the signature ball remains, bottom-centre.
//
//   · reacts to match events (props.event = { type, id }): run pulse, FOUR
//     spin, SIX big spin, WICKET shake, over-complete bounce — plus a coloured
//     energy ripple (blue four / gold six / red wicket / green runs)
//   · tap → radial quick menu that jumps between the scorecard's tabs
//   · score capsule (props.score / props.thisOver): the live score and this
//     over's balls sit in a glass pill around the ball, so the score is on
//     screen whichever tab is open; tapping it calls props.onScorePress
//   · a short callout above the ball names the big moments (FOUR, SIX…) and
//     who made them; event.title/detail override it (FIFTY · Rahul 52 (31))
//   · an over ring around the ball: six segments, one per legal delivery,
//     coloured by what happened — the over at a glance
//   · the capsule score pops and floats a "+4" / "W" chip when it changes;
//     each new ball pops into the strip
//   · an idle "breathing" ring while nothing is happening — the dock is live
//   · Reduce Motion turns off the breathing and pop-ins; big moments are
//     announced to screen readers
//
// Reactions are deliberately quieter than the app's celebration overlays —
// the ball acknowledges the moment, the overlay celebrates it.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useRef, useState } from 'react';
import {
  View, Text, TouchableOpacity, TouchableWithoutFeedback,
  Animated, Easing, StyleSheet, AccessibilityInfo,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import Svg, { Path } from 'react-native-svg';
import AnimatedCricketBall from './AnimatedBall';
import WicketBall, { WICKET_CLIP } from './WicketBall';
import { FOUR_FRAMES, FOUR_FPS, FOUR_CANVAS_PER_BALL, FOUR_BALL_CENTER_FRAC_Y } from './fourFrames';
import { SIX_FRAMES, SIX_FPS, SIX_CANVAS_PER_BALL, SIX_BALL_CENTER_FRAC_Y } from './sixFrames';
import haptic from '../../utils/haptics';

// Big moments where the ball itself becomes the celebration: the matching
// keyed clip plays in place of the static ball (see WicketBall).
const EVENT_CLIPS = {
  wicket: WICKET_CLIP,
  four: { frames: FOUR_FRAMES, fps: FOUR_FPS, canvasPerBall: FOUR_CANVAS_PER_BALL, centerFracY: FOUR_BALL_CENTER_FRAC_Y },
  six:  { frames: SIX_FRAMES,  fps: SIX_FPS,  canvasPerBall: SIX_CANVAS_PER_BALL,  centerFracY: SIX_BALL_CENTER_FRAC_Y },
};

const EVENT_COLORS = {
  run:      '#3ecf6e',
  four:     '#00AEEF',
  six:      '#f5c968',
  wicket:   '#ff4d4d',
  over:     '#9be7ff',
  innings:  '#7de2ff',   // big cool ring as the sides swap
  finished: '#ffd873',   // golden trophy ring
  milestone: '#ffd873',  // fifty / hundred
};
const DOT_BALL = 'rgba(255,255,255,0.55)';
const RING_EMPTY = 'rgba(255,255,255,0.13)';

const EVENT_CALLOUTS = {
  four: 'FOUR', six: 'SIX', wicket: 'WICKET', over: 'END OF OVER',
  innings: 'INNINGS BREAK', finished: 'MATCH OVER',
};

// One delivery in the capsule's "this over" strip. A ball that arrives while
// the dock is on screen springs in; the ones already there on open don't.
function BallDot({ b, pop }) {
  const a = useRef(new Animated.Value(pop ? 0 : 1)).current;
  useEffect(() => {
    if (pop) Animated.spring(a, { toValue: 1, speed: 14, bounciness: 14, useNativeDriver: true }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const bg = b.kind === 'wicket' ? EVENT_COLORS.wicket : b.kind === 'six' ? EVENT_COLORS.six
    : b.kind === 'four' ? EVENT_COLORS.four : b.extra ? 'rgba(245,201,104,0.18)' : 'rgba(255,255,255,0.08)';
  const dark = b.kind === 'wicket' || b.kind === 'six' || b.kind === 'four';
  return (
    <Animated.View style={[styles.dot, { backgroundColor: bg, transform: [{ scale: a }] }]}>
      <Text style={[styles.dotText, dark && { color: '#0b0f1a' }]} numberOfLines={1}>{b.label}</Text>
    </Animated.View>
  );
}

const ringColor = (b) => (b.kind ? EVENT_COLORS[b.kind] : b.dot ? DOT_BALL : EVENT_COLORS.run);

// An arc of the circle, clockwise from 12 o'clock, in degrees.
function arc(c, r, a0, a1) {
  const pt = (d) => {
    const rad = ((d - 90) * Math.PI) / 180;
    return `${(c + r * Math.cos(rad)).toFixed(2)} ${(c + r * Math.sin(rad)).toFixed(2)}`;
  };
  return `M ${pt(a0)} A ${r} ${r} 0 0 1 ${pt(a1)}`;
}

// Six segments round the ball, one per legal delivery of the current over.
// Wides and no-balls don't use up a segment — they don't use up a ball.
function OverRing({ size, balls }) {
  const legal = balls.filter((b) => !b.extra).slice(0, 6);
  const box = size + 26;
  const c = box / 2;
  const r = size / 2 + 8;
  const GAP = 8;
  return (
    <View pointerEvents="none" style={[styles.ring, { width: box, height: box, top: 2 + size / 2 - box / 2 }]}>
      <Svg width={box} height={box}>
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const b = legal[i];
          return (
            <Path key={i} d={arc(c, r, i * 60 + GAP / 2, (i + 1) * 60 - GAP / 2)}
              stroke={b ? ringColor(b) : RING_EMPTY} strokeWidth={b ? 4 : 3}
              strokeLinecap="round" fill="none" />
          );
        })}
      </Svg>
    </View>
  );
}

export default function LiveBall({ event, menuItems = [], size = 56, score = null, thisOver = [], overLabel = null, onScorePress }) {
  const ballRef = useRef(null);
  const [open, setOpen] = useState(false);
  const menuA  = useRef(new Animated.Value(0)).current;
  const ripple = useRef(new Animated.Value(0)).current;
  const [rippleColor, setRippleColor] = useState(EVENT_COLORS.run);
  // WICKET/FOUR/SIX → the ball itself becomes the clip (in place, no backdrop).
  // playing = { key, clip }; key restarts the sequence (null = idle ball).
  const [playing, setPlaying] = useState(null);
  const callout = useRef(new Animated.Value(0)).current;
  const [calloutText, setCalloutText] = useState(null);
  const [calloutDetail, setCalloutDetail] = useState(null);
  const [calloutColor, setCalloutColor] = useState(EVENT_COLORS.run);
  const breath = useRef(new Animated.Value(0)).current;
  const scorePop = useRef(new Animated.Value(0)).current;
  const deltaA = useRef(new Animated.Value(0)).current;
  const [delta, setDelta] = useState(null);
  const prevScore = useRef(null);
  const ready = useRef(false);   // false for the first render: nothing pops on open
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => { ready.current = true; }, []);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled?.().then((v) => alive && setReduceMotion(!!v)).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => setReduceMotion(!!v));
    return () => { alive = false; sub?.remove?.(); };
  }, []);

  // Score changed → the number pops and a "+4" / "W" chip floats off it.
  // Runs going down (an undo, a new innings) just update quietly.
  useEffect(() => {
    if (!score) return;
    const prev = prevScore.current;
    prevScore.current = { runs: score.runs, wkts: score.wkts };
    if (!prev) return;
    const dr = score.runs - prev.runs;
    const dw = score.wkts - prev.wkts;
    if (dr < 0 || dw < 0 || (dr === 0 && dw === 0)) return;
    setDelta({
      text: dw > 0 ? (dr > 0 ? `+${dr} W` : 'W') : `+${dr}`,
      color: dw > 0 ? EVENT_COLORS.wicket : dr >= 6 ? EVENT_COLORS.six : dr === 4 ? EVENT_COLORS.four : EVENT_COLORS.run,
    });
    scorePop.setValue(0);
    deltaA.setValue(0);
    Animated.parallel([
      Animated.sequence([
        Animated.timing(scorePop, { toValue: 1, duration: 130, useNativeDriver: true }),
        Animated.spring(scorePop, { toValue: 0, speed: 14, bounciness: 10, useNativeDriver: true }),
      ]),
      Animated.timing(deltaA, { toValue: 1, duration: 1500, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [score?.runs, score?.wkts]);

  // Idle breathing ring — a slow, faint pulse so the dock reads as live
  // between deliveries. Paused while the menu is open or a clip is playing,
  // and off entirely under Reduce Motion.
  useEffect(() => {
    if (open || playing || reduceMotion) { breath.stopAnimation(); breath.setValue(0); return undefined; }
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(breath, { toValue: 1, duration: 2200, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.delay(1600),
      Animated.timing(breath, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [open, playing, reduceMotion, breath]);

  // ── match reactions ──
  useEffect(() => {
    if (!event?.id) return;
    // Name the moment above the ball (runs stay quiet — every ball would shout —
    // unless the single brought up a milestone, which arrives as event.title).
    const text = event.title || EVENT_CALLOUTS[event.type];
    if (text) {
      const detail = event.detail || null;
      setCalloutText(text);
      setCalloutDetail(detail);
      setCalloutColor(EVENT_COLORS[event.tone] || EVENT_COLORS[event.type] || EVENT_COLORS.run);
      AccessibilityInfo.announceForAccessibility?.(detail ? `${text}. ${detail}` : text);
      callout.setValue(0);
      Animated.sequence([
        Animated.spring(callout, { toValue: 1, speed: 18, bounciness: 9, useNativeDriver: true }),
        Animated.delay(event.type === 'over' ? 1100 : detail ? 2100 : 1500),
        Animated.timing(callout, { toValue: 0, duration: 260, useNativeDriver: true }),
      ]).start();
    }
    const clip = EVENT_CLIPS[event.type];
    if (clip) {
      // hand the moment to the inline clip; skip the ball's little shake + the
      // ripple — the animation carries its own drama.
      setPlaying({ key: event.id, clip });
      return;
    }
    ballRef.current?.react(event.type);
    setRippleColor(EVENT_COLORS[event.type] || EVENT_COLORS.run);
    ripple.setValue(0);
    const big = event.type === 'six' || event.type === 'innings' || event.type === 'finished';
    Animated.timing(ripple, {
      toValue: 1, duration: big ? 1000 : 620,
      easing: Easing.out(Easing.quad), useNativeDriver: true,
    }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event?.id]);

  const toggle = (to) => {
    setOpen(to);
    haptic.tick?.();
    Animated.spring(menuA, { toValue: to ? 1 : 0, speed: 16, bounciness: 7, useNativeDriver: true }).start();
  };

  const breathScale   = breath.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.55] });
  const breathOpacity = breath.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 0.32, 0] });
  const calloutY      = callout.interpolate({ inputRange: [0, 1], outputRange: [10, 0] });
  const calloutScale  = callout.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] });
  const rippleScale   = ripple.interpolate({ inputRange: [0, 1], outputRange: [0.55, 2.3] });
  const rippleOpacity = ripple.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 0.85, 0] });
  const scoreScale    = scorePop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.16] });
  const deltaOpacity  = deltaA.interpolate({ inputRange: [0, 0.12, 0.7, 1], outputRange: [0, 1, 1, 0] });
  const deltaY        = deltaA.interpolate({ inputRange: [0, 1], outputRange: [4, -16] });
  const popDots = ready.current && !reduceMotion;

  // Radial arc: items fan out over the ball, 160°→20° (left to right), so
  // every button sits clearly above the ball with even spacing.
  const N = Math.max(menuItems.length, 1);
  const RADIUS = 128;
  const pos = (i) => {
    const deg = 160 - (N === 1 ? 70 : (i * (140 / (N - 1))));
    const rad = (deg * Math.PI) / 180;
    return { x: RADIUS * Math.cos(rad), y: -RADIUS * Math.sin(rad) - 18 };
  };

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* dim backdrop while the menu is open */}
      {open && (
        <TouchableWithoutFeedback accessibilityRole="button" onPress={() => toggle(false)}>
          <Animated.View style={[styles.backdrop, { opacity: menuA }]} />
        </TouchableWithoutFeedback>
      )}

      {/* score capsule — the ball sits in its middle */}
      {score && (
        <View style={[styles.capsule, open && { opacity: 0.25 }]} pointerEvents={open ? 'none' : 'box-none'}>
          <TouchableOpacity style={styles.capLeft} activeOpacity={0.8} onPress={onScorePress}
            accessibilityRole="button" accessibilityLabel={`${score.team} ${score.runs} for ${score.wkts}, ${score.overs} overs`}>
            {/* The "+4" rides on the team line and floats up off the capsule,
                clear of the score while that is popping. */}
            <View style={styles.capTeamRow}>
              <Text style={styles.capTeam} numberOfLines={1}>{score.team}</Text>
              {delta && (
                <Animated.Text style={[styles.capDelta, { color: delta.color, opacity: deltaOpacity, transform: [{ translateY: deltaY }] }]}>
                  {delta.text}
                </Animated.Text>
              )}
            </View>
            <Animated.Text style={[styles.capScore, { transform: [{ scale: scoreScale }] }]} numberOfLines={1}>
              {score.runs}/{score.wkts}<Text style={styles.capOvers}>  {score.overs}</Text>
            </Animated.Text>
            {!!score.sub && <Text style={styles.capSub} numberOfLines={1}>{score.sub}</Text>}
          </TouchableOpacity>
          <View style={{ width: size + 18 }} />
          <TouchableOpacity style={styles.capRight} activeOpacity={0.8} onPress={onScorePress}
            accessibilityRole="button" accessibilityLabel="This over">
            <Text style={styles.capLabel} numberOfLines={1}>{overLabel || 'THIS OVER'}</Text>
            <View style={styles.dotRow}>
              {thisOver.length
                ? thisOver.slice(-6).map((b, i) => <BallDot key={i} b={b} pop={popDots} />)
                : <Text style={styles.capSub}>—</Text>}
            </View>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.anchor} pointerEvents="box-none">
        {/* the over so far, round the ball (the clip is bigger than the ring) */}
        {score && !playing && !open && <OverRing size={size} balls={thisOver} />}

        {/* idle breathing ring */}
        <Animated.View pointerEvents="none"
          style={[styles.ripple, {
            width: size, height: size, borderRadius: size / 2,
            borderColor: EVENT_COLORS.run, opacity: breathOpacity,
            transform: [{ scale: breathScale }],
          }]} />

        {/* radial quick menu */}
        {menuItems.map((it, i) => {
          const { x, y } = pos(i);
          const tx = menuA.interpolate({ inputRange: [0, 1], outputRange: [0, x] });
          const ty = menuA.interpolate({ inputRange: [0, 1], outputRange: [0, y] });
          const sc = menuA.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0.3, 0.9, 1] });
          return (
            <Animated.View key={it.key || i} pointerEvents={open ? 'auto' : 'none'}
              style={[styles.menuItem, {
                opacity: menuA,
                transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }],
              }]}>
              <TouchableOpacity hitSlop={8} style={styles.menuBtn} activeOpacity={0.85}
                accessibilityRole="button" accessibilityLabel={it.label}
                onPress={() => { toggle(false); it.onPress?.(); }}>
                <Icon name={it.icon} size={21} color="#eaf6ff" />
              </TouchableOpacity>
              <Text style={styles.menuLbl} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{it.label}</Text>
            </Animated.View>
          );
        })}

        {/* event energy ripple, centred on the ball */}
        <Animated.View pointerEvents="none"
          style={[styles.ripple, {
            width: size, height: size, borderRadius: size / 2,
            borderColor: rippleColor, opacity: rippleOpacity,
            transform: [{ scale: rippleScale }],
          }]} />

        {/* the companion itself — the event clip takes its place on a
            wicket/four/six, then hands back when the sequence ends */}
        {playing != null ? (
          <WicketBall size={size} playKey={playing.key} clip={playing.clip}
            onDone={() => setPlaying(null)} />
        ) : (
          <AnimatedCricketBall ref={ballRef} size={size} spinOnTap={false}
            onPress={() => toggle(!open)} />
        )}

        {/* the moment, named above the ball — drawn last and clear of the
            event clip's jump, so the ball never covers it */}
        {/* The wrapper is wide on purpose: an absolute child is measured
            against its parent, and this parent is only as wide as the ball,
            so without it the detail line truncates to the title's width. */}
        {calloutText && (
          <View pointerEvents="none" style={[styles.calloutWrap, { bottom: size + 34 }]}>
            <Animated.View style={[styles.callout, {
              borderColor: calloutColor, opacity: callout,
              transform: [{ translateY: calloutY }, { scale: calloutScale }],
            }]}>
              <Text style={[styles.calloutText, { color: calloutColor }]}>{calloutText}</Text>
              {!!calloutDetail && <Text style={styles.calloutDetail} numberOfLines={1}>{calloutDetail}</Text>}
            </Animated.View>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(4,7,14,0.72)' },
  anchor: { position: 'absolute', bottom: 26, alignSelf: 'center', alignItems: 'center' },
  capsule: {
    position: 'absolute', bottom: 34, left: 12, right: 12, height: 64, borderRadius: 32,
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18,
    backgroundColor: 'rgba(13,18,30,0.94)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)',
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 8 }, elevation: 12,
  },
  capLeft: { flex: 1, justifyContent: 'center' },
  capRight: { flex: 1, alignItems: 'flex-end', justifyContent: 'center' },
  capTeam: { fontSize: 10, fontWeight: '900', letterSpacing: 0.8, color: '#8d96ad' },
  capTeamRow: { flexDirection: 'row', alignItems: 'center' },
  capScore: { fontSize: 19, fontWeight: '900', color: '#f2f6ff', fontVariant: ['tabular-nums'], transformOrigin: 'left center' },
  capDelta: { marginLeft: 6, fontSize: 12, fontWeight: '900' },
  capOvers: { fontSize: 12, fontWeight: '700', color: '#8d96ad' },
  capSub: { fontSize: 10, fontWeight: '700', color: '#8d96ad' },
  capLabel: { fontSize: 9, fontWeight: '900', letterSpacing: 1, color: '#8d96ad', marginBottom: 4 },
  dotRow: { flexDirection: 'row', gap: 3 },
  dot: { minWidth: 18, height: 18, paddingHorizontal: 3, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  dotText: { fontSize: 9, fontWeight: '900', color: '#e7edf9' },
  calloutWrap: { position: 'absolute', alignSelf: 'center', width: 300, alignItems: 'center', zIndex: 5 },
  callout: {
    alignItems: 'center', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12,
    borderWidth: 1.5, backgroundColor: 'rgba(10,14,24,0.95)', maxWidth: 280,
  },
  calloutText: { fontSize: 12, fontWeight: '900', letterSpacing: 1.4 },
  calloutDetail: { marginTop: 1, fontSize: 10, fontWeight: '700', color: '#d7e3f5' },
  ring: { position: 'absolute', alignSelf: 'center' },
  ripple: {
    position: 'absolute', top: 2, alignSelf: 'center', borderWidth: 2.5,
  },
  // 84 wide so SCORECARD / HIGHLIGHTS fit; neighbouring labels sit at different
  // heights on the arc, so the wider boxes don't collide.
  menuItem: { position: 'absolute', top: 6, alignSelf: 'center', alignItems: 'center', width: 84 },
  menuBtn: {
    width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(20,28,48,0.97)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 10, shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  menuLbl: { marginTop: 4, fontSize: 9, fontWeight: '800', letterSpacing: 0.6, color: '#d7e3f5' },
});
