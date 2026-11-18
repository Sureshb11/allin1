// npm run dev:test — the API on :4000 against a TEST database, not production.
//
// `npm run dev` reads backend/.env, which points at the live Neon database, so
// anything you tap in a dev build writes to real users' data. This runs the same
// server against a Neon *branch* (an instant copy of the database) instead.
//
// Setup, once:
//   1. Neon console → your project → Branches → Create branch (from main).
//   2. Copy the branch's POOLED connection string (host contains "-pooler").
//   3. Put it in backend/.env.test:   TEST_DATABASE_URL=postgresql://…
//      (.env.* is git-ignored.) Optionally TEST_DATABASE_URL_UNPOOLED=… too;
//      otherwise it's derived by dropping "-pooler" from the host.
//   4. In frontend/src/config/apiConfig.js set DEV_USES_LOCAL_BACKEND = true.
//
// Safety:
//   - Refuses to start if the test database is the same server as .env's.
//   - Overrides EVERY database variable — Prisma connects through
//     POSTGRES_PRISMA_URL / POSTGRES_URL_NON_POOLING, not DATABASE_URL, so
//     swapping DATABASE_URL alone would still have written to production.
//   - Turns device push OFF: the copy holds real users' push tokens, and a test
//     comment or follow would otherwise buzz real people's phones.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fail = (msg) => { console.error(`\n[dev:test] ${msg}\n`); process.exit(1); };
const read = (f) => (fs.existsSync(path.join(root, f)) ? dotenv.parse(fs.readFileSync(path.join(root, f))) : null);
const hostOf = (u) => { try { return new URL(u).host; } catch { return ''; } };

const test = read('.env.test');
if (!test) fail('backend/.env.test is missing. See the setup steps at the top of scripts/dev-test.js.');
const pooled = test.TEST_DATABASE_URL;
if (!pooled || !hostOf(pooled)) fail('TEST_DATABASE_URL in backend/.env.test is missing or not a URL.');
let direct = test.TEST_DATABASE_URL_UNPOOLED;
if (!direct) { const u = new URL(pooled); u.host = u.host.replace('-pooler', ''); direct = u.toString(); }

const live = read('.env') || {};
const liveHosts = ['POSTGRES_PRISMA_URL', 'POSTGRES_URL_NON_POOLING', 'DATABASE_URL', 'DATABASE_URL_UNPOOLED']
  .map((k) => hostOf(live[k] || '')).filter(Boolean)
  .map((h) => h.replace('-pooler', ''));
if (liveHosts.includes(hostOf(pooled).replace('-pooler', '')) || liveHosts.includes(hostOf(direct).replace('-pooler', ''))) {
  fail('TEST_DATABASE_URL points at the same database server as backend/.env (production). Use a Neon branch.');
}

// Set before src/index.js runs `import 'dotenv/config'`, which never overwrites
// a variable that's already set — so .env still supplies JWT_SECRET etc., but
// not the database or push credentials.
Object.assign(process.env, {
  POSTGRES_PRISMA_URL: pooled,
  POSTGRES_URL: pooled,
  DATABASE_URL: pooled,
  POSTGRES_URL_NON_POOLING: direct,
  DATABASE_URL_UNPOOLED: direct,
  POSTGRES_URL_NO_SSL: '',
  PGHOST: '', PGHOST_UNPOOLED: '', PGUSER: '', PGDATABASE: '', PGPASSWORD: '',
  POSTGRES_HOST: '', POSTGRES_USER: '', POSTGRES_PASSWORD: '', POSTGRES_DATABASE: '',
  FIREBASE_SERVICE_ACCOUNT: '',
  GOOGLE_APPLICATION_CREDENTIALS: '',
  LL_TEST_DATABASE: '1',
});

console.log(`[dev:test] TEST database ${hostOf(pooled)} — production untouched, device push off.`);
await import('../src/index.js');
