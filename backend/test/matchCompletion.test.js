import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimCompletion } from '../src/lib/matchCompletion.js';

// A stand-in for prisma.match with updateMany's real contract: count of rows
// that matched the filter, applied atomically per call.
function fakeDb(rows) {
  return {
    match: {
      async updateMany({ where, data }) {
        const r = rows[where.id];
        if (!r || r.status === where.NOT.status) return { count: 0 };
        Object.assign(r, data);
        return { count: 1 };
      },
    },
  };
}

test('the first completion claims it, a repeat does not', async () => {
  const db = fakeDb({ m1: { status: 'live' } });
  assert.equal(await claimCompletion(db, 'm1'), true);
  assert.equal(await claimCompletion(db, 'm1'), false);
});

test('two requests racing: exactly one wins', async () => {
  const db = fakeDb({ m1: { status: 'live' } });
  const results = await Promise.all([claimCompletion(db, 'm1'), claimCompletion(db, 'm1')]);
  assert.deepEqual(results.sort(), [false, true]);
});

test('an already-completed match is never claimed', async () => {
  const db = fakeDb({ m1: { status: 'completed' } });
  assert.equal(await claimCompletion(db, 'm1'), false);
});

test('a match that does not exist is not claimed', async () => {
  assert.equal(await claimCompletion(fakeDb({}), 'nope'), false);
});
