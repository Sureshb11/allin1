// Super Over innings numbering — and that their runs earn no MVP points.
import test from 'node:test';
import assert from 'node:assert/strict';
import { superOverOf, nextSuperOverNumber, isSuperOverInning, regularInnings } from '../src/lib/superOver.js';
import { computeAwards } from '../src/lib/mvp.js';

test('Super Over innings are numbered from 101, two legs a round', () => {
  assert.equal(nextSuperOverNumber([1, 2]), 101);
  assert.equal(nextSuperOverNumber([1, 2, 101]), 102);
  assert.equal(nextSuperOverNumber([1, 2, 101, 102]), 103);
  assert.deepEqual(superOverOf(101), { round: 1, leg: 1 });
  assert.deepEqual(superOverOf(102), { round: 1, leg: 2 });
  assert.deepEqual(superOverOf(103), { round: 2, leg: 1 });
  assert.equal(superOverOf(2), null);
  assert.equal(superOverOf(4), null);          // a Test's fourth innings is not a Super Over
  assert.equal(isSuperOverInning(4), false);
  assert.deepEqual(regularInnings([{ inningNumber: 1 }, { inningNumber: 2 }, { inningNumber: 101 }]).map((i) => i.inningNumber), [1, 2]);
});

test('Super Over runs earn no MVP points', () => {
  const T1 = { id: 't1', name: 'Mumbai' }, T2 = { id: 't2', name: 'Sydney' };
  const inn = (n, bat, bowl, batter, bowler, runs) => ({
    inningNumber: n, battingTeamId: bat, bowlingTeamId: bowl, totalRuns: runs, totalOvers: 1,
    battingTeam: { name: bat === 't1' ? 'Mumbai' : 'Sydney' }, bowlingTeam: { name: bowl === 't1' ? 'Mumbai' : 'Sydney' },
    oversData: [{ overNumber: 1, bowlerId: bowler, bowler: { name: bowler }, balls: [
      { ballNumber: 1, runs, extras: 0, extraType: null, isWicket: false, batterId: batter, nonStrikerId: 'x', batter: { name: batter } },
    ] }],
  });
  const match = {
    overs: 20, result: 'Sydney won the Super Over (scores level at 4)', team1: T1, team2: T2,
    squads: [
      { playerId: 'rohit', teamId: 't1', player: { name: 'rohit' } },
      { playerId: 'starc', teamId: 't2', player: { name: 'starc' } },
      { playerId: 'warner', teamId: 't2', player: { name: 'warner' } },
      { playerId: 'bumrah', teamId: 't1', player: { name: 'bumrah' } },
    ],
    innings: [
      inn(1, 't1', 't2', 'rohit', 'starc', 4),
      inn(2, 't2', 't1', 'warner', 'bumrah', 4),
      inn(101, 't2', 't1', 'warner', 'bumrah', 6),   // 6 off the Super Over — must not count
      inn(102, 't1', 't2', 'rohit', 'starc', 1),
    ],
  };
  const a = computeAwards(match);
  const warner = a.mvp.find((p) => p.name === 'warner');
  assert.equal(warner.batLine, '4 (1)', 'only the regular-innings runs count');
  assert.equal(a.winnerTeamId, 't2', 'the Super Over winner, read from the result');
});
