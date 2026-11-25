#!/usr/bin/env node
// UI/UX audit — measures every screen against the targets in
// docs/UI-UX-MODERNISATION-PLAN.md, so progress is a number rather than a
// feeling. Read-only: it scans source text and prints a report.
//
//   npm run ux:audit            summary + per-screen table
//   npm run ux:audit -- --json  machine-readable rows
//
// The counts are heuristics over source text (regexes, not an AST): treat a
// screen's row as "where to look", and the app-wide totals as the trend line.
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
  const p = path.join(dir, d.name);
  return d.isDirectory() ? walk(p) : (p.endsWith('.js') ? [p] : []);
});
const count = (re, s) => (s.match(re) || []).length;

const screens = [
  ...walk(path.join(SRC, 'screens')),
  ...walk(path.join(SRC, 'sports')).filter((f) => f.includes(`${path.sep}screens${path.sep}`)),
].sort();
const everything = [...screens, ...walk(path.join(SRC, 'components'))];

const rows = screens.map((file) => {
  const s = fs.readFileSync(file, 'utf8');
  const sizes = [...s.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
  return {
    screen: path.relative(SRC, file).replace(/^screens\//, '').replace(/\.js$/, ''),
    lines: s.split('\n').length,
    hex: count(/['"]#[0-9a-fA-F]{3,8}['"]/g, s),          // colours outside the theme
    fontSizes: new Set(sizes).size,
    tinyText: sizes.filter((n) => n < 11).length,          // below the 11pt floor
    spinners: count(/<ActivityIndicator\b/g, s),
    skeleton: /Skeleton|Shimmer/.test(s),
    usesUi: /components\/ui['\/]/.test(s),
    emptyState: /EmptyState/.test(s),
    refresh: /RefreshControl|onRefresh/.test(s),
    inputs: count(/<TextInput\b/g, s),
    // Inputs the keyboard can cover — a search box pinned at the top can't.
    formInputs: [...s.matchAll(/<TextInput\b[\s\S]{0,600}?\/?>/g)].filter((m) => !/placeholder=\{?["'`][^"'`]*(search|find)/i.test(m[0])).length,
    keyboard: /KeyboardAvoidingView|KeyboardSafe|KeyboardAware|BottomSheetTextInput|useSheetAwareInput|<FormScreen\b/.test(s),
    alerts: count(/Alert\.alert\(/g, s),
    tappables: count(/<(TouchableOpacity|Pressable|TouchableHighlight|TouchableWithoutFeedback)\b/g, s),
    a11yLabels: count(/accessibilityLabel=/g, s),
    motion: /react-native-reanimated|Animated\./.test(s),
    haptics: /haptic/i.test(s),
    header: /ScreenHeader|headerTitle/.test(s),
  };
});

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify(rows, null, 2));
  process.exit(0);
}

// The distinct-size and -radius counts skip the pixel-exact art the UI guard
// also exempts (the burned-in score bar, the ball art, the camera UI) plus the
// dev-only Ball Lab: those are drawn to exact pixels on purpose. They're counted
// on their own line below so nothing is hidden.
const ART = [/ScoreBarOverlay\.js$/, /components[\\/]CricketBall[\\/]/, /GoLiveScreen\.js$/, /BallLabScreen\.js$/];
const isArt = (f) => ART.some((re) => re.test(f));
const all = everything.filter((f) => !isArt(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const art = everything.filter(isArt).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const allSizes = new Set([...all.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g)].map((m) => m[1]));
const radii = new Set([...all.matchAll(/borderRadius:\s*(\d+)/g)].map((m) => m[1]));
const artSizes = new Set([...art.matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g)].map((m) => m[1]));
const artRadii = new Set([...art.matchAll(/borderRadius:\s*(\d+)/g)].map((m) => m[1]));
const sum = (k) => rows.reduce((n, r) => n + (typeof r[k] === 'number' ? r[k] : r[k] ? 1 : 0), 0);
const n = rows.length;
const kbGaps = rows.filter((r) => r.formInputs > 0 && !r.keyboard).map((r) => r.screen);

console.log(`UI/UX audit — ${n} screens (targets in docs/UI-UX-MODERNISATION-PLAN.md)\n`);
const line = (label, value, target) => console.log(`  ${label.padEnd(44)} ${String(value).padStart(6)}   target ${target}`);
line('distinct font sizes (screens + components)', allSizes.size, '≤ 12');
line('text below 11pt (screens)', sum('tinyText'), '0');
line('distinct corner radii (screens + components)', radii.size, '≤ 8');
line('  pixel-exact art, exempt (sizes / radii)', `${artSizes.size} / ${artRadii.size}`, 'n/a');
const artScreen = (r) => /^(GoLiveScreen|BallLabScreen)$/.test(r.screen);
const hexOf = (pred) => rows.filter(pred).reduce((t, r) => t + r.hex, 0);
line('hard-coded colours in screens', hexOf((r) => !artScreen(r)), '≤ 20, documented');
line('  camera UI + Ball Lab, exempt', hexOf(artScreen), 'n/a');
line('text on the type scale (AppText / type.*)', count(/<AppText\b|\btype\.\w+|Typography\./g, all), 'every text');
line('screens using components/ui', rows.filter((r) => r.usesUi).length + `/${n}`, 'all, screen by screen');
line('spinners in screens', sum('spinners'), 'lists use skeletons');
line('screens with an EmptyState', `${sum('emptyState')}/${n}`, 'every list screen');
line('screens with pull-to-refresh', `${sum('refresh')}/${n}`, 'every list screen');
line('raw inputs without keyboard handling', kbGaps.length, '0');
line('accessibility labels / tappables', `${sum('a11yLabels')}/${sum('tappables')}`, 'every icon-only control');
// Icon-only touchables (an Icon, no text) with no accessibilityLabel — the ones
// a screen reader announces as just "button". Same check ui:guard runs on new lines.
const iconOnlyUnlabelled = (() => {
  const fs2 = require('fs'), path2 = require('path');
  const files = [];
  (function walk(d) { for (const f of fs2.readdirSync(d)) { const q = path2.join(d, f); if (fs2.statSync(q).isDirectory()) walk(q); else if (q.endsWith('.js') && !/components\/ui\//.test(q)) files.push(q); } })(path2.join(__dirname, '..', 'src'));
  const tagEnd = (src, i) => { let depth = 0, qt = null; for (let j = i; j < src.length; j++) { const c = src[j]; if (qt) { if (c === qt && src[j - 1] !== '\\') qt = null; continue; } if (c === '"' || c === "'" || c === '`') { qt = c; continue; } if (c === '{') depth++; else if (c === '}') depth--; else if (c === '>' && depth === 0) return j; } return -1; };
  let n = 0;
  for (const f of files) {
    const src = fs2.readFileSync(f, 'utf8');
    for (const tag of ['TouchableOpacity', 'Pressable', 'TouchableWithoutFeedback', 'TouchableHighlight', 'AnimatedPressable']) {
      const re = new RegExp(`<${tag}\\b`, 'g'); let m;
      while ((m = re.exec(src))) {
        const end = tagEnd(src, m.index); if (end < 0) continue;
        const attrs = src.slice(m.index, end + 1); if (attrs.endsWith('/>')) continue;
        const close = src.indexOf(`</${tag}>`, end); if (close < 0) continue;
        const body = src.slice(end + 1, close);
        if (/accessibilityLabel|aria-label|accessible=\{false\}/.test(attrs)) continue;
        if (!/<(Icon|AnimatedIcon|SportIcon)\b/.test(body)) continue;
        if (/<(Text|AppText|Animated\.Text|CountingText|TextInput)\b/.test(body)) continue;
        n++;
      }
    }
  }
  return n;
})();
line('icon-only buttons without a label', iconOnlyUnlabelled, '0');
line('text-scaling caps (maxFontSizeMultiplier)', count(/maxFontSizeMultiplier/g, all), 'dense screens');
if (kbGaps.length) console.log(`\n  keyboard gaps: ${kbGaps.join(', ')}`);

console.log(`\n  ${'screen'.padEnd(34)} lines  hex sizes tiny spin skel empty kbd alerts a11y/tap`);
for (const r of [...rows].sort((a, b) => b.lines - a.lines)) {
  const yn = (v) => (v ? 'Y' : '-');
  console.log(`  ${r.screen.slice(0, 34).padEnd(34)} ${String(r.lines).padStart(5)} ${String(r.hex).padStart(4)} ${String(r.fontSizes).padStart(5)} ${String(r.tinyText).padStart(4)} ${String(r.spinners).padStart(4)} ${yn(r.skeleton).padStart(4)} ${yn(r.emptyState).padStart(5)} ${(r.formInputs ? yn(r.keyboard) : ' ').padStart(3)} ${String(r.alerts).padStart(6)} ${`${r.a11yLabels}/${r.tappables}`.padStart(8)}`);
}
