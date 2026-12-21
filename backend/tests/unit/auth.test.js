/**
 * Authentication unit tests (Phase 3).
 *
 * No database required: covers password hashing, JWT generation and
 * verification, token helpers, email normalization, the public user
 * mapper, role validation, and rate-limiter wiring.
 *
 * JWT secrets are test-only values injected here when the environment
 * does not provide them (CI sets real test values; see .github).
 */
import 'dotenv/config';

process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET ||= 'test-access-secret-not-for-production';
process.env.JWT_REFRESH_SECRET ||= 'test-refresh-secret-not-for-production';
process.env.JWT_ACCESS_EXPIRES_IN ||= '15m';
process.env.JWT_REFRESH_EXPIRES_IN ||= '7d';

import assert from 'node:assert';
import { describe, test } from 'node:test';
import jwt from 'jsonwebtoken';

import { hashPassword, verifyPassword, validatePasswordPolicy } from '../../src/utils/password.js';
import {
  signAccessToken,
  signRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
} from '../../src/utils/jwt.js';
import { sha256Hex, safeEqualHex, newTokenId } from '../../src/utils/tokens.js';
import { toPublicUser } from '../../src/modules/auth/auth.mapper.js';
import {
  normalizeEmail,
  validateEmail,
  validatePassword,
  validateChangePasswordInput,
  validateUpdateProfileInput,
} from '../../src/modules/auth/auth.validation.js';
import { AUTH_ROLES } from '../../src/modules/auth/auth.constants.js';
import { authorize } from '../../src/middleware/authorize.js';
import {
  authenticate,
  optionalAuthenticate,
  createAuthenticateMiddleware,
} from '../../src/middleware/authenticate.js';
import {
  createAuthRateLimiter,
  createQuotationRateLimiter,
  createMessageRateLimiter,
  createAdminRateLimiter,
  createTranslationRateLimiter,
  createTransientTranslationRateLimiter,
  createRegistrationRateLimiter,
} from '../../src/middleware/rateLimiter.js';

describe('password hashing', () => {
  test('hashes differ per password and verify correctly', async () => {
    const hash = await hashPassword('correct-horse-123');
    assert.ok(hash);
    assert.notStrictEqual(hash, 'correct-horse-123');
    assert.strictEqual(await verifyPassword('correct-horse-123', hash), true);
    assert.strictEqual(await verifyPassword('wrong-password', hash), false);
  });

  test('same password produces different hashes (unique salts)', async () => {
    const first = await hashPassword('same-password-1');
    const second = await hashPassword('same-password-1');
    assert.notStrictEqual(first, second);
  });

  test('missing inputs never verify', async () => {
    assert.strictEqual(await verifyPassword('', await hashPassword('x'.repeat(8))), false);
    assert.strictEqual(await verifyPassword('password1', null), false);
    assert.strictEqual(await verifyPassword(null, 'hash'), false);
  });

  test('password policy enforces the configured minimum length', () => {
    assert.strictEqual(
      validatePasswordPolicy('short'),
      'Password must be at least 8 characters long.',
    );
    assert.strictEqual(validatePasswordPolicy('long-enough-1'), null);
    assert.strictEqual(validatePasswordPolicy(''), 'Password must be at least 8 characters long.');
  });

  test('validatePassword throws a validation error for short passwords', () => {
    assert.throws(() => validatePassword('short'), /at least 8 characters/);
    assert.strictEqual(validatePassword('long-enough-1'), 'long-enough-1');
  });
});

