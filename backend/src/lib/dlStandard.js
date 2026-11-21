// D/L Standard Edition — revised targets for rain-shortened limited-overs
// matches, from the resource table and rules the ICC publishes in its playing
// conditions ("Duckworth-Lewis methodology for re-calculating the target
// score", Appendix 6). The ICC says lower levels of the game may keep using
// the Standard Edition; the newer DLS (Stern) edition is licensed software
// only ICC Members may bundle, so this is the one an independent app can run.
//
// LICENSING: the table below is reproduced from that ICC document, which
// carries no licence terms of its own. Get ICC's written OK before launch.
//
// How it works, in the ICC's own terms:
//   - A side's run-scoring resource is a % of a full 50-over innings, looked
//     up by overs left and wickets lost. A 20-over innings starts at 56.6%.
//   - Each stoppage that loses overs costs (resource at the stoppage) −
//     (resource for the reduced overs left, same wickets). An innings ended by
//     rain loses everything it had left.
//   - R1 = Team 1's resources used, R2 = Team 2's. If R2 < R1 the target is
//     S × R2/R1 + 1; if R2 > R1 it's S + (R2 − R1) × G50/100 + 1 (rounded down).
//   - A match called off mid-chase is decided against the par score: the same
//     formula without the +1, using what Team 2 had when it stopped.
//
// G50 — the average 50-over total — is 245 for international / first-class
// cricket and 200 for "lower levels" by the ICC's rule. Local cricket is the
// latter.
export const G50 = 200;

