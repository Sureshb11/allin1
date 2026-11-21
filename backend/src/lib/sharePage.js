// HTML for the public share pages (/m/:id, /t/:id) — the page someone without
// the app lands on when a scorecard or tournament link is shared to WhatsApp.
//
// Server-rendered, no script, no external assets except team logos: it has to
// open fast on a cheap phone on mobile data, and it renders inside WhatsApp's
// in-app browser as often as in a real one. Pure functions of the data; the
// route does the loading.
//
// Every value that came from a user (team names, player names, venues) goes
// through esc(). Nothing is ever interpolated raw.

import { iframeUrlFor } from './cfStream.js';   // our own streams open Cloudflare's player page

export const APP_SCHEME = 'locallegends://';

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Instants are shown in the tournament's own time zone when it has one, else
// India's — the app's audience. Vercel runs in UTC, so leaving it to the
// server's zone would put every fixture 5½ hours early.
export function fmtWhen(d, tz = 'Asia/Kolkata', withTime = true) {
  if (!d) return '';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: tz, day: 'numeric', month: 'short', year: 'numeric',
      ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
    }).format(new Date(d));
  } catch {
    return new Date(d).toISOString().slice(0, 10);
  }
}

const CSS = `
:root{--bg:#0f131f;--s1:#171b28;--s2:#262a37;--line:#2f3443;--tx:#dfe2f3;--mute:#8d90a2;--lime:#abd600;--coral:#ff6b5b}
@media (prefers-color-scheme: light){:root{--bg:#f5f6fa;--s1:#ffffff;--s2:#eef0f5;--line:#dde0e8;--tx:#151826;--mute:#626678;--lime:#5f7a00}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--tx);font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
.wrap{max-width:640px;margin:0 auto;padding:16px 16px 40px}
.brand{display:flex;align-items:center;gap:8px;font-weight:900;letter-spacing:2px;font-size:14px;margin-bottom:16px}
.brand b{background:var(--lime);color:var(--bg);padding:2px 8px;border-radius:6px;letter-spacing:1px}
.card{background:var(--s1);border:1px solid var(--line);border-radius:16px;padding:16px;margin-bottom:14px}
.muted{color:var(--mute)}.small{font-size:13px}.tag{display:inline-block;font-size:11px;font-weight:800;letter-spacing:1px;padding:3px 8px;border-radius:999px;background:var(--s2);color:var(--mute)}
.live{background:var(--coral);color:#fff}
h1{font-size:22px;line-height:1.2;margin:8px 0 4px;font-weight:900}h2{font-size:13px;letter-spacing:1px;text-transform:uppercase;color:var(--mute);margin:0 0 10px;font-weight:800}
.teams{display:grid;grid-template-columns:1fr auto;gap:6px 12px;align-items:baseline;margin-top:12px}
.teams .n{font-weight:800;font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.teams .s{font-weight:900;font-size:20px;text-align:right;white-space:nowrap}
.result{margin-top:12px;font-weight:800;color:var(--lime)}
table{width:100%;border-collapse:collapse;font-size:14px}th{font-size:11px;letter-spacing:.5px;color:var(--mute);text-align:right;font-weight:700;padding:6px 4px;border-bottom:1px solid var(--line)}
td{padding:7px 4px;border-bottom:1px solid var(--line);text-align:right;white-space:nowrap}th:first-child,td:first-child{text-align:left;white-space:normal}
td .how{display:block;font-size:12px;color:var(--mute)}tr:last-child td{border-bottom:0}.b{font-weight:800}
.inn-head{display:flex;justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px}.inn-head .t{font-weight:900;font-size:17px}.inn-head .s{font-weight:900;font-size:17px;white-space:nowrap}
.cta{display:block;text-align:center;background:var(--lime);color:var(--bg);font-weight:900;letter-spacing:.5px;text-decoration:none;padding:14px;border-radius:14px;margin:18px 0 8px}
.foot{text-align:center;font-size:12px;color:var(--mute)}
.fx{display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid var(--line)}.fx:last-child{border-bottom:0}.fx .r{color:var(--mute);font-size:13px;text-align:right}
.scroll{overflow-x:auto}
`;

/**
 * The page shell. `meta` feeds the link preview WhatsApp/Telegram/iMessage
 * draw from Open Graph tags; `refresh` reloads a live match every N seconds.
 */
