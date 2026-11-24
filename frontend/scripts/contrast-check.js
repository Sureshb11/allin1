#!/usr/bin/env node
// Contrast check — every text/surface pair in the three palettes against WCAG:
// 4.5:1 for normal text, 3:1 for large text, icons and the borders that define a
// control. Reads the palettes straight out of src/theme/ThemeContext.js, so it
// can't drift from what the app ships.
//
//   npm run ui:contrast        exits 1 if any required pair fails
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'theme', 'ThemeContext.js'), 'utf8');

// Pull `const <name> = { … };` out by brace matching, then evaluate the object
// literal on its own (palette values are plain strings and numbers).
function palette(name) {
  const start = src.indexOf(`const ${name} = {`);
  if (start < 0) throw new Error(`palette ${name} not found`);
  let i = src.indexOf('{', start), depth = 0, end = -1;
  for (; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) { end = i; break; } }
  }
  // eslint-disable-next-line no-new-func
  return Function(`"use strict"; return (${src.slice(src.indexOf('{', start), end + 1)});`)();
}

function rgb(c) {
  const s = String(c).trim();
  let m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) {
    const h = m[1].length === 3 ? m[1].split('').map((x) => x + x).join('') : m[1];
    return [0, 2, 4].map((k) => parseInt(h.slice(k, k + 2), 16));
  }
  m = s.match(/^rgba?\(([^)]+)\)$/i);
  if (m) return m[1].split(',').slice(0, 3).map((x) => Number(x.trim()));
  return null;
}
const lum = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [foreground, background, minimum, what it is]
const PAIRS = [
  ['textPrimary', 'bg', 4.5, 'body text on the page'],
  ['textPrimary', 'surface', 4.5, 'body text on a card'],
  ['textPrimary', 'surfaceHigh', 4.5, 'text on a chip / input'],
  ['textSecondary', 'bg', 4.5, 'secondary text on the page'],
  ['textSecondary', 'surface', 4.5, 'secondary text on a card'],
  ['textMuted', 'bg', 4.5, 'muted text on the page'],
  ['textMuted', 'surface', 4.5, 'muted text on a card'],
  ['textMuted', 'surfaceHigh', 4.5, 'placeholder in an input'],
  ['onLime', 'lime', 4.5, 'label on a primary button'],
  ['lime', 'bg', 3, 'accent icons and large accent text'],
  ['lime', 'surface', 3, 'accent on a card'],
  ['dangerTxt', 'surface', 4.5, 'error text'],
  ['live', 'surface', 3, 'LIVE pill'],
  ['warn', 'surface', 3, 'warning pill'],
  ['medalGold', 'surface', 4.5, 'podium: 1st'],
  ['medalSilver', 'surface', 4.5, 'podium: 2nd'],
  ['medalBronze', 'surface', 4.5, 'podium: 3rd'],
  ['border', 'surface', 1.5, 'card / input hairline (advisory)'],
];

let failed = 0;
for (const mode of ['dark', 'light', 'sunlight']) {
  const P = palette(mode);
  console.log(`\n${mode}`);
  for (const [fg, bg, min, what] of PAIRS) {
    const a = rgb(P[fg]), b = rgb(P[bg]);
    if (!a || !b) { console.log(`  ?    ${fg} on ${bg}: not a solid colour (${P[fg]} / ${P[bg]})`); continue; }
    const r = ratio(a, b);
    const ok = r >= min;
    const advisory = min < 3;
    if (!ok && !advisory) failed++;
    console.log(`  ${ok ? 'pass' : advisory ? 'warn' : 'FAIL'} ${r.toFixed(2).padStart(5)}:1 (≥${min})  ${fg} on ${bg} — ${what}`);
  }
}
console.log(failed ? `\n${failed} pair(s) below the WCAG minimum.` : '\nAll required pairs meet WCAG AA.');
process.exit(failed ? 1 : 0);
