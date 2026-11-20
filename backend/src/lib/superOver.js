// Super Over innings — one place that says which innings are which.
//
// A tied limited-overs match can be decided by a Super Over: one over a side,
// two wickets, the side that batted second batting first. Those innings are
// stored as ordinary Inning rows, numbered from 101 so they can never collide
// with a match's own innings (a Test has four) and need no schema change:
//
//   101 / 102  — first Super Over (leg 1, leg 2)
//   103 / 104  — a second Super Over, if the first is also level … and so on.
//
// Super Over runs and wickets decide the match and nothing else. By the ICC's
// playing conditions they don't count towards career figures, team totals or
// net run rate — so every stats query filters them out with REGULAR_INNINGS.

export const SUPER_OVER_BASE = 100;

export const isSuperOverInning = (n) => Number(n) > SUPER_OVER_BASE;

/** { round, leg } for a Super Over innings number, else null. */
export function superOverOf(n) {
  const k = Number(n) - SUPER_OVER_BASE;
  if (!(k > 0)) return null;
  return { round: Math.ceil(k / 2), leg: k % 2 === 1 ? 1 : 2 };
}

/** The number the next Super Over innings should take, given the match's innings numbers. */
export function nextSuperOverNumber(numbers) {
  const max = Math.max(0, ...numbers.map(Number));
  return max > SUPER_OVER_BASE ? max + 1 : SUPER_OVER_BASE + 1;
}

// Prisma filters. `REGULAR_INNINGS` goes where an Inning is filtered directly;
// the other two reach it through a Ball's or an Over's relations.
export const REGULAR_INNINGS = { inningNumber: { lt: SUPER_OVER_BASE } };
export const REGULAR_OVER = { inning: REGULAR_INNINGS };
export const REGULAR_BALL = { over: REGULAR_OVER };

/** Drop Super Over innings from an already-loaded list. */
export const regularInnings = (innings) => (innings || []).filter((i) => !isSuperOverInning(i.inningNumber));
