// Shareable links, both directions.
//
// OUT: a match or tournament shared from the app carries a web link —
// https://<api>/m/<id> — that opens a readable scorecard or table for anyone,
// app or not (backend/src/routes/share.js). It always points at production:
// the person receiving it isn't on your laptop, even when the app you're
// testing is.
//
// IN: that page's "Open in Local Legends" button is locallegends://match/<id>
// (or tournament/<id>). parseDeepLink() turns it into the same payload shape a
// push notification carries, so notificationRoute decides where it lands and
// there is one map from "a thing" to "its screen".
import apiConfig from '../config/apiConfig';

// Swap for a custom domain later and every link the app shares follows.
export const SHARE_BASE = apiConfig.PROD_URL;
export const APP_SCHEME = 'locallegends://';

export const matchLink = (id) => (id ? `${SHARE_BASE}/m/${encodeURIComponent(id)}` : null);
export const tournamentLink = (id) => (id ? `${SHARE_BASE}/t/${encodeURIComponent(id)}` : null);

const ID = /^[A-Za-z0-9_-]{6,40}$/;

/**
 * locallegends://match/<id> → { matchId }, …/tournament/<id> → { tournamentId }.
 * Also accepts the web form (…/m/<id>, …/t/<id>) so an https link handed to
 * the app the same way lands too. Anything else → null: an unknown link opens
 * the app where it is rather than somewhere guessed.
 */
export function parseDeepLink(url) {
  if (!url || typeof url !== 'string') return null;
  const path = url.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/[?#].*$/, '');
  const parts = path.split('/').filter(Boolean);
  // Custom scheme: host is the first segment ("match"). Web: host is the domain.
  const [kind, id] = url.toLowerCase().startsWith(APP_SCHEME) ? parts : parts.slice(1);
  if (!id || !ID.test(id)) return null;
  if (kind === 'match' || kind === 'm') return { matchId: id };
  if (kind === 'tournament' || kind === 't') return { tournamentId: id };
  return null;
}