// Resource % remaining — over by over. Row = overs left (index 0..50),
// column = wickets lost (0..9). From the ICC Standard Edition table.
const T = [
  /*  0 */ [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  /*  1 */ [3.6, 3.6, 3.6, 3.6, 3.6, 3.5, 3.5, 3.4, 3.2, 2.5],
  /*  2 */ [7.2, 7.1, 7.1, 7.0, 7.0, 6.8, 6.6, 6.2, 5.5, 3.7],
  /*  3 */ [10.6, 10.5, 10.4, 10.3, 10.2, 9.9, 9.5, 8.7, 7.2, 4.2],
  /*  4 */ [13.9, 13.8, 13.7, 13.5, 13.2, 12.7, 12.0, 10.7, 8.4, 4.5],
  /*  5 */ [17.2, 17.0, 16.8, 16.5, 16.1, 15.4, 14.3, 12.5, 9.4, 4.6],
  /*  6 */ [20.3, 20.1, 19.8, 19.4, 18.8, 17.8, 16.4, 13.9, 10.1, 4.6],
  /*  7 */ [23.4, 23.1, 22.7, 22.2, 21.4, 20.1, 18.2, 15.2, 10.5, 4.7],
  /*  8 */ [26.4, 26.0, 25.5, 24.8, 23.8, 22.3, 19.9, 16.2, 10.9, 4.7],
  /*  9 */ [29.3, 28.9, 28.2, 27.4, 26.1, 24.2, 21.4, 17.1, 11.2, 4.7],
  /* 10 */ [32.1, 31.6, 30.8, 29.8, 28.3, 26.1, 22.8, 17.9, 11.4, 4.7],
  /* 11 */ [34.9, 34.2, 33.4, 32.1, 30.4, 27.8, 24.0, 18.5, 11.5, 4.7],
  /* 12 */ [37.6, 36.8, 35.8, 34.3, 32.3, 29.4, 25.1, 19.0, 11.6, 4.7],
  /* 13 */ [40.2, 39.3, 38.1, 36.5, 34.2, 30.8, 26.1, 19.5, 11.7, 4.7],
  /* 14 */ [42.7, 41.7, 40.4, 38.5, 35.9, 32.2, 27.0, 19.9, 11.8, 4.7],
  /* 15 */ [45.2, 44.1, 42.6, 40.5, 37.6, 33.5, 27.8, 20.2, 11.8, 4.7],
  /* 16 */ [47.6, 46.3, 44.7, 42.3, 39.1, 34.7, 28.5, 20.5, 11.8, 4.7],
  /* 17 */ [49.9, 48.5, 46.7, 44.1, 40.6, 35.8, 29.2, 20.7, 11.9, 4.7],
  /* 18 */ [52.2, 50.7, 48.6, 45.9, 42.0, 36.8, 29.8, 20.9, 11.9, 4.7],
  /* 19 */ [54.4, 52.8, 50.5, 47.5, 43.4, 37.7, 30.3, 21.1, 11.9, 4.7],
  /* 20 */ [56.6, 54.8, 52.4, 49.1, 44.6, 38.6, 30.8, 21.2, 11.9, 4.7],
  /* 21 */ [58.7, 56.7, 54.1, 50.6, 45.8, 39.4, 31.2, 21.3, 11.9, 4.7],
  /* 22 */ [60.7, 58.6, 55.8, 52.0, 47.0, 40.2, 31.6, 21.4, 11.9, 4.7],
  /* 23 */ [62.7, 60.4, 57.4, 53.4, 48.0, 40.9, 32.0, 21.5, 11.9, 4.7],
  /* 24 */ [64.6, 62.2, 59.0, 54.7, 49.0, 41.6, 32.3, 21.6, 11.9, 4.7],
  /* 25 */ [66.5, 63.9, 60.5, 56.0, 50.0, 42.2, 32.6, 21.6, 11.9, 4.7],
  /* 26 */ [68.3, 65.6, 62.0, 57.2, 50.9, 42.8, 32.8, 21.7, 11.9, 4.7],
  /* 27 */ [70.1, 67.2, 63.4, 58.4, 51.8, 43.3, 33.0, 21.7, 11.9, 4.7],
  /* 28 */ [71.8, 68.8, 64.8, 59.5, 52.6, 43.8, 33.2, 21.8, 11.9, 4.7],
  /* 29 */ [73.5, 70.3, 66.1, 60.5, 53.4, 44.2, 33.4, 21.8, 11.9, 4.7],
  /* 30 */ [75.1, 71.8, 67.3, 61.6, 54.1, 44.7, 33.6, 21.8, 11.9, 4.7],
  /* 31 */ [76.7, 73.2, 68.6, 62.5, 54.8, 45.1, 33.7, 21.9, 11.9, 4.7],
  /* 32 */ [78.3, 74.6, 69.7, 63.5, 55.4, 45.4, 33.9, 21.9, 11.9, 4.7],
  /* 33 */ [79.8, 75.9, 70.9, 64.4, 56.0, 45.8, 34.0, 21.9, 11.9, 4.7],
  /* 34 */ [81.3, 77.2, 72.0, 65.2, 56.6, 46.1, 34.1, 21.9, 11.9, 4.7],
  /* 35 */ [82.7, 78.5, 73.0, 66.0, 57.2, 46.4, 34.2, 21.9, 11.9, 4.7],
  /* 36 */ [84.1, 79.7, 74.1, 66.8, 57.7, 46.6, 34.3, 21.9, 11.9, 4.7],
  /* 37 */ [85.4, 80.9, 75.0, 67.6, 58.2, 46.9, 34.4, 21.9, 11.9, 4.7],
  /* 38 */ [86.7, 82.0, 76.0, 68.3, 58.7, 47.1, 34.5, 21.9, 11.9, 4.7],
  /* 39 */ [88.0, 83.1, 76.9, 69.0, 59.1, 47.4, 34.5, 22.0, 11.9, 4.7],
  /* 40 */ [89.3, 84.2, 77.8, 69.6, 59.5, 47.6, 34.6, 22.0, 11.9, 4.7],
  /* 41 */ [90.5, 85.3, 78.7, 70.3, 59.9, 47.8, 34.6, 22.0, 11.9, 4.7],
  /* 42 */ [91.7, 86.3, 79.5, 70.9, 60.3, 47.9, 34.7, 22.0, 11.9, 4.7],
  /* 43 */ [92.8, 87.3, 80.3, 71.4, 60.7, 48.1, 34.7, 22.0, 11.9, 4.7],
  /* 44 */ [93.9, 88.2, 81.0, 72.0, 61.0, 48.3, 34.8, 22.0, 11.9, 4.7],
  /* 45 */ [95.0, 89.1, 81.8, 72.5, 61.3, 48.4, 34.8, 22.0, 11.9, 4.7],
  /* 46 */ [96.1, 90.0, 82.5, 73.0, 61.6, 48.5, 34.8, 22.0, 11.9, 4.7],
  /* 47 */ [97.1, 90.9, 83.2, 73.5, 61.9, 48.6, 34.9, 22.0, 11.9, 4.7],
  /* 48 */ [98.1, 91.7, 83.8, 74.0, 62.2, 48.8, 34.9, 22.0, 11.9, 4.7],
  /* 49 */ [99.1, 92.6, 84.5, 74.4, 62.5, 48.9, 34.9, 22.0, 11.9, 4.7],
  /* 50 */ [100.0, 93.4, 85.1, 74.9, 62.7, 49.0, 34.9, 22.0, 11.9, 4.7],
];

/**
 * Resource % for `ballsLeft` legal balls to come with `wickets` down.
 * Between whole overs it interpolates the over-by-over table, which matches the
 * ICC's ball-by-ball sheets to within 0.1. Past 50 overs it holds at 100%;
 * ten wickets down there's nothing left.
 */
export function resource(ballsLeft, wickets) {
  const w = Math.max(0, Math.floor(wickets || 0));
  if (w >= 10 || !(ballsLeft > 0)) return 0;
  const overs = Math.min(50, ballsLeft / 6);
  const lo = Math.floor(overs), hi = Math.ceil(overs);
  const a = T[lo][w], b = T[hi][w];
  return Math.round((a + (b - a) * (overs - lo)) * 100) / 100;
}

/**
 * Resources an innings had, given the balls it was allotted at the start of
 * the match and its stoppages: [{ balls, wickets, fromBalls, toBalls }] —
 * legal balls bowled and wickets down when play stopped, and the balls
 * allotted before and after. An innings ended by rain is a stoppage whose
 * toBalls equals balls (nothing left to come).
 */
export function inningsResources(startBalls, events = []) {
  let r = resource(startBalls, 0);
  for (const e of events) {
    const before = resource(e.fromBalls - e.balls, e.wickets);
    const after = resource(Math.max(0, e.toBalls - e.balls), e.wickets);
    r -= Math.max(0, before - after);
  }
  return Math.round(r * 100) / 100;
}

/** Par score (no +1): what Team 2 needs to have made to tie, given R1 and R2. */
export function parScore(S, R1, R2, g50 = G50) {
  if (!(R1 > 0)) return S;
  if (R2 < R1) return Math.floor((S * R2) / R1);
  if (R2 > R1) return Math.floor(S + ((R2 - R1) * g50) / 100);
  return S;
}

/** Team 2's target: par + 1. */
export const targetScore = (S, R1, R2, g50 = G50) => parScore(S, R1, R2, g50) + 1;

/**
 * The whole calculation for a chase. `matchBalls` is the match's overs × 6 as
 * set at the start; `rain1`/`rain2` are each innings' stoppage lists. `extra`
 * appends a hypothetical stoppage to the chase (the abandonment, for par).
 */
export function chase({ S, matchBalls, rain1 = [], rain2 = [], extra = null, g50 = G50 }) {
  const R1 = inningsResources(matchBalls, rain1);
  const R2 = inningsResources(matchBalls, extra ? [...rain2, extra] : rain2);
  return { R1, R2, target: targetScore(S, R1, R2, g50), par: parScore(S, R1, R2, g50), g50 };
}
