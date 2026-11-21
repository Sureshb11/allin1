// Paying through a Razorpay Payment Link.
//
// The link opens in the browser (UPI apps, cards, netbanking — Razorpay's own
// checkout, no native SDK). When the payer comes back to the app, by the
// "Back to Local Legends" button or by switching apps, ask the server — it
// re-reads the link from Razorpay, so the answer doesn't depend on the
// redirect having worked.
import { AppState, Linking } from 'react-native';
import legendsApi from '../services/LegendsApi';
import { showToast } from '../components/Toast';

/**
 * `start` is a LegendsApi call returning { success, data: { payment, url } }.
 * Resolves { status: 'paid' | 'pending' | 'error', payment?, error? }.
 */
export async function payThroughLink(start) {
  const res = await start();
  if (!res.success) return { status: 'error', error: res.error };
  const { payment, url } = res.data || {};
  if (!url) return { status: res.data?.confirmed || payment?.status === 'paid' ? 'paid' : 'error', payment, error: res.data?.error };

  return new Promise((resolve) => {
    let left = false;
    const sub = AppState.addEventListener('change', async (state) => {
      if (state !== 'active') { left = true; return; }
      if (!left) return;
      sub.remove();
      const r = await legendsApi.getPayment(payment.id);
      const p = r.success ? r.data : payment;
      resolve({ status: p?.status === 'paid' ? 'paid' : 'pending', payment: p });
    });
    Linking.openURL(url).catch(() => {
      sub.remove();
      resolve({ status: 'error', error: 'Couldn’t open the payment page.' });
    });
  });
}

/** Re-check a payment the user may have finished outside the app. */
export async function checkPayment(id) {
  const r = await legendsApi.getPayment(id);
  return r.success ? r.data : null;
}

/** What a payee receives, in words, from the server's combined fee %. */
export function splitNote(feePercent) {
  const pct = Number(feePercent);
  if (!(pct > 0)) return 'You receive the full amount the payer pays.';
  return `You receive the amount paid less ${+pct.toFixed(2)}% — Razorpay’s processing fee${pct > 2.36 ? ' and the platform fee' : ''} — so a ₹500 fee pays you ₹${(500 * (1 - pct / 100)).toFixed(2)}.`;
}

/** The toast after paying for a ground booking (shared by both booking screens). */
export function announceBookingPayment(r) {
  if (r.status === 'paid') showToast('Paid — the slot is yours.', 'success', 3400, { title: 'Booking confirmed' });
  else if (r.status === 'pending') showToast('Booking saved, but not paid yet. It’s confirmed once payment goes through.', 'info', 4200);
  else showToast(r.error || 'Booking saved, but the payment couldn’t start.', 'error', 4200);
}
