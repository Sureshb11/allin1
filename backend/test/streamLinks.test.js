import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanStreamUrl, streamKind } from '../src/lib/streamLinks.js';

test('cleanStreamUrl keeps https links and fixes bare ones', () => {
  assert.equal(cleanStreamUrl('https://www.youtube.com/live/abc123?si=x'), 'https://www.youtube.com/live/abc123?si=x');
  assert.equal(cleanStreamUrl('  youtu.be/abc123 '), 'https://youtu.be/abc123');
  assert.equal(cleanStreamUrl(''), null);
  assert.equal(cleanStreamUrl(null), null);
  assert.equal(cleanStreamUrl('https://user:pw@example.com/x'), 'https://example.com/x');
});

test('cleanStreamUrl refuses anything that isn’t https', () => {
  assert.throws(() => cleanStreamUrl('javascript:alert(1)'), /https/);
  assert.throws(() => cleanStreamUrl('http://youtube.com/live/x'), /https/);
  assert.throws(() => cleanStreamUrl('not a link'), /link/);
  assert.throws(() => cleanStreamUrl(`https://a.com/${'x'.repeat(600)}`), /too long/);
});

test('streamKind names the common platforms', () => {
  assert.equal(streamKind('https://www.youtube.com/watch?v=abc'), 'youtube');
  assert.equal(streamKind('https://youtu.be/abc'), 'youtube');
  assert.equal(streamKind('https://m.facebook.com/x/videos/1'), 'facebook');
  assert.equal(streamKind('https://fb.watch/abc'), 'facebook');
  assert.equal(streamKind('https://www.instagram.com/x/live'), 'instagram');
  assert.equal(streamKind('https://club.example.com/live'), 'other');
});
