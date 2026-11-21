// Razorpay — Route payouts to organisers and ground owners.
//
// Money for a tournament entry fee or a ground booking is not Local Legends'
// money: it belongs to the organiser or the ground owner. Razorpay Route does
// that properly — the payer pays through the platform's Razorpay account and
// Razorpay transfers the payee's share to the payee's own LINKED ACCOUNT, so
// the platform never holds or forwards the funds itself.
//
// Plain fetch with Basic auth, no SDK: three endpoints don't need a dependency.
// Keys come from the environment (RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET; test-
// mode keys in development). Nothing here ever logs them.
import crypto from 'crypto';

const BASE = 'https://api.razorpay.com';

export const razorpayConfigured = () => !!(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);

async function call(method, path, body) {
  if (!razorpayConfigured()) {
    const e = new Error('Payments are not set up on this server yet.');
    e.status = 503;
    throw e;
  }
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    // Razorpay explains itself in error.description; pass that on, it's written
    // for people ("The vpa is invalid").
    const e = new Error(json?.error?.description || `Razorpay error ${res.status}`);
    e.status = res.status >= 500 ? 502 : 400;
    e.razorpay = json?.error;
    throw e;
  }
  return json;
}

/**
 * Create an individual's Route linked account that settles to their UPI ID —
 * the composite API, account + settlement destination in one atomic call.
 * `reference` makes it idempotent per user.
 */
export function createLinkedAccount({ reference, name, email, phone, vpa }) {
  return call('POST', '/v2/accounts', {
    type: 'route',
    tnc_accepted: true,
    reference_id: reference,
    legal_business_name: name,
    business_type: 'individual',
    email,
    phone,
    settlement_accounts: [{
      method: 'upi',
      upi: { vpa, beneficiary_name: name, currency: 'INR', is_default: true },
    }],
  });
}

export const fetchLinkedAccount = (id) => call('GET', `/v2/accounts/${encodeURIComponent(id)}`);

/**
 * A Payment Link whose order carries the Route transfer, so the payee's share
 * moves to their linked account the moment the payer pays — no second call.
 * Amounts in paise; INR only (Route's rule); no partial payments (also Route's).
 */
export function createPaymentLink({ amountPaise, transferPaise, account, description, reference, customer, callbackUrl, notes }) {
  return call('POST', '/v1/payment_links', {
    amount: amountPaise,
    currency: 'INR',
    accept_partial: false,
    reference_id: reference,
    description,
    customer,
    notify: { sms: false, email: false },
    reminder_enable: false,
    notes,
    callback_url: callbackUrl,
    callback_method: 'get',
    options: {
      order: {
        transfers: [{
          account, amount: transferPaise, currency: 'INR',
          notes, linked_account_notes: Object.keys(notes || {}).slice(0, 3),
        }],
      },
    },
  });
}

export const fetchPaymentLink = (id) => call('GET', `/v1/payment_links/${encodeURIComponent(id)}`);
export const cancelPaymentLink = (id) => call('POST', `/v1/payment_links/${encodeURIComponent(id)}/cancel`);

const hmac = (secret, payload) => crypto.createHmac('sha256', secret).update(payload).digest('hex');
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

/** Webhook body signature (X-Razorpay-Signature), keyed by RAZORPAY_WEBHOOK_SECRET. */
export function verifyWebhook(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !rawBody) return false;
  return safeEqual(hmac(secret, rawBody), signature);
}

/** The redirect back from a paid link: plink_id|reference_id|status|payment_id, keyed by the key secret. */
export function verifyLinkCallback({ linkId, reference, status, paymentId, signature }) {
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return false;
  return safeEqual(hmac(secret, `${linkId}|${reference}|${status}|${paymentId}`), signature);
}

/**
 * Split a payment: what the payer pays, and what the payee receives after
 * Razorpay's fee (charged to the platform account, so it has to come out of
 * the transfer) and any platform commission. Both rates are env-configurable.
 */
export const feePercent = () =>
  Number(process.env.RAZORPAY_FEE_PERCENT ?? 2.36) + Number(process.env.PLATFORM_FEE_PERCENT ?? 0);

export function splitAmount(rupees) {
  const amountPaise = Math.round(Number(rupees) * 100);
  const transferPaise = Math.max(0, Math.floor(amountPaise * (1 - feePercent() / 100)));
  return { amountPaise, transferPaise };
}

/** Hours in a slot label like "Morning (6AM - 10AM)"; the named
 * slots the app offers (morning/afternoon/evening) are 4 hours each. */
export function slotHours(slot) {
  const m = String(slot || '').match(/(\d{1,2})\s*(AM|PM)\s*-\s*(\d{1,2})\s*(AM|PM)/i);
  if (m) {
    const h = (n, ap) => (Number(n) % 12) + (/pm/i.test(ap) ? 12 : 0);
    const d = h(m[3], m[4]) - h(m[1], m[2]);
    if (d !== 0) return d > 0 ? d : d + 24;   // 10PM - 12AM wraps past midnight
  }
  return 4;
}
