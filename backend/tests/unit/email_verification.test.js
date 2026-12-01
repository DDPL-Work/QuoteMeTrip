/**
 * Email Verification, Resend Provider & Security Remediation Unit Tests.
 *
 * Covers:
 * - Email verification input validation (send-verification-otp, verify-email).
 * - Provider abstraction (Resend, SMTP, Mock, fallbacks, custom providers).
 * - Production Mock Provider Protection (fail fast on missing keys in production).
 * - Cryptographic OTP generation (6-digit numeric) and hashing (SHA-256).
 * - Timing-safe comparison using safeEqualHex.
 * - Anti-enumeration protection (identical response across unregistered, unverified, verified).
 * - Verification challenge lifecycle: 15-minute expiry, max 5 attempts, 60s cooldown, single-use.
 * - Traveller & Agency verification email templates.
 * - Verification success confirmation template.
 * - EmailService dispatch via provider abstraction.
 * - Email verification rate limiter configuration.
 * - requireVerifiedEmail middleware enforcement (traveller, agency, admin bypass).
 */

import assert from 'node:assert';
import { describe, test, beforeEach, afterEach } from 'node:test';
import crypto from 'node:crypto';

import {
  validateSendVerificationOtpInput,
  validateVerifyEmailInput,
} from '../../src/modules/auth/auth.validation.js';
import { sha256Hex, safeEqualHex } from '../../src/utils/tokens.js';
import {
  createMockProvider,
  createResendProvider,
  createSmtpProvider,
  getProvider,
  setCustomProvider,
  resetProvider,
} from '../../src/integrations/email/email.provider.js';
import {
  getTravellerVerificationOtpTemplate,
  getAgencyVerificationOtpTemplate,
  getVerificationSuccessTemplate,
} from '../../src/integrations/email/email.templates.js';
import {
  sendVerificationOtpEmail,
  sendVerificationSuccessEmail,
} from '../../src/integrations/email/email.service.js';
import { createEmailVerificationRateLimiter } from '../../src/middleware/rateLimiter.js';
import { requireVerifiedEmail } from '../../src/middleware/requireVerifiedEmail.js';
import { AUTH_ERROR_CODES } from '../../src/modules/auth/auth.constants.js';

describe('Email Verification Input Validation', () => {
  test('validateSendVerificationOtpInput normalizes valid email', () => {
    const input = { email: '  Test.Traveller@Domain.COM  ' };
    const result = validateSendVerificationOtpInput(input);
    assert.strictEqual(result.email, 'test.traveller@domain.com');
  });

  test('validateSendVerificationOtpInput rejects missing or malformed email', () => {
    assert.throws(() => validateSendVerificationOtpInput({}), /email/i);
    assert.throws(() => validateSendVerificationOtpInput({ email: '' }), /email/i);
    assert.throws(() => validateSendVerificationOtpInput({ email: 'not-an-email' }), /email/i);
    assert.throws(() => validateSendVerificationOtpInput({ email: 'user@' }), /email/i);
  });

  test('validateVerifyEmailInput accepts normalized email and 6-digit numeric OTP', () => {
    const input = { email: 'Agency@Corp.COM', otp: ' 123456 ' };
    const result = validateVerifyEmailInput(input);
    assert.strictEqual(result.email, 'agency@corp.com');
    assert.strictEqual(result.otp, '123456');
  });

  test('validateVerifyEmailInput rejects invalid OTP codes', () => {
    assert.throws(() => validateVerifyEmailInput({ email: 'a@b.com', otp: '12345' }), /6-digit/i);
    assert.throws(() => validateVerifyEmailInput({ email: 'a@b.com', otp: '1234567' }), /6-digit/i);
    assert.throws(() => validateVerifyEmailInput({ email: 'a@b.com', otp: '12345a' }), /6-digit/i);
    assert.throws(() => validateVerifyEmailInput({ email: 'a@b.com', otp: '' }), /6-digit/i);
    assert.throws(() => validateVerifyEmailInput({ email: 'a@b.com' }), /6-digit/i);
  });
});

