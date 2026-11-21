// Where a phone stream is pushed. The phone is an RTMP encoder, exactly like
// OBS: it needs the platform's ingest server and the channel's stream key.
//
// RTMPS (RTMP over TLS) is used wherever the platform offers it, so the stream
// key is never sent in the clear over a ground's public Wi-Fi.
//
// The key itself is a password for the channel. It is stored only on the phone
// (Keychain / EncryptedSharedPreferences, see native/LiveStreamer) and is never
// sent to our API.

export const STREAM_TARGETS = {
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    icon: 'youtube',
    ingest: 'rtmps://a.rtmps.youtube.com:443/live2',
    keyHelp: 'YouTube Studio → Go live → Stream → Stream key',
    watchHint: 'https://youtube.com/@yourchannel/live',
    tips: [
      'Turn on live streaming for the channel once — the first time can take up to 24 hours.',
      'In YouTube Studio, switch on "Auto-start" so the stream goes live as soon as the phone connects.',
    ],
  },
  facebook: {
    id: 'facebook',
    name: 'Facebook',
    icon: 'facebook',
    ingest: 'rtmps://live-api-s.facebook.com:443/rtmp',
    keyHelp: 'Facebook → Live video → Streaming software → Stream key',
    watchHint: 'https://facebook.com/yourpage/live',
    tips: ['Use a persistent stream key so it works for every match.'],
  },
  custom: {
    id: 'custom',
    name: 'Other',
    icon: 'server-network',
    ingest: '',
    keyHelp: 'The server URL and stream key from your streaming service',
    watchHint: 'https://…',
    tips: [],
  },
};

export const TARGET_ORDER = ['youtube', 'facebook', 'custom'];

// rtmp:// or rtmps:// only — anything else is a typo, and a typo here fails
// silently at the far end with "connection refused".
export function cleanIngest(url) {
  const u = String(url || '').trim().replace(/\/+$/, '');
  return /^rtmps?:\/\/[^\s/]+/i.test(u) ? u : null;
}

// Stream keys are opaque strings — YouTube's look like abcd-efgh-ijkl-mnop-qrst.
// Spaces only ever get in by copy-paste, and a key with one never connects.
export function cleanKey(key) {
  const k = String(key || '').trim();
  return k && !/\s/.test(k) && k.length <= 256 ? k : null;
}

// The ingest server the phone connects to and the name it publishes under.
export function resolveTarget({ targetId, customUrl, key }) {
  const t = STREAM_TARGETS[targetId] || STREAM_TARGETS.youtube;
  const ingest = cleanIngest(targetId === 'custom' ? customUrl : t.ingest);
  const k = cleanKey(key);
  if (!ingest) return { error: 'Enter the server URL — it starts with rtmp:// or rtmps://' };
  if (!k) return { error: 'Paste the stream key — no spaces' };
  return { ingest, key: k };
}

// Elapsed time on air, "1:02:07" / "4:05".
export function fmtOnAir(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
