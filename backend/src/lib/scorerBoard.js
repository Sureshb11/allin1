// Scorer leaderboard — the people who do the scoring work.
//
// Ranked by matches scored to a finish, then balls recorded. Beside that, two
// plain facts about how much detail went in, rather than a made-up "quality
// score" with weights nobody could explain:
//
//   fielderPct — of the catches, stumpings and run-outs, how many name the
//                fielder. A scorecard that says "c fielder b Kumar" for every
//                catch is the commonest gap in local scoring.
//   shotPct    — of the balls in matches where shot capture was switched on,
//                how many have a shot recorded. Null when they never used it,
//                which is a choice, not a failing.
//
// Credit goes to Match.scorerId — whoever holds scoring rights. A transfer
// mid-match moves that, and no history of transfers is kept, so a handed-over
// match counts for the person who finished it.
import { prisma } from './prisma.js';

/** Dismissals where a fielder other than the bowler is part of the record. */
const FIELD_WICKETS = ['caught', 'stumped', 'runout'];

const pct = (n, d) => (d > 0 ? Math.round((n / d) * 100) : null);

/**
 * Pure. matches: [{ id, scorerId, ballIntelligenceEnabled }];
 * stats: { [matchId]: { balls, shots, fieldWkts, fieldNamed } };
 * people: { [userId]: { name, avatarUrl, playerId } }.
 */
export function foldScorers(matches, stats, people) {
  const by = {};
  for (const m of matches) {
    if (!m.scorerId) continue;
    const r = (by[m.scorerId] ||= { userId: m.scorerId, matches: 0, balls: 0, fieldWkts: 0, fieldNamed: 0, shotBalls: 0, shots: 0 });
    const s = stats[m.id] || {};
    r.matches += 1;
    r.balls += s.balls || 0;
    r.fieldWkts += s.fieldWkts || 0;
    r.fieldNamed += s.fieldNamed || 0;
    if (m.ballIntelligenceEnabled) { r.shotBalls += s.balls || 0; r.shots += s.shots || 0; }
  }
  return Object.values(by)
    .map((r) => ({
      userId: r.userId,
      name: people[r.userId]?.name || 'Scorer',
      avatarUrl: people[r.userId]?.avatarUrl || null,
      playerId: people[r.userId]?.playerId || null,
      matches: r.matches,
      balls: r.balls,
      fielderPct: pct(r.fieldNamed, r.fieldWkts),
      shotPct: pct(r.shots, r.shotBalls),
    }))
    .sort((a, b) => b.matches - a.matches || b.balls - a.balls || a.name.localeCompare(b.name))
    .map((r, i) => ({ rank: i + 1, ...r }));
}

export async function scorerBoard(sport = 'cricket') {
  const matches = await prisma.match.findMany({
    where: { sport, status: 'completed', scorerId: { not: null } },
    select: { id: true, scorerId: true, ballIntelligenceEnabled: true },
  });
  if (!matches.length) return [];
  const ids = matches.map((m) => m.id);

  // One aggregate over every ball of these matches, in the database: a
  // nested findMany would ship every ball row to the server just to count it.
  const rows = await prisma.$queryRaw`
    SELECT i."matchId" AS "matchId",
      COUNT(b.id)::int AS balls,
      COUNT(bi.id)::int AS shots,
      COUNT(*) FILTER (WHERE b."isWicket" AND lower(replace(coalesce(b."wicketType", ''), ' ', '')) = ANY(${FIELD_WICKETS}))::int AS "fieldWkts",
      COUNT(*) FILTER (WHERE b."isWicket" AND lower(replace(coalesce(b."wicketType", ''), ' ', '')) = ANY(${FIELD_WICKETS})
                         AND coalesce(trim(b."wicketAssists"), '') <> '')::int AS "fieldNamed"
    FROM "Ball" b
    JOIN "Over" o ON o.id = b."overId"
    JOIN "Inning" i ON i.id = o."inningId"
    LEFT JOIN "BallIntelligence" bi ON bi."ballId" = b.id
    WHERE i."matchId" = ANY(${ids})
    GROUP BY i."matchId"`;
  const stats = Object.fromEntries(rows.map((r) => [r.matchId, r]));

  const userIds = [...new Set(matches.map((m) => m.scorerId))];
  const [users, players] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true, avatarUrl: true } }),
    // Their player in this sport, so a row can open the profile.
    prisma.player.findMany({ where: { userId: { in: userIds }, sport }, select: { id: true, userId: true } }),
  ]);
  const people = {};
  for (const u of users) people[u.id] = { name: `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Scorer', avatarUrl: u.avatarUrl || null };
  for (const p of players) if (people[p.userId] && !people[p.userId].playerId) people[p.userId].playerId = p.id;
  return foldScorers(matches, stats, people);
}