export function layout({ title, description, url, image, refresh, appPath, body }) {
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} · Local Legends</title>
<meta name="description" content="${esc(description)}">
<meta name="robots" content="noindex">
<meta property="og:site_name" content="Local Legends">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${url ? `<meta property="og:url" content="${esc(url)}">` : ''}
${image ? `<meta property="og:image" content="${esc(image)}">` : ''}
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#0f131f">
${refresh ? `<meta http-equiv="refresh" content="${Number(refresh)}">` : ''}
<style>${CSS}</style>
</head><body><main class="wrap">
<div class="brand">LOCAL <b>LEGENDS</b></div>
${body}
${appPath ? `<a class="cta" href="${esc(APP_SCHEME + appPath)}">Open in Local Legends</a>
<p class="foot">Have the app? This opens it at this page. Scores update live there.</p>` : ''}
</main></body></html>`;
}

export function notFoundPage(what) {
  return layout({
    title: `${what} not found`,
    description: 'This link may be wrong, or the page was removed.',
    body: `<div class="card"><h1>${esc(what)} not found</h1><p class="muted">This link may be mistyped, or what it pointed to was removed.</p></div>`,
  });
}

// ── Match ────────────────────────────────────────────────────────────────────

const statusTag = (status) => {
  const s = String(status || '').toLowerCase();
  if (s === 'live' || s === 'in_progress' || s === 'inprogress') return '<span class="tag live">LIVE</span>';
  if (s === 'completed') return '<span class="tag">RESULT</span>';
  if (s === 'abandoned') return '<span class="tag">ABANDONED</span>';
  return '<span class="tag">UPCOMING</span>';
};

export const isLiveStatus = (status) => ['live', 'in_progress', 'inprogress'].includes(String(status || '').toLowerCase());

function inningsLabel(inn) {
  if (inn.superOver) return `${inn.team} · Super Over${inn.superOver.round > 1 ? ` ${inn.superOver.round}` : ''}`;
  return inn.team;
}

function inningsCard(inn) {
  const batting = inn.batting.map((r) => `<tr>
    <td><span class="b">${esc(r.name)}</span><span class="how">${esc(r.out || 'not out')}</span></td>
    <td class="b">${r.runs}</td><td>${r.balls}</td><td>${r.fours}</td><td>${r.sixes}</td><td>${r.sr ?? '–'}</td></tr>`).join('');
  const bowling = inn.bowling.map((w) => `<tr>
    <td class="b">${esc(w.name)}</td><td>${esc(w.overs)}</td><td>${w.runs}</td><td class="b">${w.wickets}</td><td>${w.econ ?? '–'}</td></tr>`).join('');
  return `<section class="card">
  <div class="inn-head"><span class="t">${esc(inningsLabel(inn))}</span><span class="s">${inn.runs}/${inn.wickets} <span class="muted small">(${esc(inn.overs)})</span></span></div>
  ${inn.target ? `<p class="muted small" style="margin:0 0 8px">${inn.revisedBy ? 'Revised target' : 'Target'} ${inn.target}${inn.oversLimit ? ` from ${inn.oversLimit} over${inn.oversLimit === 1 ? '' : 's'}` : ''}${inn.revisedBy ? ` (${esc(inn.revisedBy)})` : ''}</p>`
    : inn.oversLimit ? `<p class="muted small" style="margin:0 0 8px">Reduced to ${inn.oversLimit} over${inn.oversLimit === 1 ? '' : 's'} (rain)</p>` : ''}
  ${batting ? `<div class="scroll"><table><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>${batting}</tbody></table></div>
  <p class="muted small" style="margin:8px 0 12px">Extras ${inn.extras}</p>` : ''}
  ${bowling ? `<div class="scroll"><table><thead><tr><th>Bowler</th><th>O</th><th>R</th><th>W</th><th>Econ</th></tr></thead><tbody>${bowling}</tbody></table></div>` : ''}
</section>`;
}

/** Score for one side from the innings summaries: "142/6 (20)", regular innings only. */
function sideScore(innings, teamName) {
  const mine = innings.filter((i) => !i.superOver && i.team === teamName);
  if (!mine.length) return '';
  return mine.map((i) => `${i.runs}/${i.wickets} <span class="muted small">(${esc(i.overs)})</span>`).join(' &amp; ');
}

export function matchPage({ match, innings, url, tournamentName }) {
  const t1 = match.team1?.name || 'Team 1', t2 = match.team2?.name || 'Team 2';
  const title = `${t1} vs ${t2}`;
  const cricket = (match.sport || 'cricket') === 'cricket';
  const s1 = cricket ? sideScore(innings, t1) : esc(match.score1 || '');
  const s2 = cricket ? sideScore(innings, t2) : esc(match.score2 || '');
  const plain = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&');
  const live = isLiveStatus(match.status);
  const description = match.result
    || (live ? `Live now${s1 || s2 ? ` · ${t1} ${plain(s1) || '–'} · ${t2} ${plain(s2) || '–'}` : ''}`
      : match.startTime ? `Starts ${fmtWhen(match.startTime)}` : 'Match on Local Legends');
  const meta = [match.overs ? `${match.overs} overs` : null, match.venue || null, match.startTime ? fmtWhen(match.startTime) : null]
    .filter(Boolean).map(esc).join(' · ');

  const body = `<section class="card">
  ${statusTag(match.status)}${tournamentName ? ` <span class="muted small">${esc(tournamentName)}</span>` : ''}
  <h1>${esc(title)}</h1>
  ${meta ? `<div class="muted small">${meta}</div>` : ''}
  <div class="teams">
    <span class="n">${esc(t1)}</span><span class="s">${s1 || '<span class="muted">–</span>'}</span>
    <span class="n">${esc(t2)}</span><span class="s">${s2 || '<span class="muted">–</span>'}</span>
  </div>
  ${match.result ? `<div class="result">${esc(match.result)}</div>` : ''}
