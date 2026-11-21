// Who a ground belongs to. `ownerId` is the field the schema meant for it, but
// nothing sets it today: a ground is listed by whoever submits it, and every
// owner check in routes/grounds.js already accepts the submitter. This is that
// rule in one place, so bookings, payments and the owner's screen agree.
export const groundOwnerId = (g) => g?.ownerId || g?.submittedById || null;

/** Prisma filter for "grounds this user owns" — the same rule as groundOwnerId. */
export const ownedBy = (uid) => ({ OR: [{ ownerId: uid }, { ownerId: null, submittedById: uid }] });