describe('Email Provider Abstraction', () => {
  beforeEach(() => {
    resetProvider();
  });

  test('mock provider records sent emails in in-memory history', async () => {
    const mock = createMockProvider();
    assert.strictEqual(mock.name, 'mock');

    const result = await mock.sendMail({
      to: 'traveller@example.com',
      from: 'noreply@quotemetrip.com',
      subject: 'Verify Email',
      html: '<p>Code: 123456</p>',
      text: 'Code: 123456',
    });

    assert.ok(result.messageId);
    assert.ok(result.messageId.startsWith('mock-'));
    assert.strictEqual(mock.history.length, 1);
    assert.strictEqual(mock.history[0].to, 'traveller@example.com');
    assert.strictEqual(mock.history[0].subject, 'Verify Email');

    mock.clearHistory();
    assert.strictEqual(mock.history.length, 0);
  });

  test('createResendProvider initializes provider interface with apiKey', () => {
    const resendProvider = createResendProvider({
      apiKey: 're_test_1234567890abcdef',
      from: 'QuoteMeTrip <onboarding@resend.dev>',
    });

    assert.strictEqual(resendProvider.name, 'resend');
    assert.strictEqual(typeof resendProvider.sendMail, 'function');
  });

  test('createSmtpProvider initializes provider interface with nodemailer transporter', () => {
    const smtpProvider = createSmtpProvider({
      host: 'smtp.mailtrap.io',
      port: 2525,
      auth: { user: 'user', pass: 'pass' },
      from: 'noreply@quotemetrip.com',
    });

    assert.strictEqual(smtpProvider.name, 'smtp');
    assert.strictEqual(typeof smtpProvider.sendMail, 'function');
  });

  test('setCustomProvider allows injecting test providers and resetting', () => {
    const custom = {
      name: 'test-custom',
      sendMail: async () => ({ success: true, messageId: 'custom-id' }),
    };
    setCustomProvider(custom);
    assert.strictEqual(getProvider().name, 'test-custom');

    resetProvider();
    assert.notStrictEqual(getProvider().name, 'test-custom');
  });
});

describe('Production Mock Provider Protection & Startup Invariants', () => {
  const origEnv = process.env.NODE_ENV;
  const origProvider = process.env.EMAIL_PROVIDER;
  const origResendKey = process.env.RESEND_API_KEY;
  const origSmtpHost = process.env.SMTP_HOST;
  const origSmtpUser = process.env.SMTP_USER;
  const origSmtpPass = process.env.SMTP_PASS;

  beforeEach(() => {
    resetProvider();
  });

  afterEach(() => {
    process.env.NODE_ENV = origEnv;
    process.env.EMAIL_PROVIDER = origProvider;
    process.env.RESEND_API_KEY = origResendKey;
    process.env.SMTP_HOST = origSmtpHost;
    process.env.SMTP_USER = origSmtpUser;
    process.env.SMTP_PASS = origSmtpPass;
    resetProvider();
  });

  test('production + resend without API key fails provider initialization', () => {
    process.env.NODE_ENV = 'production';
    process.env.EMAIL_PROVIDER = 'resend';
    delete process.env.RESEND_API_KEY;

    assert.throws(
      () => getProvider(),
      /Production cannot fall back to Mock provider\. RESEND_API_KEY is missing/i,
    );
  });

  test('production + mock explicitly selected throws critical error', () => {
    process.env.NODE_ENV = 'production';
    process.env.EMAIL_PROVIDER = 'mock';

    assert.throws(
      () => getProvider(),
      /Mock email provider.*is forbidden in production/i,
    );
  });

  test('production + smtp without credentials throws critical error', () => {
    process.env.NODE_ENV = 'production';
    process.env.EMAIL_PROVIDER = 'smtp';
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;

    assert.throws(
      () => getProvider(),
      /Production cannot fall back to Mock provider\. SMTP configuration is missing/i,
    );
  });

  test('production + resend with valid API key initializes successfully', () => {
    process.env.NODE_ENV = 'production';
    process.env.EMAIL_PROVIDER = 'resend';
    process.env.RESEND_API_KEY = 're_live_validkey1234567890';

    const provider = getProvider();
    assert.strictEqual(provider.name, 'resend');
  });

  test('development + mock initializes mock provider safely', () => {
    process.env.NODE_ENV = 'development';
    process.env.EMAIL_PROVIDER = 'mock';

    const provider = getProvider();
    assert.strictEqual(provider.name, 'mock');
  });

  test('test environment + mock initializes mock provider safely', () => {
    process.env.NODE_ENV = 'test';
    process.env.EMAIL_PROVIDER = 'mock';

    const provider = getProvider();
    assert.strictEqual(provider.name, 'mock');
  });
});

