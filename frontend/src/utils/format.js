// format — one way to show dates, times, numbers and prices.
//
// Screens used to format on their own: 'en-IN' ("18 Nov"), 'en-US' ("Nov 18"),
// the device locale, and toDateString() ("Wed Nov 18 2026"), so the same match
// date read three ways depending on the screen. Everything that SHOWS a value
// goes through here, in en-IN (the app's market: ₹, Indian digit grouping).
//
// localISODate() is the other half: `new Date().toISOString().split('T')[0]` is
// the UTC date, which in India is still *yesterday* until 05:30 — booking
// screens defaulted to (and the date chips booked) the wrong day.

const LOCALE = 'en-IN';

const toDate = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const d = v instanceof Date ? v : new Date(v);
  return isNaN(d.getTime()) ? null : d;
};

/** 'YYYY-MM-DD' for the LOCAL calendar day (not UTC). */
export function localISODate(v = new Date()) {
  const d = toDate(v) || new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * "18 Nov" · "18 Nov 2026" · "Wed, 18 Nov".
 * opts: { weekday?: true, year?: true | 'auto' (default: only if not this year) }
 */
export function fmtDate(v, { weekday = false, year = 'auto', fallback = '' } = {}) {
  const d = toDate(v);
  if (!d) return fallback;
  const showYear = year === true || (year === 'auto' && d.getFullYear() !== new Date().getFullYear());
  return d.toLocaleDateString(LOCALE, {
    day: 'numeric', month: 'short',
    ...(showYear ? { year: 'numeric' } : null),
    ...(weekday ? { weekday: 'short' } : null),
  });
}

/** "Nov 2026" — for "member since" style labels. */
export function fmtMonthYear(v, fallback = '') {
  const d = toDate(v);
  return d ? d.toLocaleDateString(LOCALE, { month: 'short', year: 'numeric' }) : fallback;
}

/** "10:30 am" */
export function fmtTime(v, fallback = '') {
  const d = toDate(v);
  return d ? d.toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' }) : fallback;
}

/** "Wed, 18 Nov · 10:30 am" */
export function fmtDateTime(v, { weekday = true, year = 'auto', fallback = '' } = {}) {
  const d = toDate(v);
  return d ? `${fmtDate(d, { weekday, year })} · ${fmtTime(d)}` : fallback;
}

/** Short weekday, "Wed". */
export function fmtWeekday(v, fallback = '') {
  const d = toDate(v);
  return d ? d.toLocaleDateString(LOCALE, { weekday: 'short' }) : fallback;
}

/** Indian digit grouping: 1,23,456. */
export function fmtNumber(n, fallback = '0') {
  const x = Number(n);
  return Number.isFinite(x) ? x.toLocaleString(LOCALE) : fallback;
}

/** "₹1,500" (no decimals for whole rupees). */
export function fmtPrice(n, fallback = '—') {
  const x = Number(n);
  if (!Number.isFinite(x)) return fallback;
  const paise = x % 1 !== 0;   // ₹99.50, not ₹99.5; whole rupees stay ₹1,500
  return `₹${x.toLocaleString(LOCALE, { minimumFractionDigits: paise ? 2 : 0, maximumFractionDigits: paise ? 2 : 0 })}`;
}
