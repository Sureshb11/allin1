// Badge rules (lib/badgeRules.js) and the once-per-user awarding (lib/badges.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BADGE, badgesForMatch, hattrickBowlers, economicalBowlers, catchesByPlayer,
  ironWallKeepers, winningCaptain, fiftiesInMatch,
} from '../src/lib/badgeRules.js';
import { awardMatchBadges } from '../src/lib/badges.js';

// ── Builders ────────────────────────────────────────────────────────────────
// A ball; `bowlerId` defaults to the over's bowler as in real rows.
const ball = (o = {}) => ({ runs: 0, extras: 0, extraType: null, isWicket: false, batterId: 'bat1', nonStrikerId: 'bat2', ...o });
// An innings from a flat list of balls, six legal ones to an over (extras don't advance it).
function inning(n, balls, { bat = 't1', bowl = 't2', bowler = 'bowl1' } = {}) {
  const overs = [];
  let cur = null, legal = 6;
  balls.forEach((b) => {
    if (legal === 6) { cur = { overNumber: overs.length + 1, bowlerId: b.bowlerId || bowler, balls: [] }; overs.push(cur); legal = 0; }
    cur.balls.push({ ballNumber: cur.balls.length + 1, ...b });
    if (!['wide', 'noBall', 'penalty', 'retired', 'deadBall'].includes(b.extraType)) legal++;
  });
  return { inningNumber: n, battingTeamId: bat, bowlingTeamId: bowl, oversData: overs };
}
const squads = [
  { playerId: 'bat1', teamId: 't1', isCaptain: true, player: { name: 'Rohit Sharma' } },
  { playerId: 'bat2', teamId: 't1', player: { name: 'Virat' } },
  { playerId: 'wk1', teamId: 't1', isWk: true, player: { name: 'Pant' } },
  { playerId: 'bowl1', teamId: 't2', isCaptain: true, player: { name: 'Starc' } },
  { playerId: 'f2', teamId: 't2', player: { name: 'Smith' } },
  { playerId: 'wk2', teamId: 't2', isWk: true, player: { name: 'Carey' } },
];
const match = (innings, extra = {}) => ({ id: 'm1', sport: 'cricket', participantType: 'TEAM', result: '', squads, innings, ...extra });
const times = (k, b) => Array.from({ length: k }, () => ball(b));
const has = (list, playerId, badge) => list.some((e) => e.playerId === playerId && e.badge === badge);

// ── Batting ─────────────────────────────────────────────────────────────────
test('First Century: 100 off the bat in one innings; byes and leg byes are not the batter\'s', () => {
  const ton = match([inning(1, [...times(16, { runs: 6 }), ball({ runs: 4 })])]);           // 100
  assert.ok(has(badgesForMatch(ton), 'bat1', BADGE.CENTURY));
  const short = match([inning(1, [...times(16, { runs: 6 }), ball({ extraType: 'legBye', extras: 4, runs: 0 })])]); // 96
  assert.ok(!has(badgesForMatch(short), 'bat1', BADGE.CENTURY));
  const nb = match([inning(1, [...times(16, { runs: 6 }), ball({ extraType: 'noBall', runs: 4, extras: 1 })])]);  // 100: no-ball runs are his
  assert.ok(has(badgesForMatch(nb), 'bat1', BADGE.CENTURY));
});

test('a century needs one innings — 60 + 50 across a Test is not one', () => {
  const m = match([inning(1, times(10, { runs: 6 })), inning(2, [], { bat: 't2', bowl: 't1' }), inning(3, times(10, { runs: 5 }))]);
  assert.ok(!has(badgesForMatch(m), 'bat1', BADGE.CENTURY));
});

test('Super Over runs count for nothing', () => {
  const m = match([inning(1, times(16, { runs: 6 })), inning(101, times(2, { runs: 6 }))]);   // 96 + 12 in the Super Over
  assert.ok(!has(badgesForMatch(m), 'bat1', BADGE.CENTURY));
  assert.deepEqual([...fiftiesInMatch(match([inning(101, times(9, { runs: 6 }))])).keys()], []);
});

test('Boundary King: ten fours in one innings', () => {
  assert.ok(has(badgesForMatch(match([inning(1, times(10, { runs: 4 }))])), 'bat1', BADGE.BOUNDARY));
  assert.ok(!has(badgesForMatch(match([inning(1, [...times(9, { runs: 4 }), ball({ extraType: 'bye', extras: 4 })])])), 'bat1', BADGE.BOUNDARY));
});

