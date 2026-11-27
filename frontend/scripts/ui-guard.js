#!/usr/bin/env node
// UI guard — keeps new code on the design system (docs/UI-UX-MODERNISATION-PLAN.md).
//
// Looks only at lines ADDED since the base (default: the last commit, so it
// covers what you're about to commit), in screens, components and sports. It
// does not judge old code — `npm run ux:audit` measures that.
//
//   npm run ui:guard                 vs HEAD (staged + unstaged changes)
//   npm run ui:guard -- --base main  vs a branch
//
// Flags:
//   colour      a raw '#hex' or rgb()/rgba() in a style — use a DS.* palette token
//   font-size   a raw fontSize — use <AppText variant=…> or tokens.type
//   off-grid    padding/margin/gap not on the 4pt grid (warning only)
//   icon-label  <IconButton …>, or a touchable holding only an Icon, without a label —
//               screen readers have nothing to read
//   no-role     a touchable with no accessibilityRole — screen readers don't say it's a
//               button. A sheet container or backdrop that only swallows taps sets
//               accessible={false} instead (warning only)
//
// A deliberate exception: end the line with `// ui-guard: allow (<why>)`.
//
// Moved code isn't new code: an added line identical (trimmed) to a line removed
// elsewhere in the same diff is skipped, so splitting a big file doesn't flag its
// old styles. Edit a moved line and it's judged like any other.
const { execSync } = require('child_process');
const path = require('path');

