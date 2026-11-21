// Where a player or team is from, cleaned up enough to group a leaderboard by.
//
// City and state are free text typed by users, so the same place arrives as
// "Tamil Nadu", "Tamilnadu " and "tamil nadu". A board filtered to one of
// those would silently miss the others. Two rules fix most of it:
//
//   - every value is trimmed and has its inner whitespace collapsed;
//   - a state whose letters match an Indian state or union territory takes
//     that name's standard spelling ("Tamilnadu " → "Tamil Nadu").
//
// Cities are only tidied (trim, and Title Case when typed all-lower or
// all-upper). There's no reliable list to fold "Madras" into "Chennai", and a
// wrong guess would put someone on a board they don't belong to.
//
// An account's city is its DISTRICT when it has one. The profile form fills
// city/district/state from a pincode lookup, and that lookup's "city" is the
// post office — "Chennai Airport", "City Centre" — while the district is the
// city a leaderboard means ("Chennai"). Districts named "Bengaluru Urban" or
// "Mumbai Suburban" drop the suffix so they meet the plain city name.
//
// A player's location is their own account's, when they've set one, else
// their team's. "Best batter in Chennai" means people who play in Chennai, and
// most player rows have no account behind them, only a team.

const STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab', 'Rajasthan',
  'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];

/** Letters only, lower case — the key two spellings of one place share. */
export const placeKey = (s) => String(s || '').toLowerCase().replace(/[^a-z]/g, '');

const ALIASES = { orissa: 'Odisha', pondicherry: 'Puducherry', newdelhi: 'Delhi', nctofdelhi: 'Delhi', tn: 'Tamil Nadu' };
const STATE_BY_KEY = Object.fromEntries([
  ...STATES.map((s) => [placeKey(s), s]),
  ...Object.entries(ALIASES),
]);

function tidy(s) {
  const t = String(s || '').replace(/\s+/g, ' ').trim();
  if (!t) return null;
  // Only re-case text typed in a single case; "McLeod Ganj" stays as written.
  if (t === t.toLowerCase() || t === t.toUpperCase()) {
    return t.toLowerCase().replace(/(^|[\s-])([a-z])/g, (_, sep, c) => sep + c.toUpperCase());
  }
  return t;
}

export const cleanCity = (s) => tidy(s);

/** A district as a city: "Bengaluru Urban" → "Bengaluru". */
export const districtAsCity = (s) => tidy(String(s || '').replace(/\s+(urban|suburban|city)\s*$/i, ''));

/** The city an account belongs to on a leaderboard: district, else city. */
export const accountCity = (u) => districtAsCity(u?.district) || cleanCity(u?.city);

export function cleanState(s) {
  const t = tidy(s);
  if (!t) return null;
  return STATE_BY_KEY[placeKey(t)] || t;
}

/**
 * { city, state } for a player row loaded with `user` and `team`. Each field
 * falls back on its own: an account with a city but no state still takes the
 * team's state rather than losing it.
 */
export function playerLocation(p) {
  return {
    city: accountCity(p?.user) || cleanCity(p?.team?.city),
    state: cleanState(p?.user?.state) || cleanState(p?.team?.state),
  };
}

export const teamLocation = (t) => ({ city: cleanCity(t?.city), state: cleanState(t?.state) });

/**
 * Fill a missing state from the city, when the list already knows it: a team
 * that only says "Chennai" belongs on the Tamil Nadu board if every row naming
 * Chennai with a state says Tamil Nadu. Only when they ALL agree — Aurangabad
 * is in both Bihar and Maharashtra, and a split vote fills nothing.
 *
 * Takes and returns { city, state } objects, in order; inputs aren't mutated.
 * `evidence` is more { city, state } pairs that vote without being returned —
 * accounts' profile locations, so a team list where no team has a state can
 * still learn that Chennai is in Tamil Nadu.
 */
export function inferStates(locations, evidence = []) {
  const seen = {};
  for (const l of [...locations, ...evidence]) {
    const k = placeKey(l?.city);
    if (!k || !l.state) continue;
    (seen[k] ||= new Set()).add(l.state);
  }
  return locations.map((l) => {
    if (!l || l.state || !l.city) return l;
    const states = seen[placeKey(l.city)];
    return states && states.size === 1 ? { ...l, state: [...states][0] } : l;
  });
}

/** Every account's { city, state } that has both — evidence for inferStates. */
export async function accountLocations(prisma) {
  const users = await prisma.user.findMany({
    where: { state: { not: null } },
    select: { city: true, district: true, state: true },
  });
  return users.map((u) => ({ city: accountCity(u), state: cleanState(u.state) })).filter((l) => l.city && l.state);
}
