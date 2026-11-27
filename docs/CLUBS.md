# Clubs

A club is a sport-scoped organisation with an owner, members and the teams that play for it.
Before this, `Club` was a bare record that any signed-in user could create or rewrite, and the app's only
club screen was a form nothing opened.

## Who can do what

| | owner | admin | member | signed in | signed out |
|---|---|---|---|---|---|
| See the club page | ✓ | ✓ | ✓ | ✓ | ✓ |
| Join | | | | ✓ | |
| Leave | ✗ (can't) | ✓ | ✓ | | |
| Edit details | ✓ | ✓ | | | |
| Add / remove teams they run | ✓ | ✓ | | | |
| Change roles, remove members | ✓ | | | | |
| Delete the club | ✓ | | | | |

- The **owner** is `Club.createdById`: whoever created the club. They also have a `ClubMember` row with role
  `admin`. The API reports their role as `owner`.
- A **team can be attached** only by a club admin who also runs that team: they own it, or they're a player on it
  with `isAdmin`. Unowned legacy teams can't be attached. The team must play the club's sport. A team that is in
  another club moves to this one; that's the team's decision, not the old club's.
- **Detaching** a team: a club admin, or whoever runs the team.
- **Older clubs** (from before ownership, `createdById` null): any signed-in user may edit one, and the first edit
  claims it. That editor becomes owner and admin. Unowned teams follow the same rule (`lib/teamAuth.js`).
- All of these rules are in `backend/src/lib/clubAccess.js` (`clubPermissions`, `runsTeam`). The routes look up
  rows and apply them. `GET /clubs/:id` returns the result as `viewer`, so the app never works out powers itself.

## Data

`backend/prisma/schema.prisma`:
- `Club` gains:
  - `createdById` (→ User, SetNull);
  - `logoUrl`;
  - relations `members` and `teams`.
- `ClubMember` is new: `clubId`, `userId`, `role` (`admin` | `member`), `joinedAt`.
  - Unique per (club, user).
  - Cascades when its club or user is deleted.
- `Team` gains `clubId` (→ Club, SetNull). Deleting a club leaves its teams intact.

Migration: `prisma/migrations/20261127120000_clubs_members_teams`. It's additive only: nullable columns, one new
table, indexes and FKs.

> **Not applied to Neon yet.** It needs the user's go-ahead (`cd backend && npx prisma migrate deploy` hits
> production). Apply it **before** deploying the API. The new routes query `ClubMember` and `Team.clubId`, so the
> deployed club endpoints would 500 until it lands. Once it's applied, update "Last applied" in `CLAUDE.md`.

## API (`backend/src/routes/clubs.js`)

| Method & path | Who | Notes |
|---|---|---|
| `GET /clubs?sport=&q=` | anyone | newest first; `q` matches name or city; adds `memberCount`, `teamCount` |
| `GET /clubs/mine?sport=` | signed in | clubs you belong to, with `myRole` |
| `GET /clubs/:id` | anyone | `club` with `members[]`, `teams[]`, `createdBy`; `viewer` = your permissions + `userId` |
| `POST /clubs` | signed in | you become owner + admin member; body may include `sport` |
| `PUT /clubs/:id` | owner / admin | partial; `''` clears a field; claims an unowned club |
| `DELETE /clubs/:id` | owner | members go with it; teams are unlinked |
| `POST /clubs/:id/join` | signed in | idempotent |
| `POST /clubs/:id/leave` | member / admin | the owner gets a 400 |
| `PATCH /clubs/:id/members/:userId` `{role}` | owner | `admin` / `member`; not the owner's own role |
| `DELETE /clubs/:id/members/:userId` | owner | not the owner |
| `GET /clubs/:id/attachable-teams` | admin | teams you run, in the club's sport, not already in it |
| `POST /clubs/:id/teams` `{teamId}` | admin who runs the team | same sport only |
| `DELETE /clubs/:id/teams/:teamId` | admin, or whoever runs the team | |

Bodies are validated with zod (`ClubSchema`, which is `.strict()`). An unknown key like `createdById` is a 400, so
ownership can't be set through the body. A 400 carries the first issue in plain words ("Club name is required").
The website gets `https://` added if it's missing, and `logoUrl` must be https.

The router is built by `createClubsRouter({ db })`. `backend/test/clubs.test.js` runs every route over HTTP against
an in-memory stand-in for the Prisma calls, plus the rules and schemas. No test touches Neon. `npm test` runs them.

## App

- **Clubs list.** `screens/ClubsScreen.js`, opened from Explore → Community → Clubs.
  - Shows the selected sport's clubs and marks the ones you're in ("Joined" / "Yours").
  - Search is debounced and runs on the server.
  - Loading uses `Skeleton.List`. A failed load shows cloud-off with Try again. There are separate empty states
    for "no clubs" (with Create a club) and "no matches".
  - Pull to refresh, and it reloads on focus.
- **Club page.** `screens/ClubDetailScreen.js` (`ClubDetail`, `{ clubId, name }`).
  - The crest is the logo or initials, with name, place, founding year and head counts.
  - The main action is Join, or Leave. Leave is a quiet danger button: a member gets Undo, and an admin is asked
    first because they'd lose admin.
  - Then About, Details (tap to call, email or open the website), Facilities, Teams and Members.
  - Admins see "Add a team", a sheet of the teams they run, and a remove button on each team (toast with Undo).
  - The owner gets a manage button on each member: make admin or member, or remove.
  - Edit is in the header, for admins.
- **Create / edit.** `screens/ClubProfileScreen.js` (`ClubProfile`: `{ sport }` to create, `{ clubId }` to edit).
  - Built on `FormScreen` + `TextField` in sections, with checks under each field that match the server's.
  - `useUnsavedChangesGuard` protects unsaved input.
  - A new club opens its own page once created.
  - The owner can delete the club here, after a confirm.
- **Create sheet.** The "Club" tile in `components/CreateSheet.js` → `GlassDock` → `ClubProfile` with the current
  sport.
- **LegendsApi.** `getClubs(sport, q)`, `getMyClubs`, `getClub` (`data.viewer`), `createClub`, `updateClub`,
  `deleteClub`, `joinClub`, `leaveClub`, `setClubMemberRole`, `removeClubMember`, `getAttachableClubTeams`,
  `attachClubTeam`, `detachClubTeam`. They all return `{ success, error, data }`, and the list getters give
  `data: []` on failure.

## Not done / next

- **Logo upload.** The API stores `logoUrl`, but the form has no picker yet. Clubs show initials until it does.
- **Join requests or invite-only clubs.** Joining is open.
- **No notifications** when someone joins or is promoted.
- **A team's page doesn't show its club yet.** `Team.clubId` is there to read.
- **Not tested end to end** against a database. Once the migration is approved, run the flows through
  `npm run dev:test` (Neon branch) or with labelled QA data, then delete that data.
