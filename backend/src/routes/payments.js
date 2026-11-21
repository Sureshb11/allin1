// Payments — tournament entry fees and ground bookings, paid through Razorpay
// Route to the organiser or ground owner (see lib/razorpay.js for why Route).
//
//   GET  /payments/payout-account          my linked account, if any
//   POST /payments/payout-account          set one up: { name, email, phone, vpa }
//   POST /payments/tournament-entry        { tournamentId, teamId } → { payment, url }
//   POST /payments/ground-booking          { bookingId } → { payment, url }
//   GET  /payments/:id                     refresh from Razorpay → { payment }
//   GET  /payments/tournament/:id          who has paid, for the organiser
//   GET  /payments/return                  Razorpay's redirect after paying (HTML)
//   POST /payments/razorpay/webhook        payment_link.paid (signature-checked)
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { authMiddleware } from '../lib/auth.js';
import { isTeamAdmin } from '../lib/teamAuth.js';
import {
  razorpayConfigured, createLinkedAccount, fetchLinkedAccount, createPaymentLink, fetchPaymentLink,
  verifyWebhook, verifyLinkCallback, splitAmount, slotHours, feePercent,
} from '../lib/razorpay.js';
import { esc, layout } from '../lib/sharePage.js';
import { groundOwnerId } from '../lib/groundOwner.js';
import { notifyUsers, safeNotify } from '../lib/notify.js';

const router = Router();

const fail = (res, e) => res.status(e.status || 400).json({ error: e.name === 'ZodError' ? (e.errors?.[0]?.message || 'Check the details') : e.message });
const maskVpa = (vpa) => { const [u, h] = String(vpa).split('@'); return `${u.slice(0, 2)}${'•'.repeat(Math.max(2, u.length - 2))}@${h || ''}`; };
const baseUrl = (req) => `${req.get('x-forwarded-proto') || req.protocol}://${req.get('host')}`;

// ── Payout accounts ─────────────────────────────────────────────────────────

router.get('/payout-account', authMiddleware, async (req, res) => {
  const u = await prisma.user.findUnique({ where: { id: req.user.sub }, select: { payoutAccountId: true, payoutStatus: true, payoutLabel: true } });
  res.json({ configured: razorpayConfigured(), feePercent: feePercent(), account: u?.payoutAccountId ? { status: u.payoutStatus, label: u.payoutLabel } : null });
});

const PayoutSchema = z.object({
  name: z.string().trim().min(4, 'Enter your full name as on your UPI account').max(200),
  email: z.string().trim().email('Enter a valid email'),
  phone: z.string().trim().regex(/^\+?\d{8,15}$/, 'Enter a valid phone number'),
  vpa: z.string().trim().regex(/^[\w.\-]{2,256}@[a-zA-Z][\w]{1,64}$/, 'Enter a valid UPI ID, like name@okhdfcbank'),
});
router.post('/payout-account', authMiddleware, async (req, res) => {
  try {
    const data = PayoutSchema.parse(req.body);
    const acc = await createLinkedAccount({
      // A new account each time (changing UPI ID = a new settlement account);
      // Razorpay rejects a reused reference_id.
      reference: `ll_u_${req.user.sub}_${Date.now().toString(36)}`.slice(0, 512),
      name: data.name, email: data.email, phone: data.phone.replace(/^\+91/, ''), vpa: data.vpa,
    });
    const status = acc.product_config?.activation_status || acc.status || 'created';
    await prisma.user.update({
      where: { id: req.user.sub },
      data: { payoutAccountId: acc.id, payoutStatus: status, payoutLabel: maskVpa(data.vpa) },
    });
    res.status(201).json({ account: { status, label: maskVpa(data.vpa) } });
  } catch (e) { fail(res, e); }
});

/** The payee's linked account, refreshed from Razorpay if we've not seen it active. */
async function payeeAccount(userId) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { payoutAccountId: true, payoutStatus: true } });
  if (!u?.payoutAccountId) return null;
  if (!['created', 'activated', 'active'].includes(u.payoutStatus)) {
    try {
      const acc = await fetchLinkedAccount(u.payoutAccountId);
      const status = acc.product_config?.activation_status || acc.status;
      if (status && status !== u.payoutStatus) await prisma.user.update({ where: { id: userId }, data: { payoutStatus: status } });
      return { id: u.payoutAccountId, status };
    } catch { /* fall through with what we have */ }
  }
  return { id: u.payoutAccountId, status: u.payoutStatus };
}

// ── Settling a payment ──────────────────────────────────────────────────────

/** Mark paid once, whoever gets here first (webhook, return redirect, refresh). */
async function settle(payment, paymentId) {
  if (payment.status === 'paid') return payment;
  const paid = await prisma.payment.update({
    where: { id: payment.id }, data: { status: 'paid', paymentId: paymentId || payment.paymentId, paidAt: new Date() },
  });
  if (paid.purpose === 'ground_booking' && paid.bookingId) {
    const b = await prisma.booking.update({
      where: { id: paid.bookingId }, data: { status: 'confirmed' }, include: { ground: { select: { name: true } } },
    }).catch(() => null);
    if (b) {
      await safeNotify(() => notifyUsers([paid.payeeId], {
        type: 'ground_booking',
        title: `Booking paid · ₹${(paid.amount / 100).toLocaleString('en-IN')}`,
        message: `${b.ground?.name || 'Your ground'} — ${b.slot}, ${new Date(b.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}. It's confirmed.`,
        data: { screen: 'OwnerBookings' },
      }));
    }
  }
  return paid;
}

