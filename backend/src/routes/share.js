// Public share pages: https://<api>/m/<matchId> and /t/<tournamentId>.
//
// A shared scorecard used to be a picture with no way back to anything. These
// give the link a destination for people who don't have the app — the
// scorecard or the tournament table, readable in WhatsApp's browser — and an
// "Open in Local Legends" button for those who do.
//
// Read-only and unauthenticated, and they show nothing the API's own public
// GET /matches/:id/scorecard and /tournaments/:id don't already return to
// anyone: names and scores, never contact details. Pages carry noindex so a
// search engine doesn't list real players' names; a link someone chose to
// share is the only way in.
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { summariseMatch } from '../lib/publicScorecard.js';
import { computeStandings, computeStageStandings } from '../lib/standings.js';
import { matchPage, tournamentPage, notFoundPage } from '../lib/sharePage.js';

const router = Router();

// helmet's default CSP blocks images from other origins, and team logos live on
// Vercel Blob. These pages run no script at all, so lock everything else down.
const CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src https: data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const ID = /^[A-Za-z0-9_-]{6,40}$/;

function send(res, status, html, maxAge) {
  res.status(status)
    .set('Content-Type', 'text/html; charset=utf-8')
    .set('Content-Security-Policy', CSP)
    // A finished match is fixed; a live one refreshes itself. Short CDN cache
    // either way so a burst of opens from one WhatsApp group hits the DB once.
    .set('Cache-Control', `public, max-age=0, s-maxage=${maxAge}, stale-while-revalidate=${maxAge}`)
    .send(html);
}

const pageUrl = (req) => {
  const host = req.get('host');
  const proto = /^(localhost|127\.|10\.|192\.168\.)/.test(host || '') ? 'http' : 'https';
  return `${proto}://${host}${req.originalUrl.split('?')[0]}`;
};

router.get('/m/:id', async (req, res) => {
  try {
    if (!ID.test(req.params.id)) return send(res, 404, notFoundPage('Match'), 60);
    const match = await prisma.match.findUnique({
      where: { id: req.params.id },
      include: {
        team1: { select: { name: true, logoUrl: true } },
        team2: { select: { name: true, logoUrl: true } },
        innings: {
          include: {
            battingTeam: { select: { name: true } },
            oversData: {
              include: {
                bowler: { select: { name: true } },
                balls: {
                  include: {
                    batter: { select: { id: true, name: true } },
                    nonStriker: { select: { id: true, name: true } },
                    bowler: { select: { name: true } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!match) return send(res, 404, notFoundPage('Match'), 60);
    const fixture = await prisma.tournamentMatch.findFirst({
      where: { matchId: match.id }, select: { tournament: { select: { name: true } } },
    });
    const html = matchPage({ match, innings: summariseMatch(match), url: pageUrl(req), tournamentName: fixture?.tournament?.name });
    send(res, 200, html, match.status === 'completed' ? 300 : 15);
  } catch (e) {
    send(res, 500, notFoundPage('Match'), 0);
  }
});

router.get('/t/:id', async (req, res) => {
  try {
    if (!ID.test(req.params.id)) return send(res, 404, notFoundPage('Tournament'), 60);
    const t = await prisma.tournament.findUnique({
      where: { id: req.params.id },
      include: { teams: { where: { status: 'approved' }, include: { team: { select: { id: true, name: true } } } } },
    });
    if (!t) return send(res, 404, notFoundPage('Tournament'), 60);
    const [fixtures, standings, stages] = await Promise.all([
      prisma.tournamentMatch.findMany({ where: { tournamentId: t.id }, orderBy: [{ scheduledAt: 'asc' }, { createdAt: 'asc' }] }),
      computeStandings(t.id).catch(() => []),
      computeStageStandings(t.id).catch(() => []),
    ]);
    // Fixtures reference teams by id only. Most are entered teams; a champion
    // or a knockout side might not be, so fetch whatever's left in one query.
    const names = Object.fromEntries(t.teams.map((tt) => [tt.team.id, tt.team.name]));
    const missing = [...new Set([t.championId, ...fixtures.flatMap((f) => [f.team1Id, f.team2Id])])].filter((id) => id && !names[id]);
    if (missing.length) {
      for (const row of await prisma.team.findMany({ where: { id: { in: missing } }, select: { id: true, name: true } })) names[row.id] = row.name;
    }
    const html = tournamentPage({ t, stages, standings, fixtures, teamName: (id) => names[id] || null, url: pageUrl(req) });
    send(res, 200, html, 60);
  } catch (e) {
    send(res, 500, notFoundPage('Tournament'), 0);
  }
});

export default router;
