// ballType.js — the one spelling of a cricket match's ball type.
//
// My Stats splits a career by Match.ballType ('leather' | 'tennis' | 'indoor'),
// so every cricket match needs one, spelt exactly that way. It was optional on
// create (three early matches have none, so they count only in Overall), and
// tournaments store their own "Leather" / "Tennis" with capitals, which a
// fixture's match copied: it would have missed the Leather tab entirely.

export const BALL_TYPES = ['leather', 'tennis', 'indoor'];

const ALIASES = {
  leather: 'leather', 'leather ball': 'leather', season: 'leather', 'season ball': 'leather', hard: 'leather',
  tennis: 'tennis', 'tennis ball': 'tennis', tape: 'tennis', 'tape ball': 'tennis',
  indoor: 'indoor', box: 'indoor', 'box cricket': 'indoor',
};

/** 'Leather' / 'leather ball' / 'Box' → 'leather' / 'indoor'; anything else → null. */
export function normaliseBallType(v) {
  if (typeof v !== 'string') return null;
  return ALIASES[v.trim().toLowerCase()] || null;
}

/** The ball type a new match is stored with: cricket always gets one (leather by default, as Start Match does). */
export function ballTypeForNewMatch(sport, v) {
  if ((sport || 'cricket') !== 'cricket') return null;
  return normaliseBallType(v) || 'leather';
}