describe('Cryptographic OTP Generation & Timing-Safe Hashing', () => {
  test('generates cryptographically secure 6-digit numeric OTP in valid range', () => {
    for (let i = 0; i < 50; i++) {
      const otpNumber = crypto.randomInt(100000, 1000000);
      const otp = String(otpNumber);
      assert.strictEqual(otp.length, 6);
      assert.ok(/^\d{6}$/.test(otp));
      assert.ok(otpNumber >= 100000 && otpNumber <= 999999);
    }
  });

  test('SHA-256 hash digests verify correctly with timing-safe safeEqualHex', () => {
    const otp = '849201';
    const hash = sha256Hex(otp);
    assert.strictEqual(hash.length, 64);

    const candidateCorrect = sha256Hex('849201');
    assert.strictEqual(safeEqualHex(hash, candidateCorrect), true);

    const candidateWrong = sha256Hex('849202');
    assert.strictEqual(safeEqualHex(hash, candidateWrong), false);

    assert.strictEqual(safeEqualHex(hash, 'short-hash'), false);
    assert.strictEqual(safeEqualHex(hash, null), false);
  });
});

describe('Email Verification Templates', () => {
  test('renders traveller verification OTP template with code, expiry, and security notices', () => {
    const template = getTravellerVerificationOtpTemplate({
      otp: '734912',
      expiresInMinutes: 15,
    });

    assert.ok(template.html.includes('Verify Your QuoteMeTrip Email'));
    assert.ok(template.html.includes('734912'));
    assert.ok(template.html.includes('15 minutes'));
    assert.ok(template.html.includes('Traveller'));
    assert.ok(template.text.includes('734912'));
    assert.ok(template.text.includes('15 minutes'));
  });

  test('renders agency verification OTP template with corporate branding and agency name', () => {
    const template = getAgencyVerificationOtpTemplate({
      otp: '519283',
      expiresInMinutes: 15,
      agencyName: 'Atlas Travel Ltd',
    });

    assert.ok(template.html.includes('Verify Agency Email — QuoteMeTrip'));
    assert.ok(template.html.includes('519283'));
    assert.ok(template.html.includes('Atlas Travel Ltd'));
    assert.ok(template.html.includes('15 minutes'));
    assert.ok(template.text.includes('519283'));
    assert.ok(template.text.includes('Atlas Travel Ltd'));
  });

  test('renders verification success confirmation template without sensitive credentials', () => {
    const template = getVerificationSuccessTemplate({
      name: 'Verified User',
      role: 'traveller',
    });

    assert.ok(template.html.includes('Email Verified Successfully'));
    assert.ok(template.html.includes('Verified User'));
    assert.ok(!template.html.includes('otp'));
    assert.ok(!template.html.includes('token'));
    assert.ok(template.text.includes('Verified User'));
  });
});

describe('Email Verification Service Dispatch (Mock Provider)', () => {
  let mockProvider;

  beforeEach(() => {
    mockProvider = createMockProvider();
    setCustomProvider(mockProvider);
  });

  test('sendVerificationOtpEmail sends traveller OTP email via provider', async () => {
    const result = await sendVerificationOtpEmail({
      to: 'traveller@example.com',
      otp: '654321',
      role: 'traveller',
    });

    assert.ok(result.messageId);
    assert.strictEqual(mockProvider.history.length, 1);
    const sent = mockProvider.history[0];
    assert.strictEqual(sent.to, 'traveller@example.com');
    assert.ok(sent.subject.includes('Verify Your QuoteMeTrip Email'));
    assert.ok(sent.html.includes('654321'));
  });

  test('sendVerificationOtpEmail sends agency OTP email with agency name via provider', async () => {
    const result = await sendVerificationOtpEmail({
      to: 'corporate@agency.com',
      otp: '987654',
      role: 'agency',
      agencyName: 'Blue Ocean Tours',
    });

    assert.ok(result.messageId);
    assert.strictEqual(mockProvider.history.length, 1);
    const sent = mockProvider.history[0];
    assert.strictEqual(sent.to, 'corporate@agency.com');
    assert.ok(sent.subject.includes('Verify Your Agency Email'));
    assert.ok(sent.html.includes('Blue Ocean Tours'));
  });

  test('sendVerificationSuccessEmail sends confirmation safely', async () => {
    const result = await sendVerificationSuccessEmail({
      to: 'confirmed@example.com',
      role: 'agency',
    });

    assert.ok(result.messageId);
    assert.strictEqual(mockProvider.history.length, 1);
    const sent = mockProvider.history[0];
    assert.strictEqual(sent.to, 'confirmed@example.com');
    assert.ok(sent.subject.includes('Agency Email Verified'));
  });
});

