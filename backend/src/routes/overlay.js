// Score overlay for a live stream — GET /overlay/:matchId
//
// Bring-your-own streaming: the broadcaster streams with their own encoder
// (OBS, Streamlabs, vMix, Prism…) to their own YouTube/Facebook channel, and
// adds this page as a BROWSER SOURCE. The page is transparent, so the encoder
// lays the score straight over the camera and the score is IN the video —
// fullscreen, on a TV, in the archive.
//
// No token: the page shows only what the public share page and /live-summary
// already show, so a match id is all it needs, and it never writes anything.
// It polls /matches/:id/live-summary (edge-cached 2s, one function behind
// every live score in the app) so a hundred streams cost the database what
// one does.
//
// Options (query string):
//   pos=top        bar at the top instead of the bottom
//   scale=1.2      bigger / smaller (0.6–1.6)
//   bg=1           dark backdrop, for checking it in a normal browser
import { Router } from 'express';
import crypto from 'crypto';
import { esc } from '../lib/sharePage.js';

const router = Router();
const ID = /^[A-Za-z0-9_-]{6,40}$/;

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:100vw;height:100vh;overflow:hidden;background:transparent;
  font-family:-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;color:#fff}
body.bg{background:#3a4a3a linear-gradient(160deg,#4f6b45,#1e2b1c)}
.safe{position:absolute;left:5vw;right:5vw;bottom:5vh;font-size:calc(1.15vw * var(--s,1))}
body.top .safe{bottom:auto;top:5vh}
.bar{display:flex;align-items:stretch;border-radius:.5em;overflow:hidden;
  box-shadow:0 .3em 1.2em rgba(0,0,0,.45);opacity:0;transform:translateY(.6em);transition:opacity .4s,transform .4s}
.bar.on{opacity:1;transform:none}
.cell{display:flex;align-items:center;gap:.6em;padding:.55em 1em;background:rgba(15,19,31,.92);white-space:nowrap}
.team{background:#c4f82a;color:#0f131f;font-weight:900;letter-spacing:.06em;font-size:1.25em;padding:.45em .9em}
.score{font-weight:900;font-size:1.9em;letter-spacing:-.01em;font-variant-numeric:tabular-nums}
.ov{color:#aab0c4;font-weight:700;font-size:1.05em}
.bat{gap:1.2em;flex:1;min-width:0;background:rgba(23,27,40,.92)}
.p{display:flex;gap:.4em;align-items:baseline;overflow:hidden;text-overflow:ellipsis}
.p b{font-weight:800;max-width:11em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tn{display:inline-block;max-width:9em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;vertical-align:bottom}.p i{font-style:normal;color:#aab0c4;font-variant-numeric:tabular-nums}
.p.on b::after{content:" *";color:#c4f82a}
.bowl{background:rgba(23,27,40,.92);border-left:.1em solid rgba(255,255,255,.08)}
.balls{gap:.35em;background:rgba(15,19,31,.92)}
.ball{min-width:1.8em;height:1.8em;padding:0 .3em;border-radius:.9em;display:flex;align-items:center;justify-content:center;
  font-weight:800;font-size:.85em;background:#262a37;color:#dfe2f3}
.ball.b4{background:#2563eb;color:#fff}.ball.b6{background:#7c3aed;color:#fff}
.ball.w{background:#ef4444;color:#fff}.ball.x{background:#a16207;color:#fff}
.strip{margin-top:.35em;display:inline-flex;gap:1.2em;padding:.35em 1em;border-radius:.4em;background:rgba(15,19,31,.88);
  font-weight:800;font-size:.95em;letter-spacing:.02em;opacity:0;transition:opacity .4s}
.strip.on{opacity:1}.strip em{font-style:normal;color:#c4f82a}
body.top .strip{margin-top:0;margin-bottom:.35em}
body.top .safe{display:flex;flex-direction:column-reverse;align-items:flex-start}
`;

// Runs in the browser source. Kept dependency-free and defensive: an encoder
// left running for three hours must never show a stack trace on air, so every
// failure just keeps the last good frame.
const SCRIPT = `
(function(){
  var cfg = JSON.parse(document.getElementById('cfg').textContent);
  var bar = document.getElementById('bar'), strip = document.getElementById('strip');
  function h(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function short(t){if(!t)return '';return '<span class="tn">'+h((t.shortName||t.name||'').toUpperCase())+'</span>'}
  function ball(b){
    var t=b.extraType, r=(b.runs||0), x=(b.extras||0), cls='ball', s;
    if(b.isWicket){cls+=' w';s='W'}
    else if(t==='wide'){cls+=' x';s=(x>1?(x-1):'')+'wd'}
    else if(t==='noBall'){cls+=' x';s=(r?r:'')+'nb'}
    else if(t==='bye'||t==='legBye'){cls+=' x';s=x+(t==='bye'?'b':'lb')}
    else if(r===4){cls+=' b4';s='4'}
    else if(r===6){cls+=' b6';s='6'}
    else s=r?String(r):'\\u2022';
    return '<span class="'+cls+'">'+h(s)+'</span>';
  }
  function player(p,on){
    if(!p||!p.name)return '';
    return '<span class="p'+(on?' on':'')+'"><b>'+h(p.name)+'</b><i>'+p.runs+' ('+p.balls+')</i></span>';
  }
  function render(d){
    var L=d.live, html='', line='';
    if(d.sport!=='cricket'){
      html='<div class="cell team">'+short(d.teams.team1)+'</div><div class="cell score">'+h(d.score1||0)+' \\u2013 '+h(d.score2||0)+'</div><div class="cell team">'+short(d.teams.team2)+'</div>';
    } else if(!L){
      html='<div class="cell team">'+short(d.teams.team1)+'</div><div class="cell bat"><b>v</b></div><div class="cell team">'+short(d.teams.team2)+'</div>';
      line=d.status==='completed'&&d.result?h(d.result):'Starting soon';
    } else {
      html='<div class="cell team">'+short(L.battingTeam)+(L.superOver?' SO':'')+'</div>'
        +'<div class="cell"><span class="score">'+L.runs+'/'+L.wickets+'</span><span class="ov">'+h(L.overs)+(L.maxOvers?' / '+L.maxOvers:'')+' ov</span></div>'
        +'<div class="cell bat">'+player(L.striker,true)+player(L.nonStriker,false)+'</div>'
        +(L.bowler&&L.bowler.name?'<div class="cell bowl"><span class="p"><b>'+h(L.bowler.name)+'</b><i>'+L.bowler.wickets+'-'+L.bowler.runs+' ('+h(L.bowler.overs)+')</i></span></div>':'')
        +'<div class="cell balls">'+(L.thisOver||[]).map(ball).join('')+'</div>';
      if(d.status==='completed'&&d.result) line=h(d.result);
      else if(L.target!=null){
        line='<span>Target <em>'+L.target+'</em>'+(L.revisedBy?' ('+h(L.revisedBy)+')':'')+'</span>';
        if(L.required!=null&&L.ballsRemaining!=null) line+='<span>Need <em>'+L.required+'</em> from '+L.ballsRemaining+' ball'+(L.ballsRemaining===1?'':'s')+'</span>';
        if(L.requiredRunRate!=null) line+='<span>RRR <em>'+L.requiredRunRate.toFixed(2)+'</em></span>';
      } else line='<span>CRR <em>'+(L.runRate||0).toFixed(2)+'</em></span>'+(L.bowlingTeam?'<span>v '+short(L.bowlingTeam)+'</span>':'');
      if(d.status==='break') line='<span>Innings break</span>'+line;
    }
    bar.innerHTML=html; bar.className='bar on';
    strip.innerHTML=line; strip.className='strip'+(line?' on':'');
  }
  var timer;
  function tick(){
    fetch('/matches/'+encodeURIComponent(cfg.id)+'/live-summary',{cache:'no-store'})
      .then(function(r){return r.ok?r.json():null})
      .then(function(d){if(d)render(d)})
      .catch(function(){})
      .then(function(){timer=setTimeout(tick,cfg.every)});
  }
  tick();
})();
`;

router.get('/:matchId', (req, res) => {
  const id = String(req.params.matchId || '');
  if (!ID.test(id)) return res.status(404).type('text/plain').send('Not found');
  const scale = Math.min(1.6, Math.max(0.6, Number(req.query.scale) || 1));
  const cls = [req.query.pos === 'top' ? 'top' : '', req.query.bg ? 'bg' : ''].filter(Boolean).join(' ');
  const nonce = crypto.randomBytes(16).toString('base64');
  // JSON inside <script type=application/json>: "<" escaped so nothing in it
  // can close the tag. The id is already constrained by ID above.
  const cfg = JSON.stringify({ id, every: 2000 }).replace(/</g, '\\u003c');
  res.set('Content-Type', 'text/html; charset=utf-8')
    .set('Cache-Control', 'public, max-age=300')
    .set('Content-Security-Policy',
      `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'`)
    .send(`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Score overlay · Local Legends</title><style>${CSS}</style></head>
<body class="${esc(cls)}" style="--s:${scale}">
<div class="safe"><div id="bar" class="bar"></div><div><div id="strip" class="strip"></div></div></div>
<script type="application/json" id="cfg">${cfg}</script>
<script nonce="${nonce}">${SCRIPT}</script>
</body></html>`);
});

export default router;
