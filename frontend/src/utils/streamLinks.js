// Bring-your-own live streams: the link a match is streamed at, and the score
// overlay page the broadcaster's encoder loads (backend routes/overlay.js).
import { SHARE_BASE } from './shareLinks';

/** The OBS / encoder browser-source URL for a match (always the production host). */
export const overlayLink = (matchId) => (matchId ? `${SHARE_BASE}/overlay/${encodeURIComponent(matchId)}` : null);

/** 'local' | 'youtube' | 'facebook' | 'instagram' | 'other' — mirrors backend lib/streamLinks.js. */
export function streamKind(url) {
  const m = String(url || '').match(/^https:\/\/([^/?#]+)/i);
  const h = (m ? m[1] : '').toLowerCase().replace(/^www\.|^m\./, '');
  if (h.endsWith('.cloudflarestream.com')) return 'local';   // our own video service — plays in-app
  if (h === 'youtu.be' || h.endsWith('youtube.com')) return 'youtube';
  if (h.endsWith('facebook.com') || h === 'fb.watch') return 'facebook';
  if (h.endsWith('instagram.com')) return 'instagram';
  return 'other';
}

export const STREAM_ICON = { local: 'play-circle', youtube: 'youtube', facebook: 'facebook', instagram: 'instagram', other: 'broadcast' };
export const STREAM_NAME = { local: 'Local Legends', youtube: 'YouTube', facebook: 'Facebook', instagram: 'Instagram', other: 'the stream' };