describe('JWT access tokens', () => {
  const user = { id: 42, role: 'traveller' };

  test('access token carries only authorization claims', () => {
    const token = signAccessToken(user);
    const decoded = verifyAccessToken(token);
    assert.strictEqual(decoded.sub, 42);
    assert.strictEqual(decoded.role, 'traveller');
    assert.strictEqual(decoded.type, 'access');
    assert.ok(decoded.jti);
    assert.ok(decoded.iat);
    assert.ok(decoded.exp);
    assert.strictEqual(decoded.password, undefined);
    assert.strictEqual(decoded.passwordHash, undefined);
    assert.strictEqual(decoded.sid, undefined);
  });

  test('access token embeds sid claim when sessionId is provided', () => {
    const token = signAccessToken(user, 987);
    const decoded = verifyAccessToken(token);
    assert.strictEqual(decoded.sub, 42);
    assert.strictEqual(decoded.role, 'traveller');
    assert.strictEqual(decoded.type, 'access');
    assert.strictEqual(decoded.sid, 987);
    assert.ok(decoded.jti);
  });

  test('access token expires after its configured lifetime', async () => {
    process.env.JWT_ACCESS_EXPIRES_IN = '1s';
    try {
      const token = signAccessToken(user);
      assert.ok(verifyAccessToken(token));
      await new Promise((resolve) => setTimeout(resolve, 1200));
      assert.throws(() => verifyAccessToken(token), { name: 'TokenExpiredError' });
    } finally {
      process.env.JWT_ACCESS_EXPIRES_IN = '15m';
    }
  });

  test('tampered access token is rejected', () => {
    const token = signAccessToken(user);
    const tampered = `${token.slice(0, -2)}aa`;
    assert.throws(() => verifyAccessToken(tampered));
  });

  test('refresh token is rejected as an access token', () => {
    const refresh = signRefreshToken({ userId: 42, sessionId: 7 });
    // Secrets differ, so verification fails on the signature before the
    // type check — either way the token is unusable as an access token.
    assert.throws(() => verifyAccessToken(refresh));
  });

  test('token type is enforced when secrets match', () => {
    const previous = process.env.JWT_REFRESH_SECRET;
    process.env.JWT_REFRESH_SECRET = process.env.JWT_ACCESS_SECRET;
    try {
      const refresh = signRefreshToken({ userId: 42, sessionId: 7 });
      assert.throws(() => verifyAccessToken(refresh), /Invalid token type/);
    } finally {
      process.env.JWT_REFRESH_SECRET = previous;
    }
  });

  test('access token is rejected as a refresh token', () => {
    const access = signAccessToken(user);
    assert.throws(() => verifyRefreshToken(access));
  });

  test('token signed with another secret is rejected', () => {
    const foreign = jwt.sign({ sub: 1, role: 'admin', type: 'access' }, 'foreign-secret', {
      expiresIn: '15m',
    });
    assert.throws(() => verifyAccessToken(foreign), /invalid signature/);
  });
});

describe('JWT refresh tokens', () => {
  test('refresh token carries the session id and verifies', () => {
    const token = signRefreshToken({ userId: 9, sessionId: 3 });
    const decoded = verifyRefreshToken(token);
    assert.strictEqual(decoded.sub, 9);
    assert.strictEqual(decoded.sid, 3);
    assert.strictEqual(decoded.type, 'refresh');
    assert.ok(decoded.jti);
  });
});

describe('token helpers', () => {
  test('SHA-256 hashes are stable, hex, and non-reversible in storage', () => {
    const hash = sha256Hex('raw-refresh-token');
    assert.strictEqual(hash.length, 64);
    assert.match(hash, /^[0-9a-f]{64}$/);
    assert.strictEqual(hash, sha256Hex('raw-refresh-token'));
    assert.notStrictEqual(hash, 'raw-refresh-token');
  });

  test('timing-safe comparison behaves correctly', () => {
    assert.strictEqual(safeEqualHex('abc123', 'abc123'), true);
    assert.strictEqual(safeEqualHex('abc123', 'abc124'), false);
    assert.strictEqual(safeEqualHex('abc', 'abcd'), false);
  });

  test('token ids are unique', () => {
    assert.notStrictEqual(newTokenId(), newTokenId());
  });
});

describe('email normalization', () => {
  test('trims and lowercases consistently', () => {
    assert.strictEqual(normalizeEmail('  Alice@Example.COM '), 'alice@example.com');
    assert.strictEqual(normalizeEmail('BOB@EXAMPLE.COM'), 'bob@example.com');
  });

  test('invalid emails are rejected', () => {
    for (const bad of ['', 'not-an-email', 'a@b', 'x'.repeat(200) + '@example.com']) {
      assert.throws(() => validateEmail(bad), /valid email/i);
    }
  });

  test('valid email normalizes on validation', () => {
    assert.strictEqual(validateEmail('  Mixed@Example.com '), 'mixed@example.com');
  });
});

