// Phone streams through our own video service (Cloudflare Stream, lib/cfStream.js).
//
//   POST /matches/:id/live-stream       scorer/creator: start or resume → ingest for the phone
//   POST /matches/:id/live-stream/end   scorer/creator: stop, log the minutes, shut the key off
//   GET  /matches/:id/live-stream       anyone: live now? the player URL, and replays
//
// Match.streamUrl is set to the input's HLS manifest, so every surface that
// already shows WATCH (scorecard, LiveBall menu, share page) picks it up; the
// app recognises the host and plays it in-app. Once the recording is ready the
// status call swaps streamUrl to the replay's manifest.
import { Router } from 'express';
import { prisma } from '../lib/prisma.js';
import { authMiddleware } from '../lib/auth.js';
import {
  streamConfig, maxSeconds, monthlyLimit, monthStart, streamsLeft, playbackUrl, streamIdFrom,
  createLiveInput, getLiveInput, disableLiveInput, lifecycle, recordings,
} from '../lib/cfStream.js';

const router = Router();

const elapsed = (s, now = Date.now()) => Math.max(0, Math.round((now - new Date(s.startedAt).getTime()) / 1000));

// Close a stream row: log its length (capped at the limit) and refuse the key from now on.
async function closeStream(s, now = Date.now()) {
  const seconds = Math.min(elapsed(s, now), maxSeconds());
  await prisma.matchStream.update({ where: { id: s.id }, data: { endedAt: new Date(now), seconds } });
  disableLiveInput(s.liveInputId).catch(() => {});   // best effort: the row is the record
  return seconds;
}

// An app that crashed or lost power never says "end" — past the limit, end it here.
async function openStreamFor(matchId) {
  const s = await prisma.matchStream.findFirst({ where: { matchId, endedAt: null }, orderBy: { startedAt: 'desc' } });
  if (s && elapsed(s) >= maxSeconds()) { await closeStream(s); return null; }
  return s;
}

async function loadMatch(id) {
  return prisma.match.findUnique({
    where: { id },
    select: {
      id: true, status: true, scorerId: true, createdBy: true, streamUrl: true,
      team1: { select: { name: true } }, team2: { select: { name: true } },
      player1: { select: { name: true } }, player2: { select: { name: true } },
    },
  });
}

const canStream = (m, uid) => m.scorerId === uid || m.createdBy === uid;

router.post('/:id/live-stream', authMiddleware, async (req, res) => {
  try {
    if (!streamConfig().configured) return res.status(503).json({ error: 'Phone streaming isn’t switched on yet. Try again later.' });
    const match = await loadMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const uid = req.user.sub;
    if (!canStream(match, uid)) return res.status(403).json({ error: 'Only the scorer or whoever created the match can stream it' });
    if (match.status === 'completed' || match.status === 'abandoned') {
      return res.status(409).json({ error: 'This match is over — there’s nothing left to stream.' });
    }

    const open = await openStreamFor(match.id);
    if (open && open.userId !== uid) return res.status(409).json({ error: 'Someone else is already streaming this match.' });

    const used = await prisma.matchStream.findMany({
      where: { userId: uid, startedAt: { gte: monthStart() } },
      distinct: ['matchId'], select: { matchId: true },
    });
    const usedOthers = used.filter((r) => r.matchId !== match.id).length;
    const alreadyCounted = used.some((r) => r.matchId === match.id);
    if (!alreadyCounted && streamsLeft(usedOthers) <= 0) {
      return res.status(429).json({ error: `You’ve streamed ${monthlyLimit()} matches this month — that’s the free limit. It resets on the 1st.` });
    }

    // Resume (app restarted mid-match) or start fresh.
    let row = open;
    let ingest;
    if (row) {
      ingest = await getLiveInput(row.liveInputId);
    } else {
      const sides = [match.team1?.name || match.player1?.name, match.team2?.name || match.player2?.name].filter(Boolean).join(' v ');
      ingest = await createLiveInput(`${sides || 'Match'} · ${match.id}`);
      row = await prisma.matchStream.create({ data: { matchId: match.id, userId: uid, liveInputId: ingest.uid } });
    }
    const url = playbackUrl(row.liveInputId);
    if (match.streamUrl !== url) await prisma.match.update({ where: { id: match.id }, data: { streamUrl: url } });

    res.json({
      rtmpsUrl: ingest.rtmpsUrl,
      streamKey: ingest.streamKey,
      playbackUrl: url,
      maxSeconds: Math.max(0, maxSeconds() - elapsed(row)),
      streamsLeft: streamsLeft(usedOthers + 1),
      monthlyLimit: monthlyLimit(),
    });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

router.post('/:id/live-stream/end', authMiddleware, async (req, res) => {
  try {
    const match = await loadMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    if (!canStream(match, req.user.sub)) return res.status(403).json({ error: 'Only the scorer or whoever created the match can end its stream' });
    const open = await prisma.matchStream.findFirst({ where: { matchId: match.id, endedAt: null }, orderBy: { startedAt: 'desc' } });
    if (!open) return res.json({ ended: true, seconds: 0 });
    const seconds = await closeStream(open);
    res.json({ ended: true, seconds });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

// Public: whether to show "LIVE" or a replay, and what to play.
router.get('/:id/live-stream', async (req, res) => {
  try {
    const match = await loadMatch(req.params.id);
    if (!match) return res.status(404).json({ error: 'Match not found' });
    const inputId = streamIdFrom(match.streamUrl);
    const rows = await prisma.matchStream.findMany({ where: { matchId: match.id }, orderBy: { startedAt: 'desc' }, take: 5 });
    if (!rows.length || !streamConfig().configured) {
      res.set('Cache-Control', 'public, s-maxage=30');
      return res.json({ state: 'none', playbackUrl: null, replays: [] });
    }
    const open = await openStreamFor(match.id);
    if (open) {
      const life = await lifecycle(open.liveInputId);
      res.set('Cache-Control', 'public, s-maxage=5, stale-while-revalidate=10');
      return res.json({ state: life.live ? 'live' : 'starting', playbackUrl: playbackUrl(open.liveInputId), replays: [] });
    }
    // Ended: offer the recordings. The newest one becomes the match's watch link,
    // so the share page and WATCH buttons play the replay rather than a dead input.
    const replays = (await Promise.all(rows.map((r) => recordings(r.liveInputId).catch(() => [])))).flat();
    if (replays[0] && inputId && rows.some((r) => r.liveInputId === inputId)) {
      await prisma.match.update({ where: { id: match.id }, data: { streamUrl: replays[0].hls } }).catch(() => {});
    }
    // Cloudflare takes about a minute to finish a recording; a stream that never
    // connected never makes one, so "processing" only lasts ten minutes.
    const endedAt = rows[0].endedAt ? new Date(rows[0].endedAt).getTime() : 0;
    const state = replays.length ? 'replay' : Date.now() - endedAt < 10 * 60 * 1000 ? 'processing' : 'none';
    res.set('Cache-Control', 'public, s-maxage=30');
    res.json({ state, playbackUrl: replays[0]?.hls || null, replays });
  } catch (e) {
    res.status(e.status || 500).json({ error: e.message });
  }
});

export default router;
