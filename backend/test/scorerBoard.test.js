// Scorer leaderboard: ranking and the two detail percentages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { foldScorers } from '../src/lib/scorerBoard.js';

test('scorers rank by matches, then balls, with honest percentages', () => {
  const matches = [
    { id: 'm1', scorerId: 'u1', ballIntelligenceEnabled: true },
    { id: 'm2', scorerId: 'u1', ballIntelligenceEnabled: false },
    { id: 'm3', scorerId: 'u2', ballIntelligenceEnabled: false },
    { id: 'm4', scorerId: 'u3', ballIntelligenceEnabled: false },
    { id: 'm5', scorerId: null },                       // legacy, nobody to credit
  ];
  const stats = {
    m1: { balls: 120, shots: 90, fieldWkts: 4, fieldNamed: 3 },
    m2: { balls: 100, shots: 0, fieldWkts: 2, fieldNamed: 0 },
    m3: { balls: 240, shots: 0, fieldWkts: 0, fieldNamed: 0 },
    m4: { balls: 60, shots: 0, fieldWkts: 1, fieldNamed: 1 },
  };
  const people = { u1: { name: 'Asha', playerId: 'p1' }, u2: { name: 'Bala' }, u3: { name: 'Chitra' } };
  const rows = foldScorers(matches, stats, people);
  assert.deepEqual(rows.map((r) => [r.rank, r.name, r.matches, r.balls]), [
    [1, 'Asha', 2, 220], [2, 'Bala', 1, 240], [3, 'Chitra', 1, 60],
  ]);
  assert.equal(rows[0].fielderPct, 50);   // 3 of 6 field wickets named
  assert.equal(rows[0].shotPct, 75);      // 90 of the 120 balls where capture was on — not of 220
  assert.equal(rows[1].fielderPct, null); // no field wickets: nothing to judge
  assert.equal(rows[1].shotPct, null);    // never used shot capture: a choice, not 0%
  assert.equal(rows[0].playerId, 'p1');
});