describe('public user mapping', () => {
  test('exposes only safe fields', () => {
    const user = {
      get: () => ({
        id: 1,
        name: 'Ada',
        email: 'ada@example.com',
        role: 'traveller',
        status: 'active',
        passwordHash: '$2b$12$secret',
        extra: 'dropped',
      }),
    };
    const publicUser = toPublicUser(user, {
      profile: { get: () => ({ id: 5, userId: 1, firstName: 'Ada' }) },
    });
    assert.deepStrictEqual(publicUser, {
      id: 1,
      name: 'Ada',
      email: 'ada@example.com',
      role: 'traveller',
      status: 'active',
      isEmailVerified: false,
      emailVerifiedAt: null,
      profile: { id: 5, firstName: 'Ada' },
    });
    assert.strictEqual('passwordHash' in publicUser, false);
  });

  test('null user maps to null', () => {
    assert.strictEqual(toPublicUser(null), null);
  });
});

describe('role validation', () => {
  test('supported roles are exactly traveller, agency, admin', () => {
    assert.deepStrictEqual([...AUTH_ROLES].sort(), ['admin', 'agency', 'traveller']);
  });

  test('authorize() rejects unknown roles at wiring time', () => {
    assert.throws(() => authorize('superadmin'), /unknown role/);
  });

  test('authorize() allows matching roles and forbids others', async () => {
    const onlyAdmin = authorize('admin');
    const calls = [];
    const next = (err) => calls.push(err);

    onlyAdmin({ user: { id: 1, role: 'admin' } }, {}, next);
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0], undefined);

    onlyAdmin({ user: { id: 2, role: 'traveller' } }, {}, next);
    assert.strictEqual(calls.length, 2);
    assert.strictEqual(calls[1].statusCode, 403);
    assert.strictEqual(calls[1].code, 'AUTH_FORBIDDEN');

    onlyAdmin({}, {}, next);
    assert.strictEqual(calls.length, 3);
    assert.strictEqual(calls[2].statusCode, 401);
  });
});

describe('auth rate limiter', () => {
  test('factory returns an Express middleware function', () => {
    const limiter = createAuthRateLimiter();
    assert.strictEqual(typeof limiter, 'function');
  });

  test('all rate limiter factories produce valid middleware', () => {
    assert.strictEqual(typeof createQuotationRateLimiter(), 'function');
    assert.strictEqual(typeof createMessageRateLimiter(), 'function');
    assert.strictEqual(typeof createAdminRateLimiter(), 'function');
    assert.strictEqual(typeof createTranslationRateLimiter(), 'function');
    assert.strictEqual(typeof createTransientTranslationRateLimiter(), 'function');
  });

  test('rate limiter permits requests under threshold and enforces 429 upon exceeding', async () => {
    const { rateLimit } = await import('express-rate-limit');
    const limiter = rateLimit({
      windowMs: 60 * 1000,
      max: 2,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
    });

    const mockReq = {
      ip: '127.0.0.1',
      headers: {},
      app: { get: () => false },
    };

    let statusCalled = null;
    let jsonCalled = null;
    const mockRes = {
      setHeader: () => {},
      getHeader: () => undefined,
      status: (code) => {
        statusCalled = code;
        return mockRes;
      },
      json: (payload) => {
        jsonCalled = payload;
      },
      send: (payload) => {
        jsonCalled = payload;
      },
    };

    // First request
    let nextCalled = 0;
    await new Promise((resolve) =>
      limiter(mockReq, mockRes, () => {
        nextCalled += 1;
        resolve();
      }),
    );
    assert.strictEqual(nextCalled, 1);

    // Second request
    await new Promise((resolve) =>
      limiter(mockReq, mockRes, () => {
        nextCalled += 1;
        resolve();
      }),
    );
    assert.strictEqual(nextCalled, 2);

    // Third request (exceeds max: 2)
    await new Promise((resolve) => {
      mockRes.send = (payload) => {
        jsonCalled = payload;
        resolve();
      };
      mockRes.json = (payload) => {
        jsonCalled = payload;
        resolve();
      };
      mockRes.end = () => {
        resolve();
      };
      limiter(mockReq, mockRes, () => {
        nextCalled += 1;
        resolve();
      });
    });
    assert.strictEqual(statusCalled, 429);
    assert.ok(jsonCalled !== null);
  });

  test('createRegistrationRateLimiter({ max: 2 }) enforces 429 on third request', async () => {
    const limiter = createRegistrationRateLimiter({ max: 2 });
    const mockReq = {
      ip: '127.0.0.2',
      headers: {},
      app: { get: () => false },
    };

    let statusCalled = null;
    let jsonCalled = null;
    const mockRes = {
      setHeader: () => {},
      getHeader: () => undefined,
      status: (code) => {
        statusCalled = code;
        return mockRes;
      },
      json: (payload) => {
        jsonCalled = payload;
      },
      send: (payload) => {
        jsonCalled = payload;
      },
    };

    let nextCalled = 0;
    await new Promise((resolve) =>
      limiter(mockReq, mockRes, () => {
        nextCalled += 1;
        resolve();
      }),
    );
    await new Promise((resolve) =>
      limiter(mockReq, mockRes, () => {
        nextCalled += 1;
        resolve();
      }),
    );
    assert.strictEqual(nextCalled, 2);

    await new Promise((resolve) => {
      mockRes.send = (payload) => {
        jsonCalled = payload;
        resolve();
      };
      mockRes.json = (payload) => {
        jsonCalled = payload;
        resolve();
      };
      mockRes.end = () => {
        resolve();
      };
      limiter(mockReq, mockRes, () => {
        nextCalled += 1;
        resolve();
      });
    });
    assert.strictEqual(statusCalled, 429);
    assert.strictEqual(jsonCalled?.error?.code, 'AUTH_RATE_LIMITED');
  });
});