test('Fifty Club: the fifth fifty, counting earlier matches; a hundred counts as one', () => {
  const m = match([inning(1, times(17, { runs: 6 }))]);   // 102
  assert.ok(!has(badgesForMatch(m, { priorFifties: new Map([['bat1', 3]]) }), 'bat1', BADGE.FIFTY_CLUB));
  assert.ok(has(badgesForMatch(m, { priorFifties: new Map([['bat1', 4]]) }), 'bat1', BADGE.FIFTY_CLUB));
  // No fifty in this match → not awarded here even with five already.
  assert.ok(!has(badgesForMatch(match([inning(1, [ball({ runs: 1 })])]), { priorFifties: new Map([['bat1', 5]]) }), 'bat1', BADGE.FIFTY_CLUB));
});

// ── Bowling ─────────────────────────────────────────────────────────────────
const W = (o = {}) => ball({ isWicket: true, wicketType: 'bowled', ...o });

test('Hat-trick: three bowler\'s wickets on consecutive legal balls, across an over break', () => {
  // Balls 5 and 6 of over 1, ball 1 of over 2 (both overs by bowl1).
  assert.deepEqual([...hattrickBowlers(match([inning(1, [...times(4), W(), W(), W()])]))], ['bowl1']);
});

test('a wide in the middle neither counts nor breaks it; a dot or a run out does break it', () => {
  assert.ok(hattrickBowlers(match([inning(1, [W(), ball({ extraType: 'wide', extras: 1 }), W(), W()])])).has('bowl1'));
  assert.ok(!hattrickBowlers(match([inning(1, [W(), W(), ball(), W()])])).has('bowl1'));
  assert.ok(!hattrickBowlers(match([inning(1, [W(), W(), W({ wicketType: 'runout' })])])).has('bowl1'));
  // A stumping off a wide isn't a legal ball, so it can't complete one.
  assert.ok(!hattrickBowlers(match([inning(1, [W(), W(), W({ wicketType: 'stumped', extraType: 'wide', extras: 1 })])])).has('bowl1'));
});

test('a hat-trick is one bowler\'s balls: another bowler\'s over in between doesn\'t break it', () => {
  const balls = [...times(4), W(), W(), ...times(6, { bowlerId: 'bowl2' }), W()];
  assert.ok(hattrickBowlers(match([inning(1, balls)])).has('bowl1'));
  assert.ok(!hattrickBowlers(match([inning(1, balls)])).has('bowl2'));
});

test('a Super Over wicket can\'t complete a hat-trick', () => {
  const m = match([inning(1, [...times(4), W(), W()]), inning(101, [W()], { bat: 't1', bowl: 't2' })]);
  assert.equal(hattrickBowlers(m).size, 0);
});

test('Economy Master: 4 overs at under 6 an over; byes aren\'t charged, wides are', () => {
  const ok = match([inning(1, [...times(23, { runs: 1 }), ball({ extraType: 'bye', extras: 4 })])]);   // 23 off 4 overs
  assert.ok(economicalBowlers(ok).has('bowl1'));
  const six = match([inning(1, [...times(23, { runs: 1 }), ball({ runs: 1 })])]);                      // 24 off 4 = exactly 6
  assert.ok(!economicalBowlers(six).has('bowl1'));
  const wide = match([inning(1, [...times(23, { runs: 1 }), ball({ extraType: 'wide', extras: 1 }), ball()])]); // 24 off 4
  assert.ok(!economicalBowlers(wide).has('bowl1'));
  const three = match([inning(1, times(18))]);                                                        // 3 overs
  assert.ok(!economicalBowlers(three).has('bowl1'));
});

// ── Fielding / keeping ──────────────────────────────────────────────────────
test('Sharp Fielder: three catches, catcher matched by name; caught and bowled counts', () => {
  const C = (who) => ball({ isWicket: true, wicketType: 'caught', wicketAssists: who });
  assert.equal(catchesByPlayer(match([inning(1, [C('Smith'), C('smith '), C('SMITH')])])).get('f2'), 3);
  assert.ok(has(badgesForMatch(match([inning(1, [C('Smith'), C('Smith'), C('Smith')])])), 'f2', BADGE.FIELDER));
  assert.ok(!has(badgesForMatch(match([inning(1, [C('Smith'), C('Smith'), ball({ isWicket: true, wicketType: 'stumped', wicketAssists: 'Smith' })])])), 'f2', BADGE.FIELDER));
  assert.equal(catchesByPlayer(match([inning(1, [ball({ isWicket: true, wicketType: 'caught and bowled' })])])).get('bowl1'), 1);
  assert.equal(catchesByPlayer(match([inning(1, [C('Some Sub')])])).size, 0);   // not in the squad: no account
});