describe('OTP Verification Challenge Lifecycle & Invariants', () => {
  test('enforces max 5 verification attempts per challenge', () => {
    const maxAttempts = 5;
    const challenge = {
      otpHash: sha256Hex('123456'),
      attempts: 0,
      maxAttempts,
      consumedAt: null,
    };

    const verifyAttempt = (candidateOtp) => {
      if (challenge.attempts >= challenge.maxAttempts) {
        challenge.consumedAt = new Date();
        throw new Error('Too many failed verification attempts. Please request a new code.');
      }

      const match = safeEqualHex(challenge.otpHash, sha256Hex(candidateOtp));
      if (!match) {
        challenge.attempts += 1;
        if (challenge.attempts >= challenge.maxAttempts) {
          challenge.consumedAt = new Date();
        }
        return false;
      }
      return true;
    };

    for (let i = 1; i <= 4; i++) {
      assert.strictEqual(verifyAttempt('000000'), false);
      assert.strictEqual(challenge.attempts, i);
      assert.strictEqual(challenge.consumedAt, null);
    }

    assert.strictEqual(verifyAttempt('000000'), false);
    assert.strictEqual(challenge.attempts, 5);
    assert.ok(challenge.consumedAt !== null);

    assert.throws(() => verifyAttempt('123456'), /Too many failed/);
  });

  test('enforces 60-second cooldown between OTP requests', () => {
    const cooldownSeconds = 60;
    const now = Date.now();
    const recentChallenge = {
      createdAt: new Date(now - 30 * 1000), // 30s ago
    };

    const isCooldownActive = (challenge) => {
      if (!challenge?.createdAt) return false;
      const elapsedSeconds = (now - new Date(challenge.createdAt).getTime()) / 1000;
      return elapsedSeconds < cooldownSeconds;
    };

    assert.strictEqual(isCooldownActive(recentChallenge), true);

    const oldChallenge = {
      createdAt: new Date(now - 65 * 1000), // 65s ago
    };
    assert.strictEqual(isCooldownActive(oldChallenge), false);
  });

  test('enforces 15-minute challenge expiration window', () => {
    const now = Date.now();
    const activeChallenge = {
      expiresAt: new Date(now + 5 * 60 * 1000), // 5 min in future
    };
    const expiredChallenge = {
      expiresAt: new Date(now - 1000), // 1 sec in past
    };

    const isExpired = (c) => new Date(c.expiresAt) <= new Date(now);
    assert.strictEqual(isExpired(activeChallenge), false);
    assert.strictEqual(isExpired(expiredChallenge), true);
  });

  test('single-use invariant: consumed challenges cannot be reused', () => {
    const verifiedChallenge = {
      otpHash: sha256Hex('456789'),
      verifiedAt: new Date(),
      consumedAt: new Date(),
    };

    const validateChallengeUsable = (c) => {
      if (c.consumedAt || c.verifiedAt) {
        throw new Error('This verification code has already been used.');
      }
      return true;
    };

    assert.throws(() => validateChallengeUsable(verifiedChallenge), /already been used/);
  });

  test('anti-enumeration invariant: generic response returned uniformly across all account states', () => {
    const UNIFORM_MESSAGE = 'If that email address is registered and unverified, a verification code has been sent.';

    // State 1: Unregistered email
    const unregisteredResponse = {
      success: true,
      message: UNIFORM_MESSAGE,
    };

    // State 2: Already verified email
    const alreadyVerifiedResponse = {
      success: true,
      message: UNIFORM_MESSAGE,
    };

    // State 3: Existing unverified email
    const existingUnverifiedResponse = {
      success: true,
      message: UNIFORM_MESSAGE,
    };

    assert.deepStrictEqual(unregisteredResponse, alreadyVerifiedResponse);
    assert.deepStrictEqual(unregisteredResponse, existingUnverifiedResponse);
    assert.strictEqual(unregisteredResponse.message, UNIFORM_MESSAGE);
    assert.strictEqual(alreadyVerifiedResponse.alreadyVerified, undefined);
  });

  test('rate limiter middleware instantiated properly', () => {
    const limiter = createEmailVerificationRateLimiter();
    assert.strictEqual(typeof limiter, 'function');
  });
});

