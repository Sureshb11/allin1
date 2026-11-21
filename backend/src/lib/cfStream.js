// Cloudflare Stream: our own video service for phone streams.
//
// A scorer presses GO LIVE → we create a Live Input for the match → the phone
// pushes RTMPS to it with the score burned in → spectators watch the input's
// HLS manifest inside the app (and the share page embeds Cloudflare's player).
// Nothing for the scorer to copy or paste, and no channel of their own needed.
//
// Recordings are automatic and deleted after 30 days. Free at launch, with
// guardrails: streams stop after STREAM_MAX_HOURS (5) and each user gets
// STREAM_MONTHLY_LIMIT (8) streamed matches a month. Every stream's length is
// logged (MatchStream.seconds) so pricing can be set from real numbers later.
//
// Env (backend/.env):
//   CLOUDFLARE_ACCOUNT_ID            — the account that owns Stream
//   CLOUDFLARE_STREAM_TOKEN          — API token with "Stream: Edit"
//   CLOUDFLARE_STREAM_CUSTOMER_CODE  — the xxxx in customer-xxxx.cloudflarestream.com
//   STREAM_MAX_HOURS, STREAM_MONTHLY_LIMIT, STREAM_REPLAY_DAYS — optional limits
//
// The stream key is never stored here: it is fetched from Cloudflare when the
// scorer starts or resumes, and handed only to their phone.

const API = 'https://api.cloudflare.com/client/v4';

export function streamConfig() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID || '';
  const token = process.env.CLOUDFLARE_STREAM_TOKEN || '';
  const customerCode = (process.env.CLOUDFLARE_STREAM_CUSTOMER_CODE || '').replace(/^customer-/, '').replace(/\.cloudflarestream\.com.*$/, '');
  return { accountId, token, customerCode, configured: !!(accountId && token && customerCode) };
}

export const maxSeconds = () => Math.round(Math.max(0.5, Number(process.env.STREAM_MAX_HOURS) || 5) * 3600);
export const monthlyLimit = () => Math.max(0, Math.floor(Number(process.env.STREAM_MONTHLY_LIMIT ?? 8)));
// Cloudflare accepts 30–1096 days.
export const replayDays = () => Math.min(1096, Math.max(30, Math.floor(Number(process.env.STREAM_REPLAY_DAYS) || 30)));

const HOST = /^https:\/\/customer-([a-z0-9]+)\.cloudflarestream\.com\/([a-f0-9]{32})\//i;

export const playbackUrl = (uid, code = streamConfig().customerCode) =>
  `https://customer-${code}.cloudflarestream.com/${uid}/manifest/video.m3u8`;

/** Our player URLs → the input or video id inside them, else null. */
export function streamIdFrom(url) {
  const m = String(url || '').match(HOST);
  return m ? m[2].toLowerCase() : null;
}

/** HLS manifest → Cloudflare's hosted player page (for the web share page). */
export function iframeUrlFor(url) {
  const m = String(url || '').match(HOST);
  return m ? `https://customer-${m[1]}.cloudflarestream.com/${m[2]}/iframe` : null;
}

/** First instant of the current month, UTC — the allowance window. */
export function monthStart(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Streams left this month, given the distinct matches already streamed. */
export function streamsLeft(usedMatches, limit = monthlyLimit()) {
  return Math.max(0, limit - usedMatches);
}

async function cf(path, { method = 'GET', body } = {}) {
  const { accountId, token, configured } = streamConfig();
  if (!configured) throw Object.assign(new Error('Phone streaming isn’t switched on yet.'), { status: 503 });
  let res;
  try {
    res = await fetch(`${API}/accounts/${accountId}/stream${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('Couldn’t reach the video service. Try again.'), { status: 502 });
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.success === false) {
    const msg = json.errors?.[0]?.message || `Video service error (${res.status})`;
    throw Object.assign(new Error(msg), { status: 502 });
  }
  return json.result;
}

const ingestOf = (r) => ({
  uid: r.uid,
  rtmpsUrl: r.rtmps?.url || 'rtmps://live.cloudflare.com:443/live/',
  streamKey: r.rtmps?.streamKey || null,
  enabled: r.enabled !== false,
});

export function liveInputBody(name) {
  return {
    meta: { name: String(name || 'Local Legends match').slice(0, 120) },
    // automatic = playable over HLS while live, and recorded. A drop shorter
    // than timeoutSeconds stays in the same recording (ground 4G blips).
    recording: { mode: 'automatic', timeoutSeconds: 120 },
    deleteRecordingAfterDays: replayDays(),
  };
}

export async function createLiveInput(name) {
  return ingestOf(await cf('/live_inputs', { method: 'POST', body: liveInputBody(name) }));
}

export async function getLiveInput(uid) {
  return ingestOf(await cf(`/live_inputs/${uid}`));
}

/** Rejects any further connection with the key — the end of a stream is final. */
export async function disableLiveInput(uid) {
  return cf(`/live_inputs/${uid}`, { method: 'PUT', body: { enabled: false } });
}

/** Is the input broadcasting right now? Public endpoint, no token. */
export async function lifecycle(uid) {
  const { customerCode } = streamConfig();
  try {
    const res = await fetch(`https://customer-${customerCode}.cloudflarestream.com/${uid}/lifecycle`);
    const j = await res.json();
    return { live: !!j.live, videoUID: j.videoUID || null };
  } catch {
    return { live: false, videoUID: null };
  }
}

/** Finished recordings of an input, newest first, ready to play. */
export async function recordings(uid) {
  const list = await cf(`/live_inputs/${uid}/videos`);
  return (Array.isArray(list) ? list : [])
    // The broadcast in progress is listed too ("live-inprogress") — not a replay.
    .filter((v) => v.status?.state === 'ready' || (v.readyToStream && v.status?.state !== 'live-inprogress'))
    .map((v) => ({
      uid: v.uid,
      hls: v.playback?.hls || playbackUrl(v.uid),
      duration: Math.round(v.duration || 0),
      created: v.created,
    }))
    .sort((a, b) => String(b.created).localeCompare(String(a.created)));
}
