// Names that fit — never "Chennai Charg…" or "Ravichandran Ash…".
//
// A name cut mid-word can't be read; the plan's rule is two lines where the
// layout can grow, and a short form where it can't:
//
//   fitTeamName(team, 12)    "Royal Challengers Bengaluru" → its shortName, or "RCB"
//   teamCode(team)           "QA Test XI A" → "QTXA" (the streaming score bar's tag)
//   shortPersonName(n, 12)   "Ravichandran Ashwin" → "R. Ashwin"
//
// `team` may be a team object ({ name, shortName }) or a plain name string.
const nameOf = (t) => String((t && typeof t === 'object' ? t.name : t) || '').trim();
const shortOf = (t) => String((t && typeof t === 'object' ? t.shortName : '') || '').trim();

/** Initials of a team: "Chennai Super Strikers" → "CSS"; one long word keeps its first four letters. */
export function teamCode(t, max = 5) {
  const short = shortOf(t);
  if (short && short.length <= max) return short.toUpperCase();
  const words = nameOf(t).split(/[\s-]+/).filter(Boolean);
  if (!words.length) return '';
  if (words.length === 1) return words[0].slice(0, Math.min(4, max)).toUpperCase();
  return words.map((w) => w[0]).join('').slice(0, max).toUpperCase();
}

/** The full name if it fits `maxChars`, else the team's own short name, else its code. */
export function fitTeamName(t, maxChars = 12) {
  const name = nameOf(t);
  if (name.length <= maxChars) return name;
  const short = shortOf(t);
  if (short && short.length <= maxChars) return short;
  return teamCode(t);
}

/** "Ravichandran Ashwin" → "R. Ashwin" when the full name is longer than `maxChars`. */
export function shortPersonName(name, maxChars = 14) {
  const full = String(name || '').trim();
  if (full.length <= maxChars) return full;
  const parts = full.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return full;   // one long word: let the Text shrink it, don't chop it
  const last = parts[parts.length - 1];
  const initials = parts.slice(0, -1).map((p) => `${p[0]}.`).join(' ');
  const short = `${initials} ${last}`;
  return short.length <= maxChars || parts.length === 2 ? short : `${parts[0][0]}. ${last}`;
}