const args = process.argv.slice(2);
const base = args.includes('--base') ? args[args.indexOf('--base') + 1] : 'HEAD';
const ROOT = path.join(__dirname, '..');
const SCOPE = ['src/screens', 'src/components', 'src/sports'];
// Built on purpose with fixed colours: the camera UI and the burned-in video
// overlay, the cricket-ball art, and the primitives/theme that define tokens.
const EXEMPT = [/src\/components\/ui\//, /src\/theme\//, /GoLiveScreen\.js$/, /ScoreBarOverlay\.js$/, /components\/CricketBall\//];
const GRID = new Set([0, 1, 2, 4, 6, 8, 12, 16, 20, 24, 28, 32, 40, 48, 56, 64]);

let diff = '';
try {
  diff = execSync(`git diff --unified=0 ${base} -- ${SCOPE.join(' ')}`, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  // New, untracked files count too.
  const untracked = execSync(`git ls-files --others --exclude-standard -- ${SCOPE.join(' ')}`, { cwd: ROOT, encoding: 'utf8' })
    .split('\n').filter((f) => f.endsWith('.js'));
  for (const f of untracked) {
    const body = require('fs').readFileSync(path.join(ROOT, f), 'utf8');
    diff += `\n+++ b/${f}\n@@ -0,0 +1 @@\n${body.split('\n').map((l) => `+${l}`).join('\n')}`;
  }
} catch (e) {
  console.error(`ui-guard: couldn't diff against ${base}: ${e.message}`);
  process.exit(2);
}

// Lines removed anywhere in the diff, counted, so a move can be told from new code.
const removed = new Map();
for (const raw of diff.split('\n')) {
  if (!raw.startsWith('-') || raw.startsWith('---')) continue;
  const t = raw.slice(1).trim();
  if (t) removed.set(t, (removed.get(t) || 0) + 1);
}
const isMoved = (text) => {
  const t = text.trim(); const n = removed.get(t);
  if (!t || !n) return false;
  removed.set(t, n - 1);
  return true;
};

const problems = [];
let file = null, lineNo = 0, added = [];
const addedLines = {};   // file → Set of added line numbers (for the touchable check below)

// An icon-only touchable (an Icon inside, no text) with no accessibilityLabel:
// a screen reader says "button" and nothing else. Brace-aware, so an
// onPress={() => …} doesn't end the tag early.
const TOUCHABLES = ['TouchableOpacity', 'Pressable', 'TouchableWithoutFeedback', 'TouchableHighlight', 'AnimatedPressable'];
function tagEnd(src, i) {
  let depth = 0, q = null;
  for (let j = i; j < src.length; j++) {
    const c = src[j];
    if (q) { if (c === q && src[j - 1] !== '\\') q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') depth++; else if (c === '}') depth--;
    else if (c === '>' && depth === 0) return j;
  }
  return -1;
}
function rolelessTouchables(src) {
  const hits = [];
  for (const tag of TOUCHABLES) {
    const re = new RegExp(`<${tag}\\b`, 'g'); let m;
    while ((m = re.exec(src))) {
      const end = tagEnd(src, m.index); if (end < 0) continue;
      const attrs = src.slice(m.index, end + 1);
      if (/accessibilityRole|accessible=\{false\}|role=|ui-guard:\s*allow/.test(attrs)) continue;
      hits.push({ n: src.slice(0, m.index).split('\n').length, text: attrs.split('\n')[0] });
    }
  }
  return hits;
}
function unlabelledTouchables(src) {
  const hits = [];
  for (const tag of TOUCHABLES) {
    const re = new RegExp(`<${tag}\\b`, 'g'); let m;
    while ((m = re.exec(src))) {
      const end = tagEnd(src, m.index); if (end < 0) continue;
      const attrs = src.slice(m.index, end + 1);
      if (attrs.endsWith('/>')) continue;
      const close = src.indexOf(`</${tag}>`, end); if (close < 0) continue;
      const body = src.slice(end + 1, close);
      if (/accessibilityLabel|aria-label|accessible=\{false\}|ui-guard:\s*allow/.test(attrs)) continue;
      if (!/<(Icon|AnimatedIcon|SportIcon)\b/.test(body)) continue;
      if (/<(Text|AppText|Animated\.Text|CountingText|TextInput)\b/.test(body)) continue;
      hits.push({ n: src.slice(0, m.index).split('\n').length, text: attrs.split('\n')[0] });
    }
  }
  return hits;
}
const flush = () => {
  if (!file || EXEMPT.some((re) => re.test(file))) { added = []; return; }
  addedLines[file] = new Set(added.map((x) => x.n));
  added.forEach(({ n, text }, i) => {
    if (/ui-guard:\s*allow/.test(text) || /^\s*(\/\/|\*)/.test(text)) return;
    if (/(color|Color|backgroundColor|borderColor|tintColor|shadowColor)\s*[:=]\s*\{?\s*['"](#[0-9a-fA-F]{3,8}|rgba?\()/.test(text)) {
      problems.push({ file, n, kind: 'colour', level: 'error', text });
    }
    if (/fontSize:\s*\d/.test(text)) problems.push({ file, n, kind: 'font-size', level: 'error', text });
    for (const m of text.matchAll(/\b(padding|margin)(Horizontal|Vertical|Top|Bottom|Left|Right)?:\s*(\d+(?:\.\d+)?)|\bgap:\s*(\d+(?:\.\d+)?)/g)) {
      const v = Number(m[3] ?? m[4]);
      if (!GRID.has(v)) problems.push({ file, n, kind: 'off-grid', level: 'warn', text });
    }
    if (/<IconButton\b/.test(text)) {
      const element = added.slice(i, i + 8).map((a) => a.text).join(' ');
      const close = element.indexOf('/>');
      if (!/\blabel=/.test(close >= 0 ? element.slice(0, close) : element)) problems.push({ file, n, kind: 'icon-label', level: 'error', text });
    }
  });
  added = [];
};

for (const raw of diff.split('\n')) {
  if (raw.startsWith('+++ ')) { flush(); file = raw.replace(/^\+\+\+ b\//, ''); continue; }
  const hunk = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
  if (hunk) { lineNo = Number(hunk[1]); continue; }
  if (raw.startsWith('+') && !raw.startsWith('+++')) {
    if (!isMoved(raw.slice(1))) added.push({ n: lineNo, text: raw.slice(1) });
    lineNo++;
  }
}
flush();

for (const [f, lines] of Object.entries(addedLines)) {
  let src = '';
  try { src = require('fs').readFileSync(path.join(ROOT, f.replace(/^frontend\//, '')), 'utf8'); } catch (e) { continue; }
  for (const h of unlabelledTouchables(src)) {
    if (lines.has(h.n)) problems.push({ file: f, n: h.n, kind: 'icon-label', level: 'error', text: h.text });
  }
  for (const h of rolelessTouchables(src)) {
    if (lines.has(h.n)) problems.push({ file: f, n: h.n, kind: 'no-role', level: 'warn', text: h.text });
  }
}

const errors = problems.filter((p) => p.level === 'error');
const warns = problems.filter((p) => p.level === 'warn');
for (const p of [...errors, ...warns]) {
  console.log(`${p.level === 'error' ? 'error' : 'warn '}  ${p.kind.padEnd(10)} ${p.file}:${p.n}  ${p.text.trim().slice(0, 110)}`);
}
console.log(problems.length
  ? `\nui-guard: ${errors.length} error(s), ${warns.length} warning(s) in lines added since ${base}. Use tokens / AppText / DS.*, or end the line with "// ui-guard: allow (<why>)".`
  : `ui-guard: clean — no new raw colours, font sizes or unlabelled icon buttons since ${base}.`);
process.exit(errors.length ? 1 : 0);
