// Leaderboard locations: one place, one spelling.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanCity, cleanState, playerLocation, teamLocation, placeKey, accountCity, inferStates } from '../src/lib/location.js';

test('states fold to their standard spelling', () => {
  assert.equal(cleanState('Tamilnadu '), 'Tamil Nadu');
  assert.equal(cleanState('tamil  nadu'), 'Tamil Nadu');
  assert.equal(cleanState('TAMIL NADU'), 'Tamil Nadu');
  assert.equal(cleanState('Orissa'), 'Odisha');
  assert.equal(cleanState('  '), null);
  assert.equal(cleanState(null), null);
  // Not an Indian state: tidied, not invented.
  assert.equal(cleanState('new south wales'), 'New South Wales');
  assert.equal(cleanState('Ontario'), 'Ontario');
});

test('cities are tidied but never merged', () => {
  assert.equal(cleanCity(' chennai '), 'Chennai');
  assert.equal(cleanCity('CHENNAI'), 'Chennai');
  assert.equal(cleanCity('McLeod Ganj'), 'McLeod Ganj');
  assert.equal(cleanCity('Chennai Airport'), 'Chennai Airport');
  assert.equal(placeKey('Chennai'), placeKey(' chennai'));
});

test("a player's own location wins, field by field, over their team's", () => {
  const team = { city: 'Chennai', state: 'Tamil Nadu' };
  assert.deepEqual(playerLocation({ team }), { city: 'Chennai', state: 'Tamil Nadu' });
  assert.deepEqual(playerLocation({ user: { city: 'Madurai' }, team }), { city: 'Madurai', state: 'Tamil Nadu' });
  assert.deepEqual(playerLocation({ user: { city: '', state: 'Kerala' }, team }), { city: 'Chennai', state: 'Kerala' });
  assert.deepEqual(playerLocation({}), { city: null, state: null });
  assert.deepEqual(teamLocation({ city: 'mumbai', state: 'maharashtra' }), { city: 'Mumbai', state: 'Maharashtra' });
});

test("an account's district is its city — the pincode lookup's city is a post office", () => {
  assert.equal(accountCity({ city: 'Chennai Airport', district: 'Chennai' }), 'Chennai');
  assert.equal(accountCity({ city: 'Whitefield', district: 'Bengaluru Urban' }), 'Bengaluru');
  assert.equal(accountCity({ city: 'Andheri', district: 'Mumbai Suburban' }), 'Mumbai');
  assert.equal(accountCity({ city: 'Hoskote', district: 'Bangalore Rural' }), 'Bangalore Rural');
  assert.equal(accountCity({ city: 'Chennai', district: null }), 'Chennai');
  assert.deepEqual(
    playerLocation({ user: { city: 'Chennai Airport', district: 'Chennai', state: 'Tamil Nadu' }, team: { city: 'Mumbai' } }),
    { city: 'Chennai', state: 'Tamil Nadu' },
  );
});

test('a missing state is filled from the city only when the list agrees', () => {
  const out = inferStates([
    { city: 'Chennai', state: null },
    { city: 'Chennai', state: 'Tamil Nadu' },
    { city: 'Aurangabad', state: 'Bihar' },
    { city: 'Aurangabad', state: 'Maharashtra' },
    { city: 'Aurangabad', state: null },
    { city: 'Dublin', state: null },
    { city: null, state: null },
  ]);
  assert.deepEqual(out.map((l) => l.state), ['Tamil Nadu', 'Tamil Nadu', 'Bihar', 'Maharashtra', null, null, null]);
});

test('evidence votes without being returned', () => {
  const out = inferStates([{ city: 'Chennai', state: null }], [{ city: 'chennai', state: 'Tamil Nadu' }]);
  assert.deepEqual(out, [{ city: 'Chennai', state: 'Tamil Nadu' }]);
});
