import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseBallType, ballTypeForNewMatch } from '../src/lib/ballType.js';

test('tournament spellings map to the match spelling', () => {
  assert.equal(normaliseBallType('Leather'), 'leather');
  assert.equal(normaliseBallType('Tennis'), 'tennis');
  assert.equal(normaliseBallType(' tennis ball '), 'tennis');
  assert.equal(normaliseBallType('Box'), 'indoor');
  assert.equal(normaliseBallType('indoor'), 'indoor');
});

test('unknown or missing is null', () => {
  assert.equal(normaliseBallType('rubber'), null);
  assert.equal(normaliseBallType(undefined), null);
  assert.equal(normaliseBallType(''), null);
});

test('a new cricket match always gets a ball type; other sports none', () => {
  assert.equal(ballTypeForNewMatch('cricket', undefined), 'leather');
  assert.equal(ballTypeForNewMatch('cricket', 'Tennis'), 'tennis');
  assert.equal(ballTypeForNewMatch(undefined, 'indoor'), 'indoor');
  assert.equal(ballTypeForNewMatch('football', 'leather'), null);
});