async function refresh(payment) {
  if (payment.status === 'paid') return payment;
  const link = await fetchPaymentLink(payment.linkId);
  if (link.status === 'paid') return settle(payment, link.payments?.[0]?.payment_id);
  if (['expired', 'cancelled'].includes(link.status) && link.status !== payment.status) {
    return prisma.payment.update({ where: { id: payment.id }, data: { status: link.status } });
  }
  return payment;
}

async function newLink(req, { purpose, payer, payeeId, rupees, description, notes, extra }) {
  const account = await payeeAccount(payeeId);
  if (!account) {
    const e = new Error(purpose === 'ground_booking'
      ? 'This ground hasn’t set up online payments yet — book it by phone.'
      : 'The organiser hasn’t set up online payments yet — ask them how to pay.');
    e.status = 409; throw e;
  }
  const { amountPaise, transferPaise } = splitAmount(rupees);
  if (amountPaise < 100) { const e = new Error('Amount too small to pay online.'); e.status = 400; throw e; }
  const reference = `ll_${purpose}_${Date.now().toString(36)}`;
  const link = await createPaymentLink({
    amountPaise, transferPaise, account: account.id, description, reference, notes,
    customer: { name: payer.name || undefined, contact: payer.phone || undefined, email: payer.email || undefined },
    callbackUrl: `${baseUrl(req)}/payments/return`,
  });
  return prisma.payment.create({
    data: {
      purpose, payerId: req.user.sub, payeeId, payeeAccountId: account.id,
      amount: amountPaise, transferAmount: transferPaise, linkId: link.id, linkUrl: link.short_url, ...extra,
    },
  });
}

async function payerOf(uid) {
  const u = await prisma.user.findUnique({ where: { id: uid }, select: { firstName: true, lastName: true, email: true, phone: true } });
  return { name: `${u?.firstName || ''} ${u?.lastName || ''}`.trim(), email: u?.email, phone: u?.phone };
}

// ── Tournament entry fees ───────────────────────────────────────────────────

router.post('/tournament-entry', authMiddleware, async (req, res) => {
  try {
    const { tournamentId, teamId } = z.object({ tournamentId: z.string(), teamId: z.string() }).parse(req.body);
    const t = await prisma.tournament.findUnique({ where: { id: tournamentId }, select: { id: true, name: true, organizerId: true, registration: true } });
    if (!t) return res.status(404).json({ error: 'Tournament not found' });
    const fee = Number(t.registration?.entryFee || 0);
    if (!(fee > 0)) return res.status(400).json({ error: 'This tournament has no entry fee.' });
    if ((t.registration?.currency || 'INR') !== 'INR') return res.status(400).json({ error: 'Online payment is only available for fees in rupees.' });
    if (!t.organizerId) return res.status(409).json({ error: 'This tournament has no organiser to pay.' });
    const entry = await prisma.tournamentTeam.findFirst({ where: { tournamentId, teamId }, include: { team: { select: { name: true } } } });
    if (!entry) return res.status(400).json({ error: 'Ask to join the tournament first.' });
    if (entry.status === 'rejected') return res.status(400).json({ error: 'This team’s request to join was declined.' });
    if (entry.requestedById !== req.user.sub && !(await isTeamAdmin(teamId, req.user.sub))) {
      return res.status(403).json({ error: 'Only the team’s admin can pay its entry fee.' });
    }
    // Already paid, or a link already open: reuse it rather than make a second.
    const existing = await prisma.payment.findFirst({ where: { purpose: 'tournament_entry', tournamentId, teamId, status: { in: ['paid', 'created'] } }, orderBy: { createdAt: 'desc' } });
    if (existing) {
      const fresh = await refresh(existing).catch(() => existing);
      if (fresh.status === 'paid') return res.json({ payment: fresh, url: null });
      if (fresh.status === 'created') return res.json({ payment: fresh, url: fresh.linkUrl });
    }
    const payment = await newLink(req, {
      purpose: 'tournament_entry', payer: await payerOf(req.user.sub), payeeId: t.organizerId, rupees: fee,
      description: `${t.name} — entry fee (${entry.team?.name || 'team'})`.slice(0, 2048),
      notes: { tournament: t.name.slice(0, 250), team: (entry.team?.name || '').slice(0, 250) },
      extra: { tournamentId, teamId },
    });
    res.status(201).json({ payment, url: payment.linkUrl });
  } catch (e) { fail(res, e); }
});

