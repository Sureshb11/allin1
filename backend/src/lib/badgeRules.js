// Badge rules — which badges one cricket match earned, and for whom.
//
// Pure: takes a match as loaded for the awards (innings → overs → balls, plus
// squads) and returns facts; it never reads or writes the database. The
// awarding side (lib/badges.js) maps players to accounts and files UserBadge
// rows once per user per badge. docs/BADGES.md lists every rule in plain words.
//
// Every rule reads REGULAR innings only. A Super Over decides a tie and nothing
// else (lib/superOver.js), so a six in one can't make a century and a wicket in
// one can't finish a hat-trick.
//
// The rules follow each badge's description as stored in the Badge table,
// because that text is what the app's "Available" tab promises the player.
// Ball accounting (what is a legal ball, a bowler's wicket, runs off the bat,
// runs charged to the bowler) is the same as the scorecard and the MVP use.

import { isLegalDelivery, isBowlerWicket } from './deliveries.js';
import { regularInnings } from './superOver.js';

// Badge titles, exactly as seeded. Badges are looked up by title — their ids
// are generated per database.
export const BADGE = {
  CENTURY: 'First Century',
  HATTRICK: 'Hat-trick Hero',
  WINNER: 'Match Winner',
  BOUNDARY: 'Boundary King',
  ECONOMY: 'Economy Master',
  FIELDER: 'Sharp Fielder',
  FIFTY_CLUB: 'Fifty Club',
  IRON_WALL: 'Iron Wall',
};

// The thresholds, in one place.
export const RULES = {
  centuryRuns: 100,          // First Century: 100+ off the bat in one innings
  fiftyRuns: 50,             // what counts as a fifty (a hundred counts too)
  fiftyClubCount: 5,         // Fifty Club: five of them, career
  hattrickWickets: 3,        // Hat-trick Hero: bowler's wickets, consecutive legal balls
  boundaryFours: 10,         // Boundary King: fours in one innings
  economyMinBalls: 24,       // Economy Master: at least 4 overs in the match …
  economyBelow: 6,           // … conceding under 6 an over
  catches: 3,                // Sharp Fielder: catches in the match
  ironWallMinBalls: 30,      // Iron Wall: their side bowled 5+ overs, so a washout can't earn it
};

const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '');

// Runs off the bat: a no ball's runs are the striker's; byes and leg byes are not.
const batRunsOf = (b) => (!b.extraType || b.extraType === 'noBall' ? (b.runs || 0) : 0);

// Runs charged to the bowler: wides and no balls plus runs off the bat.
const chargedRuns = (b) =>
  b.extraType === 'wide' ? (b.extras || 0)
  : b.extraType === 'noBall' ? (b.runs || 0) + (b.extras || 0)
  : (b.extraType ? 0 : (b.runs || 0));

const CATCH_TYPES = new Set(['caught', 'caughtandbowled', 'c&b']);

/** The innings' balls in order, each carrying its bowler (a shared over has per-ball bowlers). */
function ballsOf(inning) {
  return (inning.oversData || []).slice()
    .sort((a, b) => a.overNumber - b.overNumber)
    .flatMap((o) => (o.balls || []).slice()
      .sort((a, b) => a.ballNumber - b.ballNumber)
      .map((b) => ({ ...b, bowlerId: b.bowlerId || o.bowlerId })));
}

/** Was the match abandoned / no result? Nothing was decided, so nobody "won" it. */
const isAbandoned = (match) => /\b(no result|abandon)/.test(String(match.result || '').toLowerCase());

/** Runs off the bat per batter per regular innings: [{ playerId, inningNumber, runs, fours }]. */
export function battingInnings(match) {
  const out = [];
  for (const inn of regularInnings(match.innings)) {
    const by = new Map();
    for (const b of ballsOf(inn)) {
      if (!b.batterId) continue;
      const r = by.get(b.batterId) || { playerId: b.batterId, inningNumber: inn.inningNumber, runs: 0, fours: 0 };
      const bat = batRunsOf(b);
      r.runs += bat;
      if (bat === 4) r.fours += 1;
      by.set(b.batterId, r);
    }
    out.push(...by.values());
  }
  return out;
}

/** How many fifties (50+, hundreds included) each player made in this match. */
export function fiftiesInMatch(match) {
  const m = new Map();
  for (const r of battingInnings(match)) {
    if (r.runs >= RULES.fiftyRuns) m.set(r.playerId, (m.get(r.playerId) || 0) + 1);
  }
  return m;
}

/**
 * Bowlers who took a hat-trick: three of their own wickets on three consecutive
 * legal balls *they* bowled. The sequence runs across overs and across a
 * match's innings, as the Laws allow. Wides and no balls neither count nor
 * break it; any legal ball without a bowler's wicket (a dot, a run, a run out)
 * does.
 */
export function hattrickBowlers(match) {
  const streak = new Map();
  const found = new Set();
  const inns = regularInnings(match.innings).slice().sort((a, b) => a.inningNumber - b.inningNumber);
  for (const inn of inns) {
    for (const b of ballsOf(inn)) {
      if (!b.bowlerId || !isLegalDelivery(b)) continue;
      const n = isBowlerWicket(b) ? (streak.get(b.bowlerId) || 0) + 1 : 0;
      streak.set(b.bowlerId, n);
      if (n >= RULES.hattrickWickets) found.add(b.bowlerId);
    }
  }
  return found;
}

