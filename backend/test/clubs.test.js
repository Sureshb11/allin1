// Clubs: owners, members, roles and teams (docs/CLUBS.md).
//
// The rules (lib/clubAccess.js) are tested directly; the routes are driven over
// HTTP against an in-memory stand-in for the few Prisma calls they make, so no
// test touches Neon.
//
//   node --test test/          (or: npm test)

import test, { describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { clubPermissions, runsTeam, ClubCreateSchema, ClubUpdateSchema, RoleSchema } from '../src/lib/clubAccess.js';
import { createClubsRouter } from '../src/routes/clubs.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'clubs-test-secret';

// ── Rules ───────────────────────────────────────────────────────────────────
describe('clubPermissions', () => {
  const club = { id: 'c1', createdById: 'owner' };

  test('the owner can do everything except leave', () => {
    const p = clubPermissions(club, 'owner', 'admin');
    assert.equal(p.role, 'owner');
    assert.ok(p.canEdit && p.canManageMembers && p.canAttachTeams && p.canDelete);
    assert.equal(p.canLeave, false);
    assert.equal(p.canJoin, false);
  });

  test('an admin edits and attaches teams, but doesn’t manage members or delete', () => {
    const p = clubPermissions(club, 'a1', 'admin');
    assert.ok(p.canEdit && p.canAttachTeams && p.canLeave);
    assert.equal(p.canManageMembers, false);
    assert.equal(p.canDelete, false);
  });

  test('a member can leave and nothing else', () => {
    const p = clubPermissions(club, 'm1', 'member');
    assert.equal(p.isMember, true);
    assert.equal(p.canEdit, false);
    assert.equal(p.canAttachTeams, false);
    assert.equal(p.canLeave, true);
  });

  test('a stranger can join; a signed-out viewer can do nothing', () => {
    assert.equal(clubPermissions(club, 'x', null).canJoin, true);
    const anon = clubPermissions(club, undefined, null);
    assert.ok(!anon.canJoin && !anon.canEdit && !anon.isMember);
  });

  test('an unowned (pre-ownership) club is editable by any signed-in user, not by nobody', () => {
    const legacy = { id: 'c0', createdById: null };
    assert.equal(clubPermissions(legacy, 'x', null).canEdit, true);
    assert.equal(clubPermissions(legacy, 'x', null).canDelete, false);
    assert.equal(clubPermissions(legacy, undefined, null).canEdit, false);
  });
});

describe('runsTeam', () => {
  test('owner or admin player runs it; a plain player or an unowned team doesn’t count', () => {
    assert.equal(runsTeam({ ownerId: 'u' }, 'u'), true);
    assert.equal(runsTeam({ ownerId: 'o', players: [{ userId: 'u', isAdmin: true }] }, 'u'), true);
    assert.equal(runsTeam({ ownerId: 'o', players: [{ userId: 'u', isAdmin: false }] }, 'u'), false);
    assert.equal(runsTeam({ ownerId: null, players: [] }, 'u'), false);
  });
});

describe('ClubSchema', () => {
  test('cleared fields become null and a bare website gets https', () => {
    const d = ClubUpdateSchema.parse({ phone: '', website: 'mycc.in', city: '  Chennai ' });
    assert.equal(d.phone, null);
    assert.equal(d.website, 'https://mycc.in');
    assert.equal(d.city, 'Chennai');
  });

  test('says what is wrong in plain words', () => {
    const msg = (body) => ClubCreateSchema.safeParse(body).error?.issues[0].message;
    assert.equal(msg({ name: ' ' }), 'Club name is required');
    assert.equal(msg({ name: 'Ok CC', email: 'nope' }), 'Email doesn’t look right');
    assert.equal(msg({ name: 'Ok CC', foundedYear: 3000 }), 'Founded year can’t be in the future');
    assert.equal(msg({ name: 'Ok CC', logoUrl: 'http://x.com/a.png' }), 'Logo must be an https link');
    assert.match(msg({ name: 'Ok CC', createdById: 'me' }), /Unrecognized key/);
  });

  test('roles are admin or member, never owner', () => {
    assert.equal(RoleSchema.safeParse({ role: 'owner' }).success, false);
    assert.equal(RoleSchema.safeParse({ role: 'admin' }).success, true);
  });
});

// ── Routes ──────────────────────────────────────────────────────────────────
// Just enough of Prisma for routes/clubs.js.
function fakeDb() {
  const s = { clubs: [], members: [], teams: [], users: [], players: [] };
  let n = 0;
  const id = (p) => `${p}${++n}`;
  const memberKey = (w) => w.clubId_userId || w;
  const counts = (c) => ({
    members: s.members.filter((m) => m.clubId === c.id).length,
    teams: s.teams.filter((t) => t.clubId === c.id).length,
  });
  const upsertMember = (clubId, { where, create, update }) => {
    const k = memberKey(where);
    const row = s.members.find((m) => m.clubId === (k.clubId || clubId) && m.userId === k.userId);
    if (row) Object.assign(row, update);
    else s.members.push({ id: id('m'), clubId, role: 'member', joinedAt: new Date(), ...create });
  };
  const teamWithPlayers = (t, sel) => t && ({
    ...t,
    players: s.players.filter((p) => p.teamId === t.id && (!sel?.players?.where?.userId || p.userId === sel.players.where.userId)),
  });
  const db = {
    _s: s,
    club: {
      findUnique: async ({ where }) => s.clubs.find((c) => c.id === where.id) || null,
      findMany: async ({ where = {} }) => {
        const uid = where.OR?.[0]?.createdById;   // GET /clubs/mine
        return s.clubs
          .filter((c) => !where.sport || c.sport === where.sport)
          .filter((c) => !uid || c.createdById === uid || s.members.some((m) => m.clubId === c.id && m.userId === uid))
          .map((c) => ({
            ...c,
            _count: counts(c),
            members: uid ? s.members.filter((m) => m.clubId === c.id && m.userId === uid) : undefined,
          }));
      },
      create: async ({ data }) => {
        const { members, ...rest } = data;
        const c = { id: id('c'), sport: 'cricket', createdAt: new Date(), ...rest };
        s.clubs.push(c);
        if (members?.create) upsertMember(c.id, { where: { userId: members.create.userId }, create: members.create });
        return c;
      },
      update: async ({ where, data }) => {
        const c = s.clubs.find((x) => x.id === where.id);
        const { members, ...rest } = data;
        Object.assign(c, rest);
        if (members?.upsert) upsertMember(c.id, members.upsert);
        return c;
      },
      delete: async ({ where }) => {
        s.clubs = s.clubs.filter((c) => c.id !== where.id);
        s.members = s.members.filter((m) => m.clubId !== where.id);
        s.teams.forEach((t) => { if (t.clubId === where.id) t.clubId = null; });
      },
    },
    clubMember: {
      findUnique: async ({ where }) => {
        const k = memberKey(where);
        return s.members.find((m) => m.clubId === k.clubId && m.userId === k.userId) || null;
      },
      findMany: async ({ where }) => s.members
        .filter((m) => m.clubId === where.clubId)
        .map((m) => ({ ...m, user: s.users.find((u) => u.id === m.userId) || null })),
      upsert: async ({ where, create, update }) => upsertMember(memberKey(where).clubId, { where, create, update }),
      update: async ({ where, data }) => {
        const k = memberKey(where);
        const row = s.members.find((m) => m.clubId === k.clubId && m.userId === k.userId);
        Object.assign(row, data);
        return row;
      },
      deleteMany: async ({ where }) => {
        const before = s.members.length;
        s.members = s.members.filter((m) => !(m.clubId === where.clubId && m.userId === where.userId));
        return { count: before - s.members.length };
      },
    },
    team: {
      findMany: async ({ where }) => {
        if (where.clubId) return s.teams.filter((t) => t.clubId === where.clubId);
        // attachable-teams: same sport, not in this club, run by the caller
        const notIn = where.AND[0].OR[1].clubId.not;
        const uid = where.AND[1].OR[0].ownerId;
        return s.teams
          .filter((t) => t.sport === where.sport && t.clubId !== notIn)
          .filter((t) => runsTeam(teamWithPlayers(t), uid));
      },
      findUnique: async ({ where, select }) => teamWithPlayers(s.teams.find((t) => t.id === where.id), select) || null,
      update: async ({ where, data }) => Object.assign(s.teams.find((t) => t.id === where.id), data),
    },
    user: {
      findUnique: async ({ where }) => s.users.find((u) => u.id === where.id) || null,
    },
  };
  return db;
}

describe('clubs routes', () => {
  let server; let base; let db;
  const tok = (sub) => `Bearer ${jwt.sign({ sub }, process.env.JWT_SECRET)}`;
  const call = async (method, path, { as, body } = {}) => {
    const r = await fetch(base + path, {
      method,
      headers: { 'content-type': 'application/json', ...(as ? { authorization: tok(as) } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, body: await r.json() };
  };

  before(async () => {
    db = fakeDb();
    db._s.users.push(
      { id: 'owner', firstName: 'Olly', lastName: 'Owner' },
      { id: 'amy', firstName: 'Amy', lastName: 'Admin' },
      { id: 'max', firstName: 'Max', lastName: 'Member' },
    );
    db._s.teams.push(
      { id: 't-own', name: 'Owner XI', sport: 'cricket', ownerId: 'owner', clubId: null },
      { id: 't-amy', name: 'Amy XI', sport: 'cricket', ownerId: 'someone', clubId: null },
      { id: 't-foot', name: 'Owner FC', sport: 'football', ownerId: 'owner', clubId: null },
      { id: 't-other', name: 'Not Mine', sport: 'cricket', ownerId: 'stranger', clubId: null },
    );
    db._s.players.push({ teamId: 't-amy', userId: 'amy', isAdmin: true });
    const app = express();
    app.use(express.json());
    app.use('/clubs', createClubsRouter({ db }));
    await new Promise((ok) => { server = app.listen(0, ok); });
    base = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => server?.close());

  let clubId;

  test('creating needs a signed-in caller and a name', async () => {
    assert.equal((await call('POST', '/clubs', { body: { name: 'QA Club' } })).status, 401);
    const r = await call('POST', '/clubs', { as: 'owner', body: { name: '' } });
    assert.equal(r.status, 400);
    assert.equal(r.body.error, 'Club name is required');
  });

  test('the creator owns the club and is its first member', async () => {
    const r = await call('POST', '/clubs', { as: 'owner', body: { name: 'QA Club', sport: 'cricket', city: 'Chennai' } });
    assert.equal(r.status, 201);
    clubId = r.body.club.id;
    assert.equal(r.body.club.createdById, 'owner');
    const page = await call('GET', `/clubs/${clubId}`, { as: 'owner' });
    assert.equal(page.body.club.members.length, 1);
    assert.equal(page.body.club.members[0].role, 'owner');
    assert.equal(page.body.viewer.canDelete, true);
  });

  test('“mine” lists the caller’s clubs with their role', async () => {
    assert.equal((await call('GET', '/clubs/mine')).status, 401);
    const r = await call('GET', '/clubs/mine?sport=cricket', { as: 'owner' });
    assert.equal(r.body.clubs[0].myRole, 'owner');
  });

  test('the list is sport-scoped and carries head counts', async () => {
    const cricket = await call('GET', '/clubs?sport=cricket');
    assert.equal(cricket.body.clubs.length, 1);
    assert.equal(cricket.body.clubs[0].memberCount, 1);
    assert.equal((await call('GET', '/clubs?sport=football')).body.clubs.length, 0);
  });

  test('a signed-out viewer sees the page but has no powers', async () => {
    const r = await call('GET', `/clubs/${clubId}`);
    assert.equal(r.status, 200);
    assert.equal(r.body.viewer.canJoin, false);
    assert.equal(r.body.viewer.canEdit, false);
  });

  test('join is idempotent, and a member can’t edit', async () => {
    assert.equal((await call('POST', `/clubs/${clubId}/join`, { as: 'max' })).status, 201);
    assert.equal((await call('POST', `/clubs/${clubId}/join`, { as: 'max' })).status, 200);
    assert.equal(db._s.members.filter((m) => m.userId === 'max').length, 1);
    assert.equal((await call('PUT', `/clubs/${clubId}`, { as: 'max', body: { city: 'Hacked' } })).status, 403);
    assert.equal(db._s.clubs[0].city, 'Chennai');
  });

  test('only the owner changes roles — and never their own', async () => {
    await call('POST', `/clubs/${clubId}/join`, { as: 'amy' });
    assert.equal((await call('PATCH', `/clubs/${clubId}/members/amy`, { as: 'max', body: { role: 'admin' } })).status, 403);
    assert.equal((await call('PATCH', `/clubs/${clubId}/members/amy`, { as: 'owner', body: { role: 'admin' } })).status, 200);
    assert.equal((await call('PATCH', `/clubs/${clubId}/members/owner`, { as: 'owner', body: { role: 'member' } })).status, 400);
    assert.equal((await call('PATCH', `/clubs/${clubId}/members/nobody`, { as: 'owner', body: { role: 'admin' } })).status, 404);
    assert.equal((await call('PATCH', `/clubs/${clubId}/members/amy`, { as: 'owner', body: { role: 'owner' } })).status, 400);
  });

  test('an admin can edit, but can’t take ownership through the body', async () => {
    const r = await call('PUT', `/clubs/${clubId}`, { as: 'amy', body: { bio: 'Est. on a Sunday' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.club.bio, 'Est. on a Sunday');
    assert.equal((await call('PUT', `/clubs/${clubId}`, { as: 'amy', body: { createdById: 'amy' } })).status, 400);
    assert.equal(db._s.clubs[0].createdById, 'owner');
  });

  test('an admin attaches only teams they run, in the club’s sport', async () => {
    const mine = await call('GET', `/clubs/${clubId}/attachable-teams`, { as: 'amy' });
    assert.deepEqual(mine.body.teams.map((t) => t.id), ['t-amy']);
    assert.equal((await call('POST', `/clubs/${clubId}/teams`, { as: 'amy', body: { teamId: 't-other' } })).status, 403);
    assert.equal((await call('POST', `/clubs/${clubId}/teams`, { as: 'owner', body: { teamId: 't-foot' } })).status, 400);
    assert.equal((await call('POST', `/clubs/${clubId}/teams`, { as: 'max', body: { teamId: 't-amy' } })).status, 403);
    assert.equal((await call('POST', `/clubs/${clubId}/teams`, { as: 'amy', body: { teamId: 't-amy' } })).status, 201);
    const page = await call('GET', `/clubs/${clubId}`);
    assert.deepEqual(page.body.club.teams.map((t) => t.id), ['t-amy']);
  });

  test('a plain member can’t detach a team; an admin can', async () => {
    assert.equal((await call('DELETE', `/clubs/${clubId}/teams/t-amy`, { as: 'max' })).status, 403);
    assert.equal((await call('DELETE', `/clubs/${clubId}/teams/t-amy`, { as: 'owner' })).status, 200);
    assert.equal(db._s.teams.find((t) => t.id === 't-amy').clubId, null);
  });

  test('members leave; the owner can’t; the owner removes members', async () => {
    assert.equal((await call('POST', `/clubs/${clubId}/leave`, { as: 'owner' })).status, 400);
    assert.equal((await call('DELETE', `/clubs/${clubId}/members/max`, { as: 'amy' })).status, 403);
    assert.equal((await call('DELETE', `/clubs/${clubId}/members/max`, { as: 'owner' })).status, 200);
    assert.equal((await call('DELETE', `/clubs/${clubId}/members/owner`, { as: 'owner' })).status, 400);
    assert.equal((await call('POST', `/clubs/${clubId}/leave`, { as: 'amy' })).status, 200);
    const page = await call('GET', `/clubs/${clubId}`);
    assert.deepEqual(page.body.club.members.map((m) => m.userId), ['owner']);
  });

  test('an unowned club is claimed by its first editor', async () => {
    db._s.clubs.push({ id: 'legacy', name: 'Old CC', sport: 'cricket', createdById: null });
    assert.equal((await call('PUT', '/clubs/legacy', { as: 'max', body: { city: 'Madurai' } })).status, 200);
    assert.equal(db._s.clubs.find((c) => c.id === 'legacy').createdById, 'max');
    assert.equal((await call('PUT', '/clubs/legacy', { as: 'amy', body: { city: 'Elsewhere' } })).status, 403);
    const page = await call('GET', '/clubs/legacy', { as: 'max' });
    assert.equal(page.body.club.members[0].role, 'owner');
  });

  test('only the owner deletes; teams survive it', async () => {
    await call('POST', `/clubs/${clubId}/teams`, { as: 'owner', body: { teamId: 't-own' } });
    assert.equal((await call('DELETE', `/clubs/${clubId}`, { as: 'amy' })).status, 403);
    assert.equal((await call('DELETE', `/clubs/${clubId}`, { as: 'owner' })).status, 200);
    assert.equal((await call('GET', `/clubs/${clubId}`)).status, 404);
    assert.equal(db._s.teams.find((t) => t.id === 't-own').clubId, null);
  });
});
