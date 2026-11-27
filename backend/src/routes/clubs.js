// Clubs: an owner, members (admin / member) and the teams that play for them.
// Rules live in lib/clubAccess.js; this file looks rows up and applies them.
// docs/CLUBS.md has the whole picture.
//
// The router is built by createClubsRouter({ db }) so test/clubs.test.js can
// drive every route against an in-memory stand-in instead of Neon.

import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { authMiddleware, optionalAuth } from '../lib/auth.js';
import {
  clubPermissions, runsTeam, firstIssue,
  ClubCreateSchema, ClubUpdateSchema, RoleSchema, AttachTeamSchema,
} from '../lib/clubAccess.js';

const PERSON = { id: true, firstName: true, lastName: true, avatarUrl: true };
const TEAM = { id: true, name: true, shortName: true, logoUrl: true, city: true, sport: true };

const bad = (res, e) => res.status(400).json({ error: firstIssue(e) });

export function createClubsRouter({ db = prisma, auth = authMiddleware, optional = optionalAuth } = {}) {
  const router = Router();

  // The caller's ClubMember.role in a club, or null.
  const roleIn = async (clubId, uid) => {
    if (!uid) return null;
    const m = await db.clubMember.findUnique({ where: { clubId_userId: { clubId, userId: uid } } });
    return m?.role || null;
  };

  // Load a club and the caller's permissions, or answer 404.
  const loadClub = async (req, res) => {
    const club = await db.club.findUnique({ where: { id: req.params.id } });
    if (!club) { res.status(404).json({ error: 'Club not found' }); return null; }
    const uid = req.user?.sub;
    return { club, uid, can: clubPermissions(club, uid, await roleIn(club.id, uid)) };
  };

  const wrap = (fn) => async (req, res) => {
    try { await fn(req, res); } catch (e) {
      if (e?.name === 'ZodError') return bad(res, e);
      console.error('[clubs]', e);
      res.status(500).json({ error: 'Something went wrong with that club' });
    }
  };

  // GET /clubs?sport=&q= — the sport's clubs, newest first, with head counts.
  router.get('/', wrap(async (req, res) => {
    const sport = req.query.sport ? String(req.query.sport) : null;
    const q = String(req.query.q || '').trim().slice(0, 60);
    const where = {
      ...(sport ? { sport } : {}),
      ...(q ? { OR: [
        { name: { contains: q, mode: 'insensitive' } },
        { city: { contains: q, mode: 'insensitive' } },
      ] } : {}),
    };
    const rows = await db.club.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 200,
      include: { _count: { select: { members: true, teams: true } } },
    });
    const clubs = rows.map(({ _count, ...c }) => ({
      ...c, memberCount: _count?.members || 0, teamCount: _count?.teams || 0,
    }));
    res.json({ clubs });
  }));

  // GET /clubs/mine?sport= — clubs the caller belongs to (owned ones included).
  router.get('/mine', auth, wrap(async (req, res) => {
    const uid = req.user.sub;
    const sport = req.query.sport ? String(req.query.sport) : null;
    const rows = await db.club.findMany({
      where: {
        ...(sport ? { sport } : {}),
        OR: [{ createdById: uid }, { members: { some: { userId: uid } } }],
      },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { members: true, teams: true } },
        members: { where: { userId: uid }, select: { role: true } },
      },
    });
    res.json({ clubs: rows.map(({ _count, members, ...c }) => ({
      ...c,
      memberCount: _count?.members || 0,
      teamCount: _count?.teams || 0,
      myRole: c.createdById === uid ? 'owner' : members?.[0]?.role || 'member',
    })) });
  }));

  // GET /clubs/:id — the club page: details, members, teams, and what the
  // viewer may do (`viewer`). Signed-out callers get it too, without powers.
  router.get('/:id', optional, wrap(async (req, res) => {
    const ctx = await loadClub(req, res);
    if (!ctx) return;
    const [members, teams, createdBy] = await Promise.all([
      db.clubMember.findMany({
        where: { clubId: ctx.club.id },
        orderBy: { joinedAt: 'asc' },
        include: { user: { select: PERSON } },
      }),
      db.team.findMany({ where: { clubId: ctx.club.id }, orderBy: { name: 'asc' }, select: TEAM }),
      ctx.club.createdById
        ? db.user.findUnique({ where: { id: ctx.club.createdById }, select: PERSON })
        : null,
    ]);
    res.json({
      club: {
        ...ctx.club,
        createdBy,
        members: members.map((m) => ({
          userId: m.userId,
          role: m.userId === ctx.club.createdById ? 'owner' : m.role,
          joinedAt: m.joinedAt,
          user: m.user,
        })),
        teams,
        memberCount: members.length,
        teamCount: teams.length,
      },
      viewer: { ...ctx.can, userId: ctx.uid || null },
    });
  }));

  // POST /clubs — the caller becomes its owner and first admin member.
  router.post('/', auth, wrap(async (req, res) => {
    const data = ClubCreateSchema.parse(req.body);
    const uid = req.user.sub;
    const club = await db.club.create({
      data: { ...data, createdById: uid, members: { create: { userId: uid, role: 'admin' } } },
    });
    res.status(201).json({ club });
  }));

  // PUT /clubs/:id — owner or club admin. An unowned (pre-ownership) club is
  // claimed by whoever edits it first.
  router.put('/:id', auth, wrap(async (req, res) => {
    const data = ClubUpdateSchema.parse(req.body);
    const ctx = await loadClub(req, res);
    if (!ctx) return;
    if (!ctx.can.canEdit) return res.status(403).json({ error: 'Only the club’s admins can edit it' });
    const claim = !ctx.club.createdById;
    const club = await db.club.update({
      where: { id: ctx.club.id },
      data: {
        ...data,
        ...(claim ? {
          createdById: ctx.uid,
          members: { upsert: {
            where: { clubId_userId: { clubId: ctx.club.id, userId: ctx.uid } },
            create: { userId: ctx.uid, role: 'admin' },
            update: { role: 'admin' },
          } },
        } : {}),
      },
    });
    res.json({ club });
  }));

  // DELETE /clubs/:id — owner only. Members go with it; teams stay, unattached.
  router.delete('/:id', auth, wrap(async (req, res) => {
    const ctx = await loadClub(req, res);
    if (!ctx) return;
    if (!ctx.can.canDelete) return res.status(403).json({ error: 'Only the club’s owner can delete it' });
    await db.club.delete({ where: { id: ctx.club.id } });
    res.json({ ok: true });
  }));

  // POST /clubs/:id/join — become a member. Joining twice is harmless.
  router.post('/:id/join', auth, wrap(async (req, res) => {
    const ctx = await loadClub(req, res);
    if (!ctx) return;
    if (ctx.can.isMember) return res.json({ ok: true, role: ctx.can.role });
    await db.clubMember.upsert({
      where: { clubId_userId: { clubId: ctx.club.id, userId: ctx.uid } },
      create: { clubId: ctx.club.id, userId: ctx.uid, role: 'member' },
      update: {},
    });
    res.status(201).json({ ok: true, role: 'member' });
  }));

  // POST /clubs/:id/leave — members and admins; the owner can't.
  router.post('/:id/leave', auth, wrap(async (req, res) => {
    const ctx = await loadClub(req, res);
    if (!ctx) return;
    if (ctx.can.isOwner) return res.status(400).json({ error: 'The owner can’t leave their own club' });
    await db.clubMember.deleteMany({ where: { clubId: ctx.club.id, userId: ctx.uid } });
    res.json({ ok: true });
  }));

  // PATCH /clubs/:id/members/:userId { role } — owner only.
  router.patch('/:id/members/:userId', auth, wrap(async (req, res) => {
    const { role } = RoleSchema.parse(req.body);
    const ctx = await loadClub(req, res);
    if (!ctx) return;
    if (!ctx.can.canManageMembers) return res.status(403).json({ error: 'Only the club’s owner can change roles' });
    const { userId } = req.params;
    if (userId === ctx.club.createdById) return res.status(400).json({ error: 'The owner is always an admin' });
    const found = await roleIn(ctx.club.id, userId);
    if (!found) return res.status(404).json({ error: 'They aren’t a member of this club' });
    await db.clubMember.update({
      where: { clubId_userId: { clubId: ctx.club.id, userId } },
      data: { role },
    });
    res.json({ ok: true, role });
  }));

  // DELETE /clubs/:id/members/:userId — owner only; not the owner themselves.
  router.delete('/:id/members/:userId', auth, wrap(async (req, res) => {
    const ctx = await loadClub(req, res);
    if (!ctx) return;
    if (!ctx.can.canManageMembers) return res.status(403).json({ error: 'Only the club’s owner can remove members' });
    const { userId } = req.params;
    if (userId === ctx.club.createdById) return res.status(400).json({ error: 'The owner can’t be removed' });
    const { count } = await db.clubMember.deleteMany({ where: { clubId: ctx.club.id, userId } });
    if (!count) return res.status(404).json({ error: 'They aren’t a member of this club' });
    res.json({ ok: true });
  }));

  // GET /clubs/:id/attachable-teams — teams the caller runs, in the club's
  // sport, that aren't already in this club. Feeds the "Add a team" sheet.
  router.get('/:id/attachable-teams', auth, wrap(async (req, res) => {
    const ctx = await loadClub(req, res);
    if (!ctx) return;
    if (!ctx.can.canAttachTeams) return res.json({ teams: [] });
    const teams = await db.team.findMany({
      where: {
        sport: ctx.club.sport,
        // Not `NOT: { clubId }` — in SQL that also drops teams with no club.
        AND: [
          { OR: [{ clubId: null }, { clubId: { not: ctx.club.id } }] },
          { OR: [{ ownerId: ctx.uid }, { players: { some: { userId: ctx.uid, isAdmin: true } } }] },
        ],
      },
      orderBy: { name: 'asc' },
      select: { ...TEAM, clubId: true },
    });
    res.json({ teams });
  }));

  // POST /clubs/:id/teams { teamId } — a club admin attaches a team they run.
  // A team in another club moves: that is the team's call, not the old club's.
  router.post('/:id/teams', auth, wrap(async (req, res) => {
    const { teamId } = AttachTeamSchema.parse(req.body);
    const ctx = await loadClub(req, res);
    if (!ctx) return;
    if (!ctx.can.canAttachTeams) return res.status(403).json({ error: 'Only the club’s admins can add teams' });
    const team = await db.team.findUnique({
      where: { id: teamId },
      select: { ...TEAM, ownerId: true, clubId: true, players: { where: { userId: ctx.uid }, select: { userId: true, isAdmin: true } } },
    });
    if (!team) return res.status(404).json({ error: 'Team not found' });
    if (!runsTeam(team, ctx.uid)) return res.status(403).json({ error: 'You can only add teams you run' });
    if (team.sport !== ctx.club.sport) return res.status(400).json({ error: 'That team plays a different sport' });
    await db.team.update({ where: { id: teamId }, data: { clubId: ctx.club.id } });
    res.status(201).json({ ok: true });
  }));

  // DELETE /clubs/:id/teams/:teamId — a club admin, or whoever runs the team.
  router.delete('/:id/teams/:teamId', auth, wrap(async (req, res) => {
    const ctx = await loadClub(req, res);
    if (!ctx) return;
    const team = await db.team.findUnique({
      where: { id: req.params.teamId },
      select: { id: true, ownerId: true, clubId: true, players: { where: { userId: ctx.uid }, select: { userId: true, isAdmin: true } } },
    });
    if (!team || team.clubId !== ctx.club.id) return res.status(404).json({ error: 'That team isn’t in this club' });
    if (!ctx.can.canAttachTeams && !runsTeam(team, ctx.uid)) {
      return res.status(403).json({ error: 'Only the club’s admins or the team’s owner can do that' });
    }
    await db.team.update({ where: { id: team.id }, data: { clubId: null } });
    res.json({ ok: true });
  }));

  return router;
}

export default createClubsRouter();