describe('authenticate middleware', () => {
  const validToken = signAccessToken({ id: 42, role: 'traveller' });

  test('allows request with valid bearer access token and maps exact claims', () => {
    const req = {
      get: (header) => (header.toLowerCase() === 'authorization' ? `Bearer ${validToken}` : null),
    };
    let nextErr = null;
    authenticate(req, {}, (err) => {
      nextErr = err;
    });

    assert.strictEqual(nextErr, undefined);
    assert.ok(req.user);
    assert.strictEqual(req.user.id, 42);
    assert.strictEqual(req.user.role, 'traveller');
    assert.ok(req.user.tokenId);
  });

  test('rejects missing authorization header with 401 UNAUTHORIZED', () => {
    const req = { get: () => null };
    let nextErr = null;
    authenticate(req, {}, (err) => {
      nextErr = err;
    });

    assert.ok(nextErr);
    assert.strictEqual(nextErr.statusCode, 401);
    assert.strictEqual(nextErr.code, 'AUTH_UNAUTHORIZED');
  });

  test('rejects non-bearer scheme with 401 UNAUTHORIZED', () => {
    const req = { get: () => `Basic ${validToken}` };
    let nextErr = null;
    authenticate(req, {}, (err) => {
      nextErr = err;
    });

    assert.ok(nextErr);
    assert.strictEqual(nextErr.statusCode, 401);
    assert.strictEqual(nextErr.code, 'AUTH_UNAUTHORIZED');
  });

  test('rejects malformed token with 401 TOKEN_INVALID', () => {
    const req = { get: () => 'Bearer invalid.tampered.token' };
    let nextErr = null;
    authenticate(req, {}, (err) => {
      nextErr = err;
    });

    assert.ok(nextErr);
    assert.strictEqual(nextErr.statusCode, 401);
    assert.strictEqual(nextErr.code, 'AUTH_TOKEN_INVALID');
  });

  test('rejects expired token with 401 TOKEN_EXPIRED', () => {
    const expiredToken = jwt.sign(
      { sub: 42, role: 'traveller', type: 'access' },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '-1s' },
    );
    const req = { get: () => `Bearer ${expiredToken}` };
    let nextErr = null;
    authenticate(req, {}, (err) => {
      nextErr = err;
    });

    assert.ok(nextErr);
    assert.strictEqual(nextErr.statusCode, 401);
    assert.strictEqual(nextErr.code, 'AUTH_TOKEN_EXPIRED');
  });

  test('strict session validation rejects missing user, inactive user, missing/revoked/expired session, and accepts valid session', async () => {
    const tokenWithSid = signAccessToken({ id: 42, role: 'admin' }, 555);
    const runMw = async (verifySessionAndUser, token = tokenWithSid) => {
      const mw = createAuthenticateMiddleware({ verifySessionAndUser });
      const req = { get: () => `Bearer ${token}` };
      return new Promise((resolve) => {
        mw(req, {}, (err) => resolve({ err, user: req.user }));
      });
    };

    const missingUser = await runMw(async () => ({
      user: null,
      session: { id: 555, userId: 42, revokedAt: null, expiresAt: new Date(Date.now() + 60_000) },
      userRequired: true,
      sessionRequired: true,
    }));
    assert.strictEqual(missingUser.err?.statusCode, 401);
    assert.strictEqual(missingUser.err?.code, 'AUTH_UNAUTHORIZED');

    const inactiveUser = await runMw(async () => ({
      user: { id: 42, status: 'suspended' },
      session: { id: 555, userId: 42, revokedAt: null, expiresAt: new Date(Date.now() + 60_000) },
      userRequired: true,
      sessionRequired: true,
    }));
    assert.strictEqual(inactiveUser.err?.statusCode, 401);
    assert.strictEqual(inactiveUser.err?.code, 'AUTH_UNAUTHORIZED');

    const missingSession = await runMw(async () => ({
      user: { id: 42, status: 'active' },
      session: null,
      userRequired: true,
      sessionRequired: true,
    }));
    assert.strictEqual(missingSession.err?.statusCode, 401);
    assert.strictEqual(missingSession.err?.code, 'AUTH_TOKEN_INVALID');

    const revokedSession = await runMw(async () => ({
      user: { id: 42, status: 'active' },
      session: { id: 555, userId: 42, revokedAt: new Date(), expiresAt: new Date(Date.now() + 60_000) },
      userRequired: true,
      sessionRequired: true,
    }));
    assert.strictEqual(revokedSession.err?.statusCode, 401);
    assert.strictEqual(revokedSession.err?.code, 'AUTH_TOKEN_INVALID');

    const expiredSession = await runMw(async () => ({
      user: { id: 42, status: 'active' },
      session: { id: 555, userId: 42, revokedAt: null, expiresAt: new Date(Date.now() - 1000) },
      userRequired: true,
      sessionRequired: true,
    }));
    assert.strictEqual(expiredSession.err?.statusCode, 401);
    assert.strictEqual(expiredSession.err?.code, 'AUTH_TOKEN_INVALID');

    const valid = await runMw(async () => ({
      user: { id: 42, status: 'active' },
      session: { id: 555, userId: 42, revokedAt: null, expiresAt: new Date(Date.now() + 60_000) },
      userRequired: true,
      sessionRequired: true,
    }));
    assert.strictEqual(valid.err, undefined);
    assert.strictEqual(valid.user.id, 42);
    assert.strictEqual(valid.user.role, 'admin');
  });

  test('production mode ignores AUTH_ENFORCE_SESSION_CHECK=false and fails closed if DB models are unavailable', async () => {
    const prevEnv = process.env.NODE_ENV;
    const prevCheck = process.env.AUTH_ENFORCE_SESSION_CHECK;
    const token = signAccessToken({ id: 42, role: 'admin' }, 555);
    const req = { get: () => `Bearer ${token}` };

    try {
      process.env.NODE_ENV = 'production';
      process.env.AUTH_ENFORCE_SESSION_CHECK = 'false';

      const err = await new Promise((resolve) => {
        authenticate(req, {}, (nextErr) => resolve(nextErr));
      });
      assert.ok(err);
      assert.match(
  err.message,
  /session validation is unavailable|User account not found|ECONNREFUSED|Access denied/i
);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevCheck === undefined) {
        delete process.env.AUTH_ENFORCE_SESSION_CHECK;
      } else {
        process.env.AUTH_ENFORCE_SESSION_CHECK = prevCheck;
      }
    }
  });

  test('rejects a session belonging to another user (sub=42, sid=555, session.userId=99) with 401 AUTH_TOKEN_INVALID', async () => {
    const token = signAccessToken({ id: 42, role: 'admin' }, 555);
    const mw = createAuthenticateMiddleware({
      verifySessionAndUser: async (decoded) => {
        const session = {
          id: 555,
          userId: 99,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60_000),
        };
        const validSession =
          session && String(session.userId) === String(decoded.sub) ? session : null;
        return {
          user: { id: 42, status: 'active' },
          session: validSession,
          userRequired: true,
          sessionRequired: true,
        };
      },
    });
    const req = { get: () => `Bearer ${token}` };
    const result = await new Promise((resolve) => {
      mw(req, {}, (err) => resolve({ err, user: req.user }));
    });
    assert.strictEqual(result.err?.statusCode, 401);
    assert.strictEqual(result.err?.code, 'AUTH_TOKEN_INVALID');
    assert.strictEqual(result.user, undefined);
  });

  test('rejects an access token without sid when strict session validation is enforced (401 AUTH_TOKEN_INVALID)', async () => {
    const tokenWithoutSid = signAccessToken({ id: 42, role: 'admin' });
    const mw = createAuthenticateMiddleware({
      verifySessionAndUser: async (decoded) => ({
        user: { id: 42, status: 'active' },
        session: decoded.sid
          ? { id: decoded.sid, userId: decoded.sub, revokedAt: null, expiresAt: new Date(Date.now() + 60_000) }
          : null,
        userRequired: true,
        sessionRequired: true,
      }),
    });
    const req = { get: () => `Bearer ${tokenWithoutSid}` };
    const result = await new Promise((resolve) => {
      mw(req, {}, (err) => resolve({ err, user: req.user }));
    });
    assert.strictEqual(result.err?.statusCode, 401);
    assert.strictEqual(result.err?.code, 'AUTH_TOKEN_INVALID');
    assert.strictEqual(result.user, undefined);
  });
});

