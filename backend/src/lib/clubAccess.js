// Who may do what to a club, and what a club write may contain.
//
// Pure — no database — so the rules are pinned by test/clubs.test.js and the
// routes (routes/clubs.js) only look up the rows these functions judge.
//
//   owner   Club.createdById. Always an admin. Manages roles, removes members,
//           deletes the club. Can't leave (there would be nobody in charge).
//   admin   ClubMember.role "admin". Edits the club and attaches teams they run.
//   member  ClubMember.role "member". Joined; can leave.
//
// A club made before ownership existed has createdById null. Like an unowned
// team (lib/teamAuth.js), any signed-in user may edit it, and the first edit
// claims it.

import { z } from 'zod';

export const CLUB_ROLES = ['admin', 'member'];

// The viewer's standing in a club. `memberRole` is their ClubMember.role, or
// null when they have no row.
export function clubPermissions(club, uid, memberRole = null) {
  const signedIn = !!uid;
  const unowned = !club?.createdById;
  const isOwner = signedIn && !unowned && club.createdById === uid;
  const isAdmin = isOwner || (signedIn && memberRole === 'admin');
  const isMember = isOwner || (signedIn && !!memberRole);
  return {
    role: isOwner ? 'owner' : memberRole || null,
    isOwner,
    isAdmin,
    isMember,
    canEdit: isAdmin || (signedIn && unowned),
    canManageMembers: isOwner,
    canAttachTeams: isAdmin,
    canDelete: isOwner,
    canJoin: signedIn && !isMember,
    canLeave: isMember && !isOwner,
  };
}

// Whether `uid` runs a team well enough to put it in (or take it out of) a
// club: its owner, or a player on it with the admin flag. Unlike isTeamAdmin,
// an unowned legacy team does NOT count — nobody can sign it over to a club.
export function runsTeam(team, uid) {
  if (!team || !uid) return false;
  if (team.ownerId && team.ownerId === uid) return true;
  return (team.players || []).some((p) => p.userId === uid && p.isAdmin);
}

// ── Validation ───────────────────────────────────────────────────────────────
// The edit form sends '' for a cleared field; store that as null so a club can
// lose its phone number.
const text = (max, label) => z
  .string()
  .trim()
  .max(max, `${label} must be ${max} characters or fewer`)
  .transform((v) => v || null)
  .nullable()
  .optional();

const thisYear = () => new Date().getFullYear();

export const ClubSchema = z.object({
  name: z.string({ required_error: 'Club name is required' })
    .trim()
    .min(2, 'Club name is required')
    .max(80, 'Club name must be 80 characters or fewer'),
  president: text(80, 'President'),
  secretary: text(80, 'Secretary'),
  foundedYear: z.union([
    z.number().int('Founded year must be a whole year')
      .min(1800, 'Founded year looks too early')
      .refine((y) => y <= thisYear(), 'Founded year can’t be in the future'),
    z.null(),
  ]).optional(),
  address: text(200, 'Address'),
  city: text(80, 'City'),
  state: text(80, 'State'),
  country: text(80, 'Country'),
  phone: text(30, 'Phone')
    .refine((v) => !v || /^[+\d][\d\s()-]{5,}$/.test(v), 'Phone number doesn’t look right'),
  email: text(120, 'Email')
    .refine((v) => !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), 'Email doesn’t look right'),
  website: text(200, 'Website')
    .transform((v) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v))
    .refine((v) => !v || /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(v), 'Website doesn’t look like a link'),
  membershipFee: text(60, 'Membership fee'),
  facilities: z.array(z.string().trim().min(1).max(40, 'Each facility must be 40 characters or fewer'))
    .max(20, 'List at most 20 facilities')
    .nullable()
    .optional(),
  bio: text(1000, 'About'),
  logoUrl: text(500, 'Logo')
    .refine((v) => !v || /^https:\/\//i.test(v), 'Logo must be an https link'),
}).strict();

// A create may also name the sport (else the server default, cricket).
export const ClubCreateSchema = ClubSchema.extend({
  sport: z.string().trim().min(1).max(30).optional(),
});

export const ClubUpdateSchema = ClubSchema.partial();

export const RoleSchema = z.object({
  role: z.enum(CLUB_ROLES, { errorMap: () => ({ message: 'Role must be admin or member' }) }),
}).strict();

export const AttachTeamSchema = z.object({
  teamId: z.string({ required_error: 'Pick a team' }).min(1, 'Pick a team'),
}).strict();

// The first problem in plain words, for a 400 body.
export const firstIssue = (e) =>
  (e?.issues?.length ? e.issues[0].message : null) || e?.message || 'Check the details';
