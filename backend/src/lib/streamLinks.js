// Stream links: the URL a match is being streamed at (bring-your-own stream).
//
// Any https link is allowed (YouTube, Facebook, Instagram, a club's own site),
// but nothing else: the link is opened by the app and put on the public share
// page, so a javascript: or http: URL must never get in.

const MAX = 500;

/** A clean https URL, or throws with a message written for the scorer. */
export function cleanStreamUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;   // "youtube.com/live/…" pasted bare
  let u;
  try { u = new URL(s); } catch { throw Object.assign(new Error('That doesn’t look like a link'), { status: 400 }); }
  if (u.protocol !== 'https:') throw Object.assign(new Error('Use an https:// link'), { status: 400 });
  if (!u.hostname.includes('.')) throw Object.assign(new Error('That doesn’t look like a link'), { status: 400 });
  u.username = ''; u.password = '';
  const out = u.toString();
  if (out.length > MAX) throw Object.assign(new Error('That link is too long'), { status: 400 });
  return out;
}

/** 'local' (our own video service, played in-app) | 'youtube' | 'facebook' | 'instagram' | 'other'. */
export function streamKind(url) {
  let h = '';
  try { h = new URL(url).hostname.replace(/^www\.|^m\./, ''); } catch { return 'other'; }
  if (h.endsWith('.cloudflarestream.com')) return 'local';
  if (h === 'youtu.be' || h.endsWith('youtube.com')) return 'youtube';
  if (h.endsWith('facebook.com') || h === 'fb.watch') return 'facebook';
  if (h.endsWith('instagram.com')) return 'instagram';
  return 'other';
}
