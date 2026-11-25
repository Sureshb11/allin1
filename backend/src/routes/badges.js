import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { authMiddleware } from '../lib/auth.js';

const router = Router();

// Every badge there is, and how to earn it (the app's "Available" tab).
router.get('/', async (req, res) => {
  const badges = await prisma.badge.findMany({ orderBy: { points: 'desc' } });
  res.json({ badges });
});

// The signed-in user's earned badges, newest first. The app's "My badges" used
// to call GET / above, so every user saw every badge as earned.
router.get('/mine', authMiddleware, async (req, res) => {
  const rows = await prisma.userBadge.findMany({
    where: { userId: req.user.sub },
    include: { badge: true },
    orderBy: { earnedAt: 'desc' },
  });
  res.json({
    badges: rows.map((r) => ({
      id: r.badge.id, title: r.badge.title, description: r.badge.description,
      icon: r.badge.icon, points: r.badge.points, earnedAt: r.earnedAt,
    })),
  });
});

// Top 20 by badges earned, with who they are and their points. It returned
// bare { userId, _count } rows, so the app drew "undefined" for every name.
router.get('/leaderboard', async (req, res) => {
  const top = await prisma.userBadge.groupBy({
    by: ['userId'],
    _count: { id: true },
    orderBy: { _count: { id: 'desc' } },
    take: 20,
  });
  if (!top.length) return res.json({ leaderboard: [] });
  const ids = top.map((t) => t.userId);
  const [users, earned] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, firstName: true, lastName: true, avatarUrl: true } }),
    prisma.userBadge.findMany({ where: { userId: { in: ids } }, select: { userId: true, badge: { select: { points: true } } } }),
  ]);
  const byId = new Map(users.map((u) => [u.id, u]));
  const points = new Map();
  earned.forEach((e) => points.set(e.userId, (points.get(e.userId) || 0) + (e.badge?.points || 0)));
  res.json({
    leaderboard: top.map((t) => {
      const u = byId.get(t.userId);
      return {
        id: t.userId,
        name: u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Player' : 'Player',
        avatarUrl: u?.avatarUrl || null,
        badges: t._count.id,
        points: points.get(t.userId) || 0,
      };
    }).sort((a, b) => b.badges - a.badges || b.points - a.points),
  });
});

export default router;
