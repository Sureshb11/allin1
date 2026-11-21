// Public share pages: the scorecard maths, and that user text can't inject HTML.
import test from 'node:test';
import assert from 'node:assert/strict';
import { summariseInnings } from '../src/lib/publicScorecard.js';
import { esc, matchPage } from '../src/lib/sharePage.js';

const A = { id: 'a', name: 'Asha' }, B = { id: 'b', name: 'Bala' }, X = { id: 'x', name: 'Xavier' };
const ball = (n, extra = {}) => ({ ballNumber: n, batterId: 'a', batter: A, nonStrikerId: 'b', nonStriker: B, bowlerId: 'x', bowler: X, runs: 0, extras: 0, extraType: null, isWicket: false, ...extra });

test('an innings summary counts the way the app does', () => {
  const inn = {
    inningNumber: 1, totalRuns: 18, totalWickets: 1, battingTeam: { name: 'Mumbai' },
    oversData: [{ overNumber: 1, bowlerId: 'x', balls: [
      ball(1, { runs: 4 }),
      ball(2, { runs: 6 }),
      ball(3, { extraType: 'wide', extras: 1 }),          // not faced, not legal, charged to bowler
      ball(3, { extraType: 'legBye', runs: 2 }),           // faced, legal, not the batter's or bowler's
      ball(4, { extraType: 'noBall', runs: 1, extras: 1 }),// faced, not legal, bat runs count
      ball(5, { runs: 3 }),
      ball(6, { isWicket: true, wicketType: 'caught', wicketAssists: 'Kiran' }),
    ] }],
  };
  const s = summariseInnings(inn);
  assert.equal(s.overs, '0.5');               // 5 legal deliveries: 1, 2, leg bye, 5, 6
  const asha = s.batting.find((r) => r.id === 'a');
  assert.equal(asha.runs, 14);                 // 4 + 6 + 1 (off the no ball) + 3
  assert.equal(asha.balls, 6);                 // everything but the wide
  assert.equal(asha.fours, 1);
  assert.equal(asha.sixes, 1);
  assert.equal(asha.out, 'c Kiran b Xavier');
  assert.equal(s.batting.find((r) => r.id === 'b').out, null);   // non-striker listed, not out
  const x = s.bowling[0];
  assert.equal(x.runs, 16);                    // 4 + 6 + 1 wide + (1 + 1) no ball + 3; not the leg byes
  assert.equal(x.wickets, 1);
  assert.equal(x.overs, '0.5');
  assert.equal(s.extras, 4);                   // 18 total − 14 off the bat
});

test('a run out names the fielder and is not the bowler’s wicket', () => {
  const s = summariseInnings({ inningNumber: 2, totalRuns: 1, totalWickets: 1, oversData: [{ overNumber: 1, balls: [
    ball(1, { runs: 1, isWicket: true, wicketType: 'runout', wicketAssists: 'Kiran', directHit: true, dismissedPlayerId: 'b' }),
  ] }] });
  assert.equal(s.batting.find((r) => r.id === 'b').out, 'run out (Kiran, direct hit)');
  assert.equal(s.bowling[0].wickets, 0);
});

test('Super Over innings are marked', () => {
  const s = summariseInnings({ inningNumber: 102, totalRuns: 0, totalWickets: 0, oversData: [] });
  assert.deepEqual(s.superOver, { round: 1, leg: 2 });
});

test('user text is escaped everywhere it lands', () => {
  assert.equal(esc('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  const evil = '"><script>alert(1)</script>';
  const html = matchPage({
    match: { id: 'm1', status: 'completed', result: evil, team1: { name: evil }, team2: { name: 'B' }, venue: evil },
    innings: [], url: 'https://x/m/m1',
  });
  assert.ok(!html.includes('<script>'), 'no raw script tag');
  assert.ok(html.includes('&lt;script&gt;'));
});

test('a rain-revised chase says so on the share page', async () => {
  const inn = summariseInnings({ inningNumber: 2, totalRuns: 80, totalWickets: 2, targetScore: 121, oversLimit: 15, revisedBy: 'DLS', oversData: [] });
  assert.equal(inn.oversLimit, 15);
  const html = matchPage({ match: { id: 'm2', status: 'completed', result: 'B won by 8 wickets (DLS)', team1: { name: 'A' }, team2: { name: 'B' }, sport: 'cricket' }, innings: [inn], url: 'x' });
  assert.ok(html.includes('Revised target 121 from 15 overs (DLS)'));
});