test('Iron Wall: the keeper of a side that bowled 5+ overs without a bye', () => {
  const clean = match([inning(1, [...times(29), ball({ extraType: 'legBye', extras: 1 })])]);   // 30 balls, a leg bye only
  assert.deepEqual([...ironWallKeepers(clean)], ['wk2']);
  assert.equal(ironWallKeepers(match([inning(1, [...times(29), ball({ extraType: 'bye', extras: 1 })])])).size, 0);
  assert.equal(ironWallKeepers(match([inning(1, times(24))])).size, 0);                          // 4 overs is not enough
  assert.equal(ironWallKeepers(match([inning(1, times(30))], { result: 'No result — rain' })).size, 0);
});

// ── Result ──────────────────────────────────────────────────────────────────
test('Match Winner: the winning side\'s captain, not on an abandoned match', () => {
  const m = match([inning(1, times(6))]);
  assert.equal(winningCaptain(m, 't2'), 'bowl1');
  assert.equal(winningCaptain(m, null), null);
  assert.equal(winningCaptain({ ...m, result: 'Abandoned' }, 't2'), null);
  assert.ok(has(badgesForMatch(m, { winnerTeamId: 't1' }), 'bat1', BADGE.WINNER));
});

test('one entry per player per badge, however often they did it', () => {
  const m = match([inning(1, times(17, { runs: 6 })), inning(3, times(17, { runs: 6 }))]);
  assert.equal(badgesForMatch(m).filter((e) => e.badge === BADGE.CENTURY).length, 1);
});

// ── Awarding: once per user per badge ───────────────────────────────────────
function fakeDb({ held = [], users = { bat1: 'u1', bowl1: 'u2' }, raceOn = null } = {}) {
  const titles = Object.values(BADGE);
  const rows = held.map(([userId, title]) => ({ userId, badgeId: `b:${title}` }));
  return {
    rows,
    badge: { findMany: async () => titles.map((t) => ({ id: `b:${t}`, title: t, description: t, icon: null })) },
    ball: { findMany: async () => [] },
    player: { findMany: async ({ where }) => where.id.in.filter((id) => users[id]).map((id) => ({ id, userId: users[id] })) },
    userBadge: {
      findMany: async ({ where }) => rows.filter((r) => where.userId.in.includes(r.userId) && where.badgeId.in.includes(r.badgeId)),
      create: async ({ data }) => {
        if (data.badgeId === raceOn) { const e = new Error('Unique constraint'); e.code = 'P2002'; throw e; }
        rows.push(data); return data;
      },
    },
  };
}
const tonAndWin = () => match([inning(1, times(17, { runs: 6 }))]);

test('awards each earned badge once, and a second run awards nothing', async () => {
  const db = fakeDb();
  const first = await awardMatchBadges(tonAndWin(), { winnerTeamId: 't1', db });
  assert.deepEqual(first.map((c) => c.badge).sort(), [BADGE.CENTURY, BADGE.WINNER].sort());
  assert.ok(first.every((c) => c.userId === 'u1'));
  assert.deepEqual(await awardMatchBadges(tonAndWin(), { winnerTeamId: 't1', db }), []);
  assert.equal(db.rows.length, 2);
});

test('a badge already held is skipped; a lost race (P2002) is not an error', async () => {
  const db = fakeDb({ held: [['u1', BADGE.CENTURY]], raceOn: `b:${BADGE.WINNER}` });
  assert.deepEqual(await awardMatchBadges(tonAndWin(), { winnerTeamId: 't1', db }), []);
});

test('players without an account, non-cricket and 1v1 matches get nothing', async () => {
  assert.deepEqual(await awardMatchBadges(tonAndWin(), { winnerTeamId: 't1', db: fakeDb({ users: {} }) }), []);
  assert.deepEqual(await awardMatchBadges({ ...tonAndWin(), sport: 'football' }, { db: fakeDb() }), []);
  assert.deepEqual(await awardMatchBadges({ ...tonAndWin(), participantType: 'PLAYER' }, { db: fakeDb() }), []);
});

test('each new badge sends one "achievement" notification to its holder', async () => {
  const sent = [];
  const notify = async (userIds, payload) => { sent.push({ userIds, ...payload }); };
  await awardMatchBadges(tonAndWin(), { winnerTeamId: 't1', db: fakeDb({ held: [['u1', BADGE.WINNER]] }), notify });
  assert.equal(sent.length, 1);
  assert.deepEqual(sent[0].userIds, ['u1']);
  assert.equal(sent[0].type, 'achievement');
  assert.match(sent[0].title, /First Century/);
});
