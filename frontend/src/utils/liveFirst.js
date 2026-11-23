// liveFirst — the app-wide order for any list of matches: LIVE ones first,
// then today's scheduled ones (soonest first), then everything else in the
// order it came in (the sort is stable, so the server's order is kept).
//
//   const rows = liveFirst(matches);
import { localISODate } from './format';

const whenOf = (m) => m?.startTime || m?.scheduledAt || m?.date || m?.createdAt;

export function liveFirst(matches = []) {
  const today = localISODate();
  const rank = (m) => {
    const st = String(m?.status || '').toLowerCase();
    if (st === 'live' || st === 'break') return 0;
    const w = whenOf(m);
    if (st === 'scheduled' && w && localISODate(new Date(w)) === today) return 1;
    return 2;
  };
  return matches
    .map((m, i) => ({ m, i, r: rank(m) }))
    .sort((a, b) => a.r - b.r
      || (a.r === 1 ? new Date(whenOf(a.m)) - new Date(whenOf(b.m)) : 0)
      || a.i - b.i)
    .map((x) => x.m);
}

export default liveFirst;
