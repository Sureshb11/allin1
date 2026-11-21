// Razorpay helpers that don't touch the network: the fee split, slot pricing,
// and both signature checks (callback redirect + webhook).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'crypto';
import { splitAmount, slotHours, verifyLinkCallback, verifyWebhook } from '../src/lib/razorpay.js';

test('splitAmount takes Razorpay’s fee (and any platform cut) out of the transfer', () => {
  delete process.env.RAZORPAY_FEE_PERCENT; delete process.env.PLATFORM_FEE_PERCENT;
  assert.deepEqual(splitAmount(500), { amountPaise: 50000, transferPaise: 48820 });
  process.env.PLATFORM_FEE_PERCENT = '5';
  assert.deepEqual(splitAmount(500), { amountPaise: 50000, transferPaise: 46320 });
  process.env.RAZORPAY_FEE_PERCENT = '0'; process.env.PLATFORM_FEE_PERCENT = '0';
  assert.deepEqual(splitAmount(99.5), { amountPaise: 9950, transferPaise: 9950 });
  delete process.env.RAZORPAY_FEE_PERCENT; delete process.env.PLATFORM_FEE_PERCENT;
});

test('slotHours reads the slot labels the app sends', () => {
  assert.equal(slotHours('Morning (6AM - 10AM)'), 4);
  assert.equal(slotHours('Afternoon (11AM - 3PM)'), 4);
  assert.equal(slotHours('6PM - 9PM'), 3);
  assert.equal(slotHours('10PM - 12AM'), 2);
  assert.equal(slotHours('evening'), 4);
  assert.equal(slotHours(undefined), 4);
});

test('payment-link callback signature', () => {
  process.env.RAZORPAY_KEY_SECRET = 'test_secret';
  const args = { linkId: 'plink_1', reference: 'ref_1', status: 'paid', paymentId: 'pay_1' };
  const signature = crypto.createHmac('sha256', 'test_secret').update('plink_1|ref_1|paid|pay_1').digest('hex');
  assert.equal(verifyLinkCallback({ ...args, signature }), true);
  assert.equal(verifyLinkCallback({ ...args, status: 'cancelled', signature }), false);
  assert.equal(verifyLinkCallback({ ...args, signature: 'nope' }), false);
  delete process.env.RAZORPAY_KEY_SECRET;
  assert.equal(verifyLinkCallback({ ...args, signature }), false);
});

test('webhook signature', () => {
  process.env.RAZORPAY_WEBHOOK_SECRET = 'whsec';
  const body = JSON.stringify({ event: 'payment_link.paid' });
  const sig = crypto.createHmac('sha256', 'whsec').update(body).digest('hex');
  assert.equal(verifyWebhook(body, sig), true);
  assert.equal(verifyWebhook(body + ' ', sig), false);
  assert.equal(verifyWebhook(undefined, sig), false);
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
  assert.equal(verifyWebhook(body, sig), false);
});