describe('optionalAuthenticate middleware', () => {
  const validToken = signAccessToken({ id: 10, role: 'agency' });

  test('allows anonymous access when authorization header is absent, sets req.user = null', () => {
    const req = { get: () => null };
    let nextErr = null;
    optionalAuthenticate(req, {}, (err) => {
      nextErr = err;
    });

    assert.strictEqual(nextErr, undefined);
    assert.strictEqual(req.user, null);
  });

  test('allows anonymous access when scheme is not Bearer, sets req.user = null', () => {
    const req = { get: () => 'Basic dXNlcjpwYXNz' };
    let nextErr = null;
    optionalAuthenticate(req, {}, (err) => {
      nextErr = err;
    });

    assert.strictEqual(nextErr, undefined);
    assert.strictEqual(req.user, null);
  });

  test('authenticates valid token and maps claims into req.user', () => {
    const req = { get: () => `Bearer ${validToken}` };
    let nextErr = null;
    optionalAuthenticate(req, {}, (err) => {
      nextErr = err;
    });

    assert.strictEqual(nextErr, undefined);
    assert.ok(req.user);
    assert.strictEqual(req.user.id, 10);
    assert.strictEqual(req.user.role, 'agency');
    assert.ok(req.user.tokenId);
  });

  test('handles invalid token by falling back to anonymous (req.user = null) without error or fabrication', () => {
    const req = { get: () => 'Bearer bogus.token.value' };
    let nextErr = null;
    optionalAuthenticate(req, {}, (err) => {
      nextErr = err;
    });

    assert.strictEqual(nextErr, undefined);
    assert.strictEqual(req.user, null);
  });

  test('handles expired token by falling back to anonymous (req.user = null) without error', () => {
    const expiredToken = jwt.sign(
      { sub: 10, role: 'agency', type: 'access' },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '-1s' },
    );
    const req = { get: () => `Bearer ${expiredToken}` };
    let nextErr = null;
    optionalAuthenticate(req, {}, (err) => {
      nextErr = err;
    });

    assert.strictEqual(nextErr, undefined);
    assert.strictEqual(req.user, null);
  });
});