/** Bowlers with 4+ overs in the match at under 6 an over: Map playerId → { balls, runs }. */
export function economicalBowlers(match) {
  const figs = new Map();
  for (const inn of regularInnings(match.innings)) {
    for (const b of ballsOf(inn)) {
      if (!b.bowlerId) continue;
      const f = figs.get(b.bowlerId) || { balls: 0, runs: 0 };
      if (isLegalDelivery(b)) f.balls += 1;
      f.runs += chargedRuns(b);
      figs.set(b.bowlerId, f);
    }
  }
  const out = new Map();
  for (const [id, f] of figs) {
    if (f.balls >= RULES.economyMinBalls && (f.runs * 6) / f.balls < RULES.economyBelow) out.set(id, f);
  }
  return out;
}

/**
 * Catches per player. The scorer records the catcher by NAME in wicketAssists,
 * so it is matched back to the squad; a catcher who isn't in the squad (a
 * substitute typed by hand) has no account to award and is skipped. A caught
 * and bowled with no catcher written goes to the bowler.
 */
export function catchesByPlayer(match) {
  const nameToId = new Map();
  const ids = new Set();
  for (const mp of match.squads || []) {
    ids.add(mp.playerId);
    if (mp.player?.name) nameToId.set(norm(mp.player.name), mp.playerId);
  }
  const counts = new Map();
  for (const inn of regularInnings(match.innings)) {
    for (const b of ballsOf(inn)) {
      if (!b.isWicket || !CATCH_TYPES.has(norm(b.wicketType))) continue;
      const who = b.wicketAssists
        ? (ids.has(b.wicketAssists) ? b.wicketAssists : nameToId.get(norm(b.wicketAssists)))
        : (norm(b.wicketType) !== 'caught' ? b.bowlerId : null);
      if (who) counts.set(who, (counts.get(who) || 0) + 1);
    }
  }
  return counts;
}

/**
 * Keepers who conceded no byes: the player marked wicket-keeper for their side
 * in this match, whose side bowled at least 5 overs (regular innings) without
 * conceding a single bye. Leg byes are not the keeper's and don't count. An
 * abandoned match doesn't qualify — "through a full match".
 */
export function ironWallKeepers(match) {
  if (isAbandoned(match)) return new Set();
  const bowled = new Map();   // teamId → { balls, byes }
  for (const inn of regularInnings(match.innings)) {
    const t = bowled.get(inn.bowlingTeamId) || { balls: 0, byes: 0 };
    for (const b of ballsOf(inn)) {
      if (isLegalDelivery(b)) t.balls += 1;
      if (b.extraType === 'bye') t.byes += (b.extras || 0) || 1;
    }
    bowled.set(inn.bowlingTeamId, t);
  }
  const out = new Set();
  for (const mp of match.squads || []) {
    if (!mp.isWk) continue;
    const t = bowled.get(mp.teamId);
    if (t && t.balls >= RULES.ironWallMinBalls && t.byes === 0) out.add(mp.playerId);
  }
  return out;
}

/** The winning side's captain for this match (MatchPlayer.isCaptain), or null. */
export function winningCaptain(match, winnerTeamId) {
  if (!winnerTeamId || isAbandoned(match)) return null;
  const cap = (match.squads || []).find((mp) => mp.isCaptain && mp.teamId === winnerTeamId);
  return cap ? cap.playerId : null;
}

/**
 * Every badge this match earned, as [{ playerId, badge }] — one entry per
 * player per badge, however many times they did it in the match.
 *
 * Fifty Club is a career badge, so the match alone can't decide it: pass
 * `priorFifties` (playerId → fifties in their OTHER matches) and it's awarded
 * to a player who made a fifty here and so reached five. `winnerTeamId` comes
 * from computeAwards (lib/mvp.js), which already reads the result.
 */
export function badgesForMatch(match, { winnerTeamId = null, priorFifties = new Map() } = {}) {
  const earned = new Map();   // playerId → Set(badge)
  const add = (playerId, badge) => {
    if (!playerId) return;
    if (!earned.has(playerId)) earned.set(playerId, new Set());
    earned.get(playerId).add(badge);
  };

  for (const r of battingInnings(match)) {
    if (r.runs >= RULES.centuryRuns) add(r.playerId, BADGE.CENTURY);
    if (r.fours >= RULES.boundaryFours) add(r.playerId, BADGE.BOUNDARY);
  }
  for (const [id, n] of fiftiesInMatch(match)) {
    if ((priorFifties.get(id) || 0) + n >= RULES.fiftyClubCount) add(id, BADGE.FIFTY_CLUB);
  }
  for (const id of hattrickBowlers(match)) add(id, BADGE.HATTRICK);
  for (const id of economicalBowlers(match).keys()) add(id, BADGE.ECONOMY);
  for (const [id, n] of catchesByPlayer(match)) if (n >= RULES.catches) add(id, BADGE.FIELDER);
  for (const id of ironWallKeepers(match)) add(id, BADGE.IRON_WALL);
  add(winningCaptain(match, winnerTeamId), BADGE.WINNER);

  return [...earned].flatMap(([playerId, set]) => [...set].map((badge) => ({ playerId, badge })));
}
