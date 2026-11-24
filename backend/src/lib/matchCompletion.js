// Did THIS request finish the match?
//
// PUT /matches/:id runs the completion work — result card, milestones, awards,
// tournament report, "Match finished" notifications — and the app could send
// status "completed" twice for one finish, so all of it ran twice. This claims
// the transition with one conditional update: only a match that isn't already
// completed can be flipped, so of any number of requests (even racing ones)
// exactly one gets `true`.
//
// A match moved back out of completed (nothing in the app does that today) can
// be claimed again, which is what you'd want if it were re-finished.
export async function claimCompletion(db, matchId) {
  const { count } = await db.match.updateMany({
    where: { id: matchId, NOT: { status: 'completed' } },
    data: { status: 'completed' },
  });
  return count === 1;
}
