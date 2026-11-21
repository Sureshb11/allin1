// Poll votes — shared by chat polls and feed polls.
//
// Votes live in the polymorphic Like table, no table of their own: one row per
// (user, option), targetId `<pollId>:<optionIndex>`, so the table's unique
// constraint on (userId, targetType, targetId) is exactly "you may vote for
// this option once". Multi-select needs no extra rule; single-select is the one
// that needs enforcing, by clearing the voter's other options for that poll.
//
// Chat used `poll_vote` before this was shared and keeps it. Feed polls use
// `post_poll_vote`, so a chat message and a post can never share a tally even
// in principle.
import { prisma } from './prisma.js';

export const CHAT_VOTE = 'poll_vote';
export const POST_VOTE = 'post_poll_vote';

export const voteTarget = (pollId, i) => `${pollId}:${i}`;

export const emptyTally = (n) => ({ votes: Array(n).fill(0), myVotes: [], voters: 0 });

/** De-duplicated after trimming, so "A, A" is one option, not a two-way poll. */
export const cleanOptions = (options) => [...new Set((options || []).map((o) => String(o).trim()).filter(Boolean))];

/**
 * Fold vote rows into per-poll tallies, one query for a whole page.
 * `polls` is [{ id, options: string[] }]. Returns
 * { [id]: { votes: number[], myVotes: number[], voters: n } }.
 */
export async function tallyVotes(type, polls, viewerId) {
  if (!polls.length) return {};
  const targets = polls.flatMap((p) => p.options.map((_, i) => voteTarget(p.id, i)));
  const out = Object.fromEntries(polls.map((p) => [p.id, emptyTally(p.options.length)]));
  if (!targets.length) return out;
  const rows = await prisma.like.findMany({
    where: { targetType: type, targetId: { in: targets } },
    select: { targetId: true, userId: true },
  });
  const seen = {};
  for (const r of rows) {
    const cut = r.targetId.lastIndexOf(':');
    const id = r.targetId.slice(0, cut);
    const opt = Number(r.targetId.slice(cut + 1));
    const t = out[id];
    if (!t || !Number.isInteger(opt) || opt < 0 || opt >= t.votes.length) continue;
    t.votes[opt] += 1;
    if (viewerId && r.userId === viewerId) t.myVotes.push(opt);
    // A multi-select voter picking three options is still one voter, which is
    // what "12 votes" under a poll has to mean.
    (seen[id] ||= new Set()).add(r.userId);
  }
  for (const id of Object.keys(out)) out[id].voters = seen[id]?.size || 0;
  return out;
}

/**
 * Toggle one option for one voter and return the fresh tally.
 *
 * A toggle, not a set: tapping your own choice again takes it back. A
 * single-choice poll clears the voter's other options in the same breath, so
 * changing your mind is one tap rather than un-vote then vote.
 */
export async function toggleVote(type, { id, options, multi }, userId, optionIndex) {
  const target = voteTarget(id, optionIndex);
  const key = { userId_targetType_targetId: { userId, targetType: type, targetId: target } };
  const existing = await prisma.like.findUnique({ where: key });
  if (existing) {
    await prisma.like.delete({ where: key });
  } else {
    if (!multi) {
      await prisma.like.deleteMany({
        where: { userId, targetType: type, targetId: { in: options.map((_, i) => voteTarget(id, i)) } },
      });
    }
    // Two fast taps can race to the same create; the unique constraint turns
    // the loser into P2002, which means "already voted" — the state we wanted.
    await prisma.like.create({ data: { userId, targetType: type, targetId: target } }).catch((e) => {
      if (e?.code !== 'P2002') throw e;
    });
  }
  const tallies = await tallyVotes(type, [{ id, options }], userId);
  return tallies[id];
}
