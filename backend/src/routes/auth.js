import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { publicUser } from '../lib/publicUser.js';
import { signToken, authMiddleware } from '../lib/auth.js';

const router = Router();

const SignupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  firstName: z.string().min(1),
  lastName: z.string().min(1)
});

router.post('/signup', async (req, res) => {
  try {
    const data = SignupSchema.parse(req.body);
    const existing = await prisma.user.findUnique({ where: { email: data.email } });
    if (existing) return res.status(400).json({ error: 'Email already in use' });
    const passwordHash = await bcrypt.hash(data.password, 10);
    const user = await prisma.user.create({
      data: { ...data, passwordHash }
    });
    const token = signToken({ sub: user.id, email: user.email, isAdmin: user.isAdmin });
    res.json({ token, user: publicUser(user) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6)
});

router.post('/login', async (req, res) => {
  try {
    const { email, password } = LoginSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    const token = signToken({ sub: user.id, email: user.email, isAdmin: user.isAdmin });
    res.json({ token, user: publicUser(user) });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ── Mobile OTP Auth ──────────────────────────────────────────────────
// Mock implementation: OTP is always 1234
// TODO: Replace with real SMS OTP provider (e.g. Twilio, MSG91)

const SendOtpSchema = z.object({
  phone: z.string().min(10),
  countryCode: z.string().default('+91'),
});

router.post('/send-otp', async (req, res) => {
  try {
    const { phone, countryCode } = SendOtpSchema.parse(req.body);
    // In production: send real SMS here
    console.log(`[MOCK OTP] Sending OTP 1234 to ${countryCode}${phone}`);
    res.json({ success: true, message: 'OTP sent successfully' });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

const VerifyOtpSchema = z.object({
  phone: z.string().min(10),
  countryCode: z.string().default('+91'),
  otp: z.string().length(4),
});

router.post('/verify-otp', async (req, res) => {
  try {
    const { phone, countryCode, otp } = VerifyOtpSchema.parse(req.body);

    // Mock OTP check — accept 1234
    if (otp !== '1234') {
      return res.status(401).json({ error: 'Invalid OTP' });
    }

    const fullPhone = `${countryCode}${phone}`;

    // Find or create user by phone. The account is created only AFTER the OTP is
    // verified; a brand-new user gets a neutral placeholder name that the app
    // immediately replaces via the "What's your name?" step (PUT /users/me).
    let user = await prisma.user.findUnique({ where: { phone: fullPhone } });
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      const dummyHash = await bcrypt.hash('otp-user-no-password', 10);
      user = await prisma.user.create({
        data: {
          phone: fullPhone,
          email: `${phone}@otp.local`, // placeholder email
          firstName: 'New',
          lastName: 'Player',
          passwordHash: dummyHash,
        },
      });
    }

    const token = signToken({ sub: user.id, phone: fullPhone, isAdmin: user.isAdmin });
    res.json({
      success: true,
      token,
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        email: user.email,
      },
      isNewUser, // true only when the account was just created → show name step
    });
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// Sliding session. Sign-ins last 7 days; an app that's in use calls this with
// its still-valid token (on launch / return to foreground, at most daily) and
// gets a fresh 7-day one, so active people are never signed out. An expired
// token can't refresh — after a week away you sign in again. The user is
// re-read, so a deleted account can't refresh and a changed admin flag lands.
router.post('/refresh', authMiddleware, async (req, res) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.sub },
      select: { id: true, email: true, phone: true, isAdmin: true },
    });
    if (!user) return res.status(401).json({ error: 'Account not found' });
    const claims = { sub: user.id, isAdmin: user.isAdmin };
    if (req.user.phone || user.phone) claims.phone = req.user.phone || user.phone;
    else if (user.email) claims.email = user.email;
    res.json({ token: signToken(claims) });
  } catch (e) {
    res.status(500).json({ error: 'Could not refresh the session' });
  }
});

export default router;