// Who has paid — the organiser's view of their tournament, or a team's own.
router.get('/tournament/:id', authMiddleware, async (req, res) => {
  try {
    const t = await prisma.tournament.findUnique({ where: { id: req.params.id }, select: { organizerId: true } });
    if (!t) return res.status(404).json({ error: 'Tournament not found' });
    const rows = await prisma.payment.findMany({
      where: { purpose: 'tournament_entry', tournamentId: req.params.id, status: 'paid' },
      select: { teamId: true, amount: true, transferAmount: true, paidAt: true, payerId: true },
    });
    const mine = t.organizerId === req.user.sub;
    res.json({ paid: rows.map((r) => ({ teamId: r.teamId, paidAt: r.paidAt, ...(mine ? { amount: r.amount, transferAmount: r.transferAmount } : {}) })) });
  } catch (e) { fail(res, e); }
});

// ── Ground bookings ─────────────────────────────────────────────────────────

router.post('/ground-booking', authMiddleware, async (req, res) => {
  try {
    const { bookingId } = z.object({ bookingId: z.string() }).parse(req.body);
    const b = await prisma.booking.findUnique({ where: { id: bookingId }, include: { ground: { select: { name: true, ownerId: true, submittedById: true, price: true } } } });
    if (!b) return res.status(404).json({ error: 'Booking not found' });
    if (b.userId !== req.user.sub) return res.status(403).json({ error: 'Not your booking' });
    if (b.status === 'confirmed') return res.json({ payment: null, url: null, confirmed: true });
    const ownerId = groundOwnerId(b.ground);
    if (b.status === 'declined') return res.status(409).json({ error: 'The ground declined this booking.' });
    if (b.status === 'cancelled') return res.status(409).json({ error: 'You cancelled this booking.' });
    if (!ownerId || !b.amount) return res.status(409).json({ error: 'This ground takes payment directly — your request has been sent.' });
    const existing = await prisma.payment.findFirst({ where: { purpose: 'ground_booking', bookingId, status: { in: ['paid', 'created'] } }, orderBy: { createdAt: 'desc' } });
    if (existing) {
      const fresh = await refresh(existing).catch(() => existing);
      if (fresh.status === 'paid') return res.json({ payment: fresh, url: null, confirmed: true });
      if (fresh.status === 'created') return res.json({ payment: fresh, url: fresh.linkUrl });
    }
    const payment = await newLink(req, {
      purpose: 'ground_booking', payer: await payerOf(req.user.sub), payeeId: ownerId, rupees: b.amount,
      description: `${b.ground.name} — ${b.slot}, ${b.date.toISOString().slice(0, 10)}`.slice(0, 2048),
      notes: { ground: b.ground.name.slice(0, 250), slot: String(b.slot).slice(0, 250) },
      extra: { bookingId },
    });
    res.status(201).json({ payment, url: payment.linkUrl });
  } catch (e) { fail(res, e); }
});

// ── Status, return, webhook ─────────────────────────────────────────────────

router.get('/return', async (req, res) => {
  const q = req.query;
  let paidId = null;
  try {
    const ok = verifyLinkCallback({
      linkId: q.razorpay_payment_link_id, reference: q.razorpay_payment_link_reference_id,
      status: q.razorpay_payment_link_status, paymentId: q.razorpay_payment_id, signature: q.razorpay_signature,
    });
    const payment = q.razorpay_payment_link_id ? await prisma.payment.findUnique({ where: { linkId: String(q.razorpay_payment_link_id) } }) : null;
    if (ok && payment && q.razorpay_payment_link_status === 'paid') paidId = (await settle(payment, q.razorpay_payment_id)).id;
  } catch { /* the page still renders; the app re-checks on return */ }
  res.set('Content-Type', 'text/html; charset=utf-8')
    .set('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'")
    .send(layout({
      title: paidId ? 'Payment received' : 'Payment not completed',
      description: '',
      body: `<section class="card"><h1>${paidId ? 'Payment received ✓' : 'Payment not completed'}</h1>
        <p class="muted">${paidId ? 'You can go back to Local Legends now.' : 'Nothing was charged. Go back to the app to try again.'}</p></section>
        <a class="cta" href="locallegends://payment/${esc(paidId || '')}">Back to Local Legends</a>`,
    }));
});

router.post('/razorpay/webhook', async (req, res) => {
  if (!verifyWebhook(req.rawBody, req.get('x-razorpay-signature'))) return res.status(400).json({ error: 'bad signature' });
  try {
    const ev = req.body;
    if (ev?.event === 'payment_link.paid') {
      const link = ev.payload?.payment_link?.entity;
      const payment = link?.id ? await prisma.payment.findUnique({ where: { linkId: link.id } }) : null;
      if (payment) await settle(payment, ev.payload?.payment?.entity?.id);
    }
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });   // Razorpay retries on non-2xx
  }
});

router.get('/:id', authMiddleware, async (req, res) => {
  try {
    const payment = await prisma.payment.findUnique({ where: { id: req.params.id } });
    if (!payment || (payment.payerId !== req.user.sub && payment.payeeId !== req.user.sub)) return res.status(404).json({ error: 'Payment not found' });
    res.json({ payment: await refresh(payment) });
  } catch (e) { fail(res, e); }
});

export default router;
