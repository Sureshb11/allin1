// Badge awarding — files the badges a finished match earned (rules in
// lib/badgeRules.js, listed in docs/BADGES.md).
//
// Called once per match, from the completion block in PUT /matches/:id that
// claimCompletion gates, so a re-sent "completed" never runs it twice. Each
// user holds each badge at most once: a badge they already have is skipped,
// and if the UserBadge (userId, badgeId) unique index is in place, a race
// between two matches finishing at once is caught by it as well (P2002).
//
// Only players linked to an account (Player.userId) can hold a badge.
//
// The database and the notifier are passed in (the route hands it prisma and
// notifyUsers), so this file loads without a Prisma client and is tested with
// a stand-in.

import { BADGE, RULES, badgesForMatch, fiftiesInMatch } from './badgeRules.js';
import { REGULAR_INNINGS } from './superOver.js';

const batRunsOf = (b) => (!b.extraType || b.extraType === 'noBall' ? (b.runs || 0) : 0);

/**
 * Fifties (50+) each player made in OTHER completed matches' regular innings.
 * Only asked for players who made a fifty in this match, so a match without
 * one costs nothing.
 */
async function priorFiftiesFor(db, matchId, playerIds) {
  const out = new Map();
  if (!playerIds.length) return out;
  const balls = await db.ball.findMany({
    where: {
      batterId: { in: playerIds },
      over: { inning: { ...REGULAR_INNINGS, matchId: { not: matchId }, match: { status: 'completed' } } },
    },
    select: { batterId: true, runs: true, extraType: true, over: { select: { inningId: true } } },
  });
  const perInnings = new Map();   // `${batter}|${inning}` → runs
  for (const b of balls) {
    const k = `${b.batterId}|${b.over.inningId}`;
    perInnings.set(k, (perInnings.get(k) || 0) + batRunsOf(b));
  }
  for (const [k, runs] of perInnings) {
    if (runs < RULES.fiftyRuns) continue;
    const id = k.split('|')[0];
    out.set(id, (out.get(id) || 0) + 1);
  }
  return out;
}

/**
 * Award the badges `match` earned. `match` is the awards load (innings → overs
 * → balls, squads); `winnerTeamId` comes from computeAwards; `notify` is notifyUsers
 * (lib/notify.js), or null for none. Returns the
 * UserBadge rows created, as [{ userId, badge }]. Never throws past a log line
 * for a single row; the caller still wraps it so a failure can't fail the
 * completion.
 */
export async function awardMatchBadges(match, { db, winnerTeamId = null, notify = null } = {}) {
  if (!match || (match.sport && match.sport !== 'cricket') || match.participantType === 'PLAYER') return [];

  const badges = await db.badge.findMany({ where: { title: { in: Object.values(BADGE) } } });
  const badgeByTitle = new Map(badges.map((b) => [b.title, b]));
  if (!badgeByTitle.size) return [];

  // Fifty Club needs the career count, only for players who made a fifty here.
  const fiftyHere = [...fiftiesInMatch(match).keys()];
  const priorFifties = await priorFiftiesFor(db, match.id, fiftyHere);

  const earned = badgesForMatch(match, { winnerTeamId, priorFifties })
    .filter((e) => badgeByTitle.has(e.badge));
  if (!earned.length) return [];

  const players = await db.player.findMany({
    where: { id: { in: [...new Set(earned.map((e) => e.playerId))] }, userId: { not: null } },
    select: { id: true, userId: true },
  });
  const userOf = new Map(players.map((p) => [p.id, p.userId]));

  // One (user, badge) pair however many of their player records earned it.
  const wanted = new Map();
  for (const e of earned) {
    const userId = userOf.get(e.playerId);
    if (!userId) continue;
    const badge = badgeByTitle.get(e.badge);
    wanted.set(`${userId}|${badge.id}`, { userId, badge });
  }
  if (!wanted.size) return [];

  const held = await db.userBadge.findMany({
    where: { userId: { in: [...new Set([...wanted.values()].map((w) => w.userId))] }, badgeId: { in: badges.map((b) => b.id) } },
    select: { userId: true, badgeId: true },
  });
  for (const h of held) wanted.delete(`${h.userId}|${h.badgeId}`);

  const created = [];
  for (const { userId, badge } of wanted.values()) {
    try {
      await db.userBadge.create({ data: { userId, badgeId: badge.id } });
      created.push({ userId, badge });
    } catch (e) {
      if (e?.code !== 'P2002') console.error('[badges]', e.message);   // P2002: already held (race)
    }
  }

  if (notify) {
    for (const { userId, badge } of created) {
      await notify([userId], {
        type: 'achievement',
        title: `Badge earned: ${badge.title}`,
        message: `${badge.icon ? `${badge.icon} ` : ''}${badge.description}`,
        data: { badgeId: badge.id, matchId: match.id },
      }).catch((e) => console.error('[badges] notify failed:', e.message));
    }
  }
  return created.map(({ userId, badge }) => ({ userId, badge: badge.title }));
}