</section>
${/^https:\/\//.test(match.streamUrl || '') ? `<a class="cta" href="${esc(iframeUrlFor(match.streamUrl) || match.streamUrl)}" rel="noopener nofollow">${live ? '● Watch live' : 'Watch the stream'}</a>` : ''}
${cricket ? innings.map(inningsCard).join('') : ''}
${live ? '<p class="foot">Updates every 30 seconds.</p>' : ''}`;

  return layout({
    title, description, url,
    image: match.team1?.logoUrl || match.team2?.logoUrl || null,
    refresh: live ? 30 : null,
    appPath: `match/${match.id}`,
    body,
  });
}

// ── Tournament ───────────────────────────────────────────────────────────────

function table(rows, cricket) {
  if (!rows?.length) return '';
  const body = rows.map((r) => `<tr><td class="b">${r.rank}. ${esc(r.team?.name || 'Team')}</td>
    <td>${r.played}</td><td>${r.won}</td><td>${r.lost}</td>${cricket ? `<td>${Number(r.stats?.nrr || 0).toFixed(3)}</td>` : ''}<td class="b">${r.points}</td></tr>`).join('');
  return `<div class="scroll"><table><thead><tr><th>Team</th><th>P</th><th>W</th><th>L</th>${cricket ? '<th>NRR</th>' : ''}<th>Pts</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

export function tournamentPage({ t, stages, standings, fixtures, teamName, url }) {
  const tz = t.regWindow?.timeZone || t.regWindow?.timezone || 'Asia/Kolkata';
  const cricket = (t.sport || 'cricket') === 'cricket';
  const when = [t.startDate && fmtWhen(t.startDate, tz, false), t.endDate && fmtWhen(t.endDate, tz, false)].filter(Boolean).join(' – ');
  const place = [t.venue, t.city].filter(Boolean).join(', ');
  const champion = t.championId ? teamName(t.championId) : null;
  const description = champion ? `${champion} won ${t.name}`
    : [when, place, `${t.teams?.length || 0} teams`].filter(Boolean).join(' · ');

  const tables = stages?.length > 1
    ? stages.map((st) => `<section class="card"><h2>${esc(st.name || 'Table')}</h2>${table(st.rows, cricket)}</section>`).join('')
    : (standings?.length ? `<section class="card"><h2>Points table</h2>${table(standings, cricket)}</section>` : '');

  const done = fixtures.filter((f) => f.status === 'completed').slice(-8).reverse();
  const next = fixtures.filter((f) => f.status !== 'completed' && f.status !== 'cancelled').slice(0, 6);
  const fx = (f, showResult) => `<div class="fx"><span>${esc(teamName(f.team1Id) || f.placeholder1 || 'TBD')} <span class="muted">vs</span> ${esc(teamName(f.team2Id) || f.placeholder2 || 'TBD')}${f.round ? `<br><span class="muted small">${esc(f.round)}</span>` : ''}</span>
    <span class="r">${showResult ? esc(f.result || 'Completed') : esc(f.scheduledAt ? fmtWhen(f.scheduledAt, tz) : 'Date TBC')}</span></div>`;

  const body = `<section class="card">
  <span class="tag">${esc(String(t.status || 'upcoming').toUpperCase())}</span>
  <h1>${esc(t.name)}</h1>
  <div class="muted small">${[when, place, t.format].filter(Boolean).map(esc).join(' · ')}</div>
  ${champion ? `<div class="result">🏆 ${esc(champion)}</div>` : ''}
  ${t.prizePool ? `<div class="muted small" style="margin-top:6px">Prize pool: ${esc(t.prizePool)}</div>` : ''}
</section>
${tables}
${done.length ? `<section class="card"><h2>Results</h2>${done.map((f) => fx(f, true)).join('')}</section>` : ''}
${next.length ? `<section class="card"><h2>Coming up</h2>${next.map((f) => fx(f, false)).join('')}</section>` : ''}`;

  return layout({
    title: t.name, description, url,
    image: t.logoUrl || t.banner || null,
    appPath: `tournament/${t.id}`,
    body,
  });
}
