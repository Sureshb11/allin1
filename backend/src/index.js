import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import { prisma } from './lib/prisma.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import matchRoutes from './routes/matches.js';
import newsRoutes from './routes/news.js';
import marketplaceRoutes from './routes/marketplace.js';
import notificationsRoutes from './routes/notifications.js';
import devicesRoutes from './routes/devices.js';
import badgesRoutes from './routes/badges.js';
import tournamentsRoutes from './routes/tournaments.js';
import searchRoutes from './routes/search.js';
import teamsRoutes from './routes/teams.js';
import playersRoutes from './routes/players.js';
import groundsRoutes from './routes/grounds.js';
import quizzesRoutes from './routes/quizzes.js';
import clubsRoutes from './routes/clubs.js';
import chatRoutes from './routes/chat.js';
import videosRoutes from './routes/videos.js';
import lookingForRoutes from './routes/looking-for.js';
import coachingRoutes from './routes/coaching.js';
import umpiresRoutes from './routes/umpires.js';
import scorersRoutes from './routes/scorers.js';
import postsRoutes from './routes/posts.js';
import rummyRoutes from './routes/sports/rummy.js';
import sportConfigRoutes from './routes/sportConfig.js';
import feedRoutes from './routes/feed.js';
import uploadRoutes from './routes/upload.js';
import galleryRoutes from './routes/gallery.js';
import pincodeRoutes from './routes/pincodes.js';
import historicalStatsRoutes from './routes/historicalStats.js';
import shareRoutes from './routes/share.js';
import paymentsRoutes from './routes/payments.js';
import overlayRoutes from './routes/overlay.js';
import liveStreamRoutes from './routes/liveStream.js';

const app = express();
// Live-scoring API: never serve 304s — RN's fetch surfaces the empty 304 body
// as "no data", blanking lists that actually have content.
app.set('etag', false);

app.use(cors());
app.use(helmet());
// allow base64 image uploads; keep the raw bytes for webhook signature checks
app.use(express.json({ limit: '12mb', verify: (req, _res, buf) => { if (req.url.startsWith('/payments/razorpay/')) req.rawBody = buf.toString('utf8'); } }));
app.use(morgan('dev'));

app.get('/', (req, res) => res.json({
  service: 'local-legends-api',
  status: 'ok',
  version: '1.0.1',
  health: '/health',
}));

// Which build is actually serving. Vercel injects VERCEL_GIT_COMMIT_SHA into the
// deployment's environment, and until this was reported nothing did — so "is my
// change live?" could only be answered by finding some public route whose output
// had changed, and a route that returns the same shape either way (a new field
// on an authenticated response, say) couldn't be checked at all. A deploy that
// silently didn't happen looks exactly like a bug in the code you just wrote.
const COMMIT = process.env.VERCEL_GIT_COMMIT_SHA || process.env.GIT_COMMIT_SHA || null;

app.get('/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      ok: true, service: 'local-legends-api', version: '1.0.1',
      commit: COMMIT ? COMMIT.slice(0, 7) : 'unknown',
      deployedAt: process.env.VERCEL_DEPLOYMENT_ID ? undefined : 'local',
      // Whether this deployment can send a device push at all.
      //
      // Without it the failure is invisible: lib/push.js warns to a log nobody
      // reads and returns 0, so notification ROWS are still written and the
      // bell still fills up while no phone ever buzzes. Every local test passes,
      // because a developer machine has the credentials — which is exactly how
      // this went unnoticed.
      //
      // GOOGLE_APPLICATION_CREDENTIALS is a FILE PATH and cannot work on
      // Vercel; a deployment needs FIREBASE_SERVICE_ACCOUNT, the JSON inline.
      // Reports which one is set, never any part of its contents.
      push: process.env.FIREBASE_SERVICE_ACCOUNT ? 'inline'
        : process.env.GOOGLE_APPLICATION_CREDENTIALS ? 'file-path'
        : 'DISABLED — no Firebase credentials',
    });
  } catch (e) {
    res.status(500).json({ ok: false, error: 'db' });
  }
});

app.use('/auth', authRoutes);
app.use('/users', userRoutes);
app.use('/teams', teamsRoutes);
app.use('/players', playersRoutes);
app.use('/matches', matchRoutes);
// Phone streams through our video service (Cloudflare Stream): /matches/:id/live-stream.
app.use('/matches', liveStreamRoutes);
app.use('/news', newsRoutes);
app.use('/marketplace', marketplaceRoutes);
app.use('/notifications', notificationsRoutes);
app.use('/devices', devicesRoutes);
app.use('/badges', badgesRoutes);
app.use('/tournaments', tournamentsRoutes);
app.use('/search', searchRoutes);
app.use('/grounds', groundsRoutes);
app.use('/quizzes', quizzesRoutes);
app.use('/clubs', clubsRoutes);
app.use('/chat', chatRoutes);
app.use('/videos', videosRoutes);
app.use('/looking-for', lookingForRoutes);
app.use('/coaching', coachingRoutes);
app.use('/umpires', umpiresRoutes);
app.use('/scorers', scorersRoutes);
app.use('/posts', postsRoutes);
app.use('/rummy', rummyRoutes);
app.use('/sports', sportConfigRoutes);
app.use('/feed', feedRoutes);
app.use('/payments', paymentsRoutes);
// OBS / encoder browser source: transparent score bar for a live stream.
app.use('/overlay', overlayRoutes);
app.use('/upload', uploadRoutes);
app.use('/gallery', galleryRoutes);
app.use('/pincodes', pincodeRoutes);
// Public share pages (/m/:id, /t/:id) — HTML, for links shared out of the app.
app.use('/', shareRoutes);
app.use('/', historicalStatsRoutes);

// Not found
app.use((req, res) => res.status(404).json({ error: 'Not Found' }));

// Local dev: listen on port
// Vercel: exports the app as a serverless function
if (!process.env.VERCEL) {
  const port = process.env.PORT || 4000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`AllIn1 API listening on http://localhost:${port}`);
  });
}

export default app;
