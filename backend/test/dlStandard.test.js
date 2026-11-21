// D/L Standard Edition — checked against the worked examples in the ICC's own
// playing conditions (Appendix 6), which use G50 = 245.
import test from 'node:test';
import assert from 'node:assert/strict';
import { resource, inningsResources, targetScore, parScore, chase } from '../src/lib/dlStandard.js';

const B = (overs) => Math.round(overs * 6);

test('resource table lookups', () => {
  assert.equal(resource(B(50), 0), 100);
  assert.equal(resource(B(20), 0), 56.6);
  assert.equal(resource(B(30), 3), 61.6);
  assert.equal(resource(0, 0), 0);
  assert.equal(resource(B(10), 10), 0);
  // 49.5 overs (299 balls) → ICC ball-by-ball sheet says 99.8 / 93.2.
  assert.ok(Math.abs(resource(299, 0) - 99.8) <= 0.1);
  assert.ok(Math.abs(resource(299, 1) - 93.2) <= 0.1);
});

test('ICC example 1: interruption in Team 1’s innings → target 185', () => {
  // 50-over match, Team 1 79/3 after 20, 20 overs lost (10 each), finish 180.
  const R1 = inningsResources(B(50), [{ balls: B(20), wickets: 3, fromBalls: B(50), toBalls: B(40) }]);
  assert.equal(R1, 87.5);
  const R2 = inningsResources(B(50), [{ balls: 0, wickets: 0, fromBalls: B(50), toBalls: B(40) }]);
  assert.equal(R2, 89.3);
  assert.equal(targetScore(180, R1, R2, 245), 185);
});

test('ICC example 2: delay to Team 2 (45-over match cut to 35) → 185', () => {
  const R1 = inningsResources(B(45), []);
  assert.equal(R1, 95);
  const R2 = inningsResources(B(45), [{ balls: 0, wickets: 0, fromBalls: B(45), toBalls: B(35) }]);
  assert.equal(R2, 82.7);
  assert.equal(targetScore(212, R1, R2, 245), 185);
});

test('ICC examples 3 and 4: stoppages in the chase, then abandoned on par', () => {
  const s1 = { balls: B(12), wickets: 1, fromBalls: B(50), toBalls: B(40) };
  const r = chase({ S: 250, matchBalls: B(50), rain2: [s1], g50: 245 });
  assert.equal(r.R2, 86.8);
  assert.equal(r.target, 218);
  const s2 = { balls: B(22), wickets: 3, fromBalls: B(40), toBalls: B(38) };
  assert.equal(chase({ S: 250, matchBalls: B(50), rain2: [s1, s2], g50: 245 }).target, 209);
  // Rain at 154/6 after 30.2 overs (7.4 left of 38): par 159 → Team 1 by 5.
  const end = { balls: B(30) + 2, wickets: 6, fromBalls: B(38), toBalls: B(30) + 2 };
  const p = chase({ S: 250, matchBalls: B(50), rain2: [s1, s2], extra: end, g50: 245 });
  assert.ok(Math.abs(p.R2 - 63.8) <= 0.1);
  assert.equal(p.par, 159);
});

test('ICC example 5: Team 1 innings ended by rain, Team 2 given 33 overs → 194', () => {
  const end1 = { balls: B(47) + 1, wickets: 8, fromBalls: B(50), toBalls: B(47) + 1 };
  const r = chase({
    S: 226, matchBalls: B(50), rain1: [end1],
    rain2: [{ balls: 0, wickets: 0, fromBalls: B(50), toBalls: B(33) }], g50: 245,
  });
  assert.ok(Math.abs(r.R1 - 93.1) <= 0.1);
  assert.equal(r.R2, 79.8);
  assert.equal(r.target, 194);
});

test('equal resources leave the target alone', () => {
  assert.equal(parScore(150, 56.6, 56.6), 150);
  assert.equal(targetScore(150, 56.6, 56.6), 151);
});