describe('change password and profile validation', () => {
  test('validateChangePasswordInput succeeds with valid inputs', () => {
    const res = validateChangePasswordInput({
      currentPassword: 'oldPassword123',
      newPassword: 'newPassword123',
      confirmPassword: 'newPassword123',
    });
    assert.strictEqual(res.currentPassword, 'oldPassword123');
    assert.strictEqual(res.newPassword, 'newPassword123');
  });

  test('validateChangePasswordInput rejects missing current password or mismatched confirmation', () => {
    assert.throws(() => {
      validateChangePasswordInput({ newPassword: 'newPassword123' });
    }, /Current password is required/);

    assert.throws(() => {
      validateChangePasswordInput({
        currentPassword: 'oldPassword123',
        newPassword: 'newPassword123',
        confirmPassword: 'wrongPassword123',
      });
    }, /confirmation do not match/);
  });

  test('validateUpdateProfileInput cleans and validates name and email', () => {
    const res = validateUpdateProfileInput({
      name: '  Updated Admin  ',
      email: ' ADMIN@EXAMPLE.COM ',
    });
    assert.strictEqual(res.name, 'Updated Admin');
    assert.strictEqual(res.email, 'admin@example.com');
  });

  test('validateUpdateProfileInput throws when empty', () => {
    assert.throws(() => {
      validateUpdateProfileInput({});
    }, /At least one profile field/);
  });
});
