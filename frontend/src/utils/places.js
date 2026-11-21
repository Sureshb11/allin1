// Grouping leaderboard rows by city or state.
//
// The API sends each player/team a cleaned `location: { city, state }`
// (backend/src/lib/location.js folds "Tamilnadu " into "Tamil Nadu"). This
// side only has to group, and it groups on a letters-only key, so rows from an
// older API that sends raw team cities still land together.

/** Letters only, lower case — two spellings of one place share it. */
export const placeKey = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

/**
 * The city your own account counts as — its district first, the same rule as
 * the API's accountCity() (backend/src/lib/location.js): the profile's
 * pincode lookup stores a post office as the city ("Chennai Airport") and the
 * real city as the district ("Chennai").
 */
export function accountCity(u) {
  const d = String(u?.district || '').replace(/\s+(urban|suburban|city)\s*$/i, '').trim();
  return d || String(u?.city || '').trim() || null;
}

/** Does a row sit in this place? `place` is { kind: 'city' | 'state', key }. */
export const inPlace = (row, place) =>
  !place || placeKey(row?.location?.[place.kind]) === place.key;

/**
 * The chips to offer: your own city and state first (even when nobody there
 * is ranked yet — that's worth knowing), then the places with the most rows.
 * A place needs at least `min` rows to earn a chip by itself; one person in
 * Lahore is a search result, not a local board.
 */
export function placeOptions(rows, { mine = {}, selected = null, max = 5, min = 2 } = {}) {
  const tally = {};
  for (const r of rows || []) {
    for (const kind of ['city', 'state']) {
      const label = r?.location?.[kind];
      const key = placeKey(label);
      if (!key) continue;
      const id = `${kind}:${key}`;
      const t = (tally[id] ||= { kind, key, count: 0, labels: {} });
      t.count += 1;
      t.labels[label] = (t.labels[label] || 0) + 1;
    }
  }
  // Show the spelling most rows use.
  const named = Object.values(tally).map((t) => ({
    kind: t.kind, key: t.key, count: t.count,
    label: Object.entries(t.labels).sort((a, b) => b[1] - a[1])[0][0],
  }));
  const byId = Object.fromEntries(named.map((o) => [`${o.kind}:${o.key}`, o]));

  const out = [];
  const add = (o) => { if (o && !out.some((x) => x.kind === o.kind && x.key === o.key)) out.push(o); };
  for (const kind of ['city', 'state']) {
    const key = placeKey(mine[kind]);
    if (key) add({ ...(byId[`${kind}:${key}`] || { kind, key, count: 0, label: String(mine[kind]).trim() }), mine: true });
  }
  if (selected) add(byId[`${selected.kind}:${selected.key}`] || { ...selected, count: 0 });
  named
    .filter((o) => o.count >= min)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .forEach((o) => { if (out.length < max) add(o); });
  return out;
}
