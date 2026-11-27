// backfill-badges.mjs — award the badges that matches finished before badge
// awarding shipped (27 Nov 2026) would have earned. Rules: lib/badgeRules.js,
// listed in docs/BADGES.md. The live path is PUT /matches/:id → awardMatchBadges.
//
// Decisions:
//   • Oldest match first, through the same awardMatchBadges the live path uses,
//     so "once per user per badge" and the unique index hold.
//   • No notifications: dozens of "Badge earned" alerts for old matches would
//     be spam. The badges simply appear on the Badges screen.
//   • QA fixture matches (a team named "QA Test …") are skipped.
//   • Safe to re-run: a badge a user already holds is skipped.
//
//   node scripts/backfill-badges.mjs           # dry run: lists what it WOULD award, writes nothing
//   node scripts/backfill-badges.mjs --write   # award them

import 'dotenv/config';
import { prisma } from '../src/lib/prisma.js';
import { computeAwards } from '../src/lib/mvp.js';
import { awardMatchBadges } from '../src/lib/badges.js';

const loadMatchForAwards = (id) => prisma.match.findUnique({
  where: { id },
  include: {
    team1: true,
    team2: true,
    squads: { include: { player: { select: { name: true } } } },
    innings: {
      orderBy: { inningNumber: 'asc' },
      include: {
        battingTeam: { select: { name: true } },
        bowlingTeam: { select: { name: true } },
        oversData: {
          orderBy: { overNumber: 'asc' },
          include: {
            bowler: { select: { name: true } },
            balls: {
              orderBy: { ballNumber: 'asc' },
              include: { batter: { select: { name: true } }, bowler: { select: { name: true } } },
            },
          },
        },
      },
    },
  },
});

const write = process.argv.includes('--write');
const isQA = (t) => /^QA Test\b/i.test(t?.name || '');

// Dry run: reads hit the database, the one write (userBadge.create) is recorded
// instead, and pairs already "awarded" earlier in this run count as held.
const pending = new Set();
const dryDb = new Proxy(prisma, {
  get(target, prop) {
    if (prop !== 'userBadge') return target[prop];
    return {
      findMany: async (args) => [
        ...(await target.userBadge.findMany(args)),
        ...[...pending].map((k) => { const [userId, badgeId] = k.split('|'); return { userId, badgeId }; }),
      ],
      create: async ({ data }) => { pending.add(`${data.userId}|${data.badgeId}`); return data; },
    };
  },
});

const matches = await prisma.match.findMany({
  where: { status: 'completed', sport: 'cricket' },
  select: { id: true, startTime: true, team1: { select: { name: true } }, team2: { select: { name: true } } },
  orderBy: { startTime: 'asc' },
});

console.log(`${write ? 'WRITING' : 'DRY RUN (nothing written)'} — ${matches.length} completed cricket matches\n`);
const users = new Map((await prisma.user.findMany({ select: { id: true, firstName: true, lastName: true } }))
  .map((u) => [u.id, `${u.firstName} ${u.lastName}`.trim()]));
let qa = 0; const awarded = [];
for (const m of matches) {
  if (isQA(m.team1) || isQA(m.team2)) { qa += 1; continue; }
  const full = await loadMatchForAwards(m.id);
  if (!full) continue;
  const awards = computeAwards(full);
  const got = await awardMatchBadges(full, { db: write ? prisma : dryDb, winnerTeamId: awards?.winnerTeamId || null, notify: null });
  for (const g of got) {
    awarded.push(g);
    console.log(`  ${g.badge.padEnd(16)} ${(users.get(g.userId) || g.userId).padEnd(24)} ${m.team1?.name} v ${m.team2?.name} (${m.startTime?.toISOString().slice(0, 10) || '?'})`);
  }
}
const byBadge = awarded.reduce((o, g) => ({ ...o, [g.badge]: (o[g.badge] || 0) + 1 }), {});
console.log(`\n${awarded.length} badges for ${new Set(awarded.map((g) => g.userId)).size} players; ${qa} QA matches skipped`);
console.log(byBadge);
await prisma.$disconnect();
