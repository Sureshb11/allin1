// A match's scorecard reduced to what a public web page shows: per innings,
// the total, every batter who came in and every bowler who bowled.
//
// Pure — it takes a match loaded with innings → oversData → balls (and the
// player names on them) and returns plain rows. The app builds the same card
// on the phone from the same balls; the counting rules come from deliveries.js
// so the two can't drift.
import { isLegalDelivery, isBallFaced, batRuns, offTheBat, isBowlerWicket, oversNotation, chargedToBowler } from './deliveries.js';
import { isSuperOverInning, superOverOf } from './superOver.js';

// Mirrors formatDismissal() in the app's ScorecardScreen, word for word, so a
// batter is out the same way on the web page as on the phone. wicketAssists is
// the fielder's NAME (catcher, keeper, run-out fielder), as the scorer typed it.
function dismissalText(b) {
  const t = String(b.wicketType || '').toLowerCase().replace(/[\s&]/g, '');
  const bowler = b.bowler?.name || '';
  const catcher = b.wicketAssists || '';
  switch (t) {
    case 'bowled': return `b ${bowler}`;
    case 'lbw': return `lbw b ${bowler}`;
    case 'caught':
      if (catcher && bowler && catcher === bowler) return `c & b ${bowler}`;
      return `c ${catcher || 'fielder'} b ${bowler}`;
    case 'caughtbowled': case 'candb': return `c & b ${bowler}`;
    case 'stumped': return `st ${catcher || 'keeper'} b ${bowler}`;
    case 'runout': return `run out${catcher ? ` (${catcher}${b.directHit ? ', direct hit' : ''})` : ''}`;
    case 'hitwicket': return `hit wicket b ${bowler}`;
    case 'retiredout': return 'retired out';
    case 'retiredhurt': return 'retired hurt';
    default: return b.wicketType || 'out';
  }
}

export function summariseInnings(inn) {
  const bat = new Map();   // first appearance order
  const bowl = new Map();
  const batter = (p) => {
    if (!p?.id) return null;
    if (!bat.has(p.id)) bat.set(p.id, { id: p.id, name: p.name || 'Player', runs: 0, balls: 0, fours: 0, sixes: 0, out: null });
    return bat.get(p.id);
  };
  const overs = [...(inn.oversData || [])].sort((a, b) => a.overNumber - b.overNumber);
  let legal = 0;
  for (const o of overs) {
    const balls = [...(o.balls || [])].sort((a, b) => a.ballNumber - b.ballNumber);
    for (const b of balls) {
      const s = batter(b.batter || { id: b.batterId });
      batter(b.nonStriker || { id: b.nonStrikerId });
      if (s) {
        s.runs += batRuns(b);
        if (isBallFaced(b)) s.balls += 1;
        if (offTheBat(b) && b.runs === 4) s.fours += 1;
        if (offTheBat(b) && b.runs === 6) s.sixes += 1;
      }
      if (b.isWicket) {
        const outId = b.dismissedPlayerId || b.batterId;
        const row = bat.get(outId);
        if (row && !row.out) row.out = dismissalText(b);
      }
      const bowlerId = b.bowlerId || o.bowlerId;
      if (bowlerId) {
        const name = b.bowler?.name || o.bowler?.name || 'Bowler';
        if (!bowl.has(bowlerId)) bowl.set(bowlerId, { id: bowlerId, name, balls: 0, runs: 0, wickets: 0 });
        const w = bowl.get(bowlerId);
        w.runs += chargedToBowler(b);
        if (isLegalDelivery(b)) w.balls += 1;
        if (isBowlerWicket(b)) w.wickets += 1;
      }
      if (isLegalDelivery(b)) legal += 1;
    }
  }
  const batting = [...bat.values()];
  const batTotal = batting.reduce((n, r) => n + r.runs, 0);
  const so = superOverOf(inn.inningNumber);
  return {
    inningNumber: inn.inningNumber,
    superOver: isSuperOverInning(inn.inningNumber) ? so : null,
    team: inn.battingTeam?.name || 'Batting side',
    runs: inn.totalRuns || 0,
    wickets: inn.totalWickets || 0,
    // From the balls when there are any; the stored figure otherwise (an
    // innings entered as a total only).
    overs: legal ? oversNotation(legal) : String(inn.totalOvers || 0),
    extras: Math.max(0, (inn.totalRuns || 0) - batTotal),
    target: inn.targetScore || null,
    // Rain: the overs this innings was cut to, and the rule that revised its target.
    oversLimit: inn.oversLimit || null,
    revisedBy: inn.revisedBy || null,
    batting: batting.map((r) => ({ ...r, sr: r.balls ? Math.round((r.runs / r.balls) * 1000) / 10 : null })),
    bowling: [...bowl.values()].map((w) => ({
      ...w, overs: oversNotation(w.balls),
      econ: w.balls ? Math.round((w.runs / (w.balls / 6)) * 10) / 10 : null,
    })),
  };
}

export function summariseMatch(match) {
  return [...(match.innings || [])]
    .sort((a, b) => a.inningNumber - b.inningNumber)
    .map(summariseInnings);
}