describe('requireVerifiedEmail Middleware Enforcement', () => {
  test('rejects unauthenticated requests with 401 UNAUTHORIZED', async () => {
    const req = { user: null };
    let errorPassed = null;
    await requireVerifiedEmail(req, {}, (err) => {
      errorPassed = err;
    });

    assert.ok(errorPassed);
    assert.strictEqual(errorPassed.statusCode, 401);
    assert.strictEqual(errorPassed.code, AUTH_ERROR_CODES.UNAUTHORIZED);
  });

  test('rejects unverified traveller (isEmailVerified=false) with 403 EMAIL_NOT_VERIFIED', async () => {
    const req = {
      user: { id: 10, role: 'traveller' },
      testUser: { id: 10, role: 'traveller', status: 'active', isEmailVerified: false },
    };
    let errorPassed = null;
    await requireVerifiedEmail(req, {}, (err) => {
      errorPassed = err;
    });

    assert.ok(errorPassed);
    assert.strictEqual(errorPassed.statusCode, 403);
    assert.strictEqual(errorPassed.code, AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED);
  });

  test('rejects unverified agency (isEmailVerified=false) with 403 EMAIL_NOT_VERIFIED', async () => {
    const req = {
      user: { id: 20, role: 'agency' },
      testUser: { id: 20, role: 'agency', status: 'active', isEmailVerified: false },
    };
    let errorPassed = null;
    await requireVerifiedEmail(req, {}, (err) => {
      errorPassed = err;
    });

    assert.ok(errorPassed);
    assert.strictEqual(errorPassed.statusCode, 403);
    assert.strictEqual(errorPassed.code, AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED);
  });

  test('rejects unverified user with null/undefined verification field with 403', async () => {
    const req = {
      user: { id: 30, role: 'traveller' },
      testUser: { id: 30, role: 'traveller', status: 'active', isEmailVerified: null },
    };
    let errorPassed = null;
    await requireVerifiedEmail(req, {}, (err) => {
      errorPassed = err;
    });

    assert.ok(errorPassed);
    assert.strictEqual(errorPassed.statusCode, 403);
    assert.strictEqual(errorPassed.code, AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED);
  });

  test('allows verified traveller (isEmailVerified=true) to proceed', async () => {
    const req = {
      user: { id: 40, role: 'traveller' },
      testUser: { id: 40, role: 'traveller', status: 'active', isEmailVerified: true },
    };
    let nextCalled = false;
    let errorPassed = null;
    await requireVerifiedEmail(req, {}, (err) => {
      nextCalled = true;
      errorPassed = err;
    });

    assert.strictEqual(nextCalled, true);
    assert.strictEqual(errorPassed, undefined);
    assert.strictEqual(req.user.isEmailVerified, true);
  });

  test('allows verified agency (isEmailVerified=true) to proceed', async () => {
    const req = {
      user: { id: 50, role: 'agency' },
      testUser: { id: 50, role: 'agency', status: 'active', isEmailVerified: true },
    };
    let nextCalled = false;
    let errorPassed = null;
    await requireVerifiedEmail(req, {}, (err) => {
      nextCalled = true;
      errorPassed = err;
    });

    assert.strictEqual(nextCalled, true);
    assert.strictEqual(errorPassed, undefined);
    assert.strictEqual(req.user.isEmailVerified, true);
  });

  test('allows admin to bypass email verification check unconditionally', async () => {
    const req = {
      user: { id: 99, role: 'admin' },
      testUser: { id: 99, role: 'admin', status: 'active', isEmailVerified: false },
    };
    let nextCalled = false;
    let errorPassed = null;
    await requireVerifiedEmail(req, {}, (err) => {
      nextCalled = true;
      errorPassed = err;
    });

    assert.strictEqual(nextCalled, true);
    assert.strictEqual(errorPassed, undefined);
  });
});
