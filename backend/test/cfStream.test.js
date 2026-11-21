// Our video service (Cloudflare Stream): URL helpers, limits, and the exact
// request that creates a live input — with fetch stubbed, nothing leaves the box.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  streamConfig, playbackUrl, streamIdFrom, iframeUrlFor, monthStart, streamsLeft, maxSeconds,
  monthlyLimit, replayDays, liveInputBody, createLiveInput, recordings,
} from '../src/lib/cfStream.js';
import { streamKind } from '../src/lib/streamLinks.js';

const UID = '0123456789abcdef0123456789abcdef';

function withEnv(env, fn) {
  const saved = {};
  for (const k of Object.keys(env)) { saved[k] = process.env[k]; if (env[k] == null) delete process.env[k]; else process.env[k] = env[k]; }
  try { return fn(); } finally { for (const k of Object.keys(env)) { if (saved[k] == null) delete process.env[k]; else process.env[k] = saved[k]; } }
}

test('configured only with account, token and customer code', () => {
  withEnv({ CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_STREAM_TOKEN: 'tok', CLOUDFLARE_STREAM_CUSTOMER_CODE: null }, () => {
    assert.equal(streamConfig().configured, false);
  });
  // The whole subdomain pasted in still yields the code.
  withEnv({ CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_STREAM_TOKEN: 'tok', CLOUDFLARE_STREAM_CUSTOMER_CODE: 'customer-ab12cd.cloudflarestream.com' }, () => {
    assert.equal(streamConfig().customerCode, 'ab12cd');
    assert.equal(streamConfig().configured, true);
  });
});

test('playback, id and player URLs round-trip', () => {
  const url = playbackUrl(UID, 'ab12cd');
  assert.equal(url, `https://customer-ab12cd.cloudflarestream.com/${UID}/manifest/video.m3u8`);
  assert.equal(streamIdFrom(url), UID);
  assert.equal(iframeUrlFor(url), `https://customer-ab12cd.cloudflarestream.com/${UID}/iframe`);
  assert.equal(streamIdFrom('https://youtube.com/live/abc'), null);
  assert.equal(iframeUrlFor('https://youtube.com/live/abc'), null);
  assert.equal(streamKind(url), 'local');
  assert.equal(streamKind('https://youtube.com/live/abc'), 'youtube');
});

test('limits: 5 hours, 8 matches a month, replays 30–1096 days', () => {
  withEnv({ STREAM_MAX_HOURS: null, STREAM_MONTHLY_LIMIT: null, STREAM_REPLAY_DAYS: null }, () => {
    assert.equal(maxSeconds(), 5 * 3600);
    assert.equal(monthlyLimit(), 8);
    assert.equal(replayDays(), 30);
  });
  withEnv({ STREAM_MAX_HOURS: '3', STREAM_MONTHLY_LIMIT: '0', STREAM_REPLAY_DAYS: '5' }, () => {
    assert.equal(maxSeconds(), 3 * 3600);
    assert.equal(monthlyLimit(), 0);
    assert.equal(replayDays(), 30);   // Cloudflare's minimum
  });
  assert.equal(streamsLeft(3, 8), 5);
  assert.equal(streamsLeft(9, 8), 0);
  assert.equal(monthStart(new Date('2026-11-21T10:00:00Z')).toISOString(), '2026-11-01T00:00:00.000Z');
});

test('a live input records automatically and keeps the replay for the configured days', () => {
  withEnv({ STREAM_REPLAY_DAYS: null }, () => {
    assert.deepEqual(liveInputBody('A v B · m1'), {
      meta: { name: 'A v B · m1' },
      recording: { mode: 'automatic', timeoutSeconds: 120 },
      deleteRecordingAfterDays: 30,
    });
  });
});

test('createLiveInput posts to the account and returns the phone’s ingest', async () => {
  const calls = [];
  const realFetch = global.fetch;
  global.fetch = async (url, init) => {
    calls.push({ url, init });
    return { ok: true, status: 200, json: async () => ({ success: true, result: { uid: UID, rtmps: { url: 'rtmps://live.cloudflare.com:443/live/', streamKey: 'k-123' }, enabled: true } }) };
  };
  try {
    await withEnv({ CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_STREAM_TOKEN: 'tok', CLOUDFLARE_STREAM_CUSTOMER_CODE: 'ab12cd' }, async () => {
      const r = await createLiveInput('A v B');
      assert.deepEqual(r, { uid: UID, rtmpsUrl: 'rtmps://live.cloudflare.com:443/live/', streamKey: 'k-123', enabled: true });
    });
  } finally { global.fetch = realFetch; }
  assert.equal(calls[0].url, 'https://api.cloudflare.com/client/v4/accounts/acc/stream/live_inputs');
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer tok');
  assert.equal(JSON.parse(calls[0].init.body).recording.mode, 'automatic');
});

test('a Cloudflare error surfaces its own message as a 502', async () => {
  const realFetch = global.fetch;
  global.fetch = async () => ({ ok: false, status: 403, json: async () => ({ success: false, errors: [{ message: 'Authentication error' }] }) });
  try {
    await withEnv({ CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_STREAM_TOKEN: 'tok', CLOUDFLARE_STREAM_CUSTOMER_CODE: 'ab12cd' }, async () => {
      await assert.rejects(createLiveInput('x'), (e) => e.status === 502 && /Authentication error/.test(e.message));
    });
  } finally { global.fetch = realFetch; }
});

test('without configuration nothing is called and the error says so', async () => {
  await withEnv({ CLOUDFLARE_ACCOUNT_ID: null }, async () => {
    await assert.rejects(createLiveInput('x'), (e) => e.status === 503);
  });
});

test('recordings skip the broadcast still in progress', async () => {
  const realFetch = global.fetch;
  global.fetch = async () => ({ ok: true, status: 200, json: async () => ({ success: true, result: [
    { uid: 'live1', status: { state: 'live-inprogress' }, readyToStream: true, created: '2026-11-21T12:00:00Z' },
    { uid: 'old1', status: { state: 'ready' }, readyToStream: true, duration: 3600.4, created: '2026-11-20T12:00:00Z', playback: { hls: 'https://x/old1.m3u8' } },
  ] }) });
  try {
    await withEnv({ CLOUDFLARE_ACCOUNT_ID: 'acc', CLOUDFLARE_STREAM_TOKEN: 'tok', CLOUDFLARE_STREAM_CUSTOMER_CODE: 'ab12cd' }, async () => {
      const r = await recordings(UID);
      assert.deepEqual(r, [{ uid: 'old1', hls: 'https://x/old1.m3u8', duration: 3600, created: '2026-11-20T12:00:00Z' }]);
    });
  } finally { global.fetch = realFetch; }
});
