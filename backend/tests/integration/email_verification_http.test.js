/**
 * HTTP Integration Tests for Email Verification & Route Protection.
 *
 * Exercises the full Express HTTP server pipeline using real TCP sockets and native fetch():
 * - Real HTTP headers, routing, body parsing, correlation IDs
 * - Full middleware stack: authenticate -> authorize -> requireVerifiedEmail -> controller
 * - Unauthenticated (401), unverified (403), unauthorized role (403), verified (proceeds)
 * - Admin RBAC bypass
 * - Database lookup failures handled gracefully
 * - Public auth routes (send-verification-otp, verify-email) functionality
 */

import assert from 'node:assert';
import http from 'node:http';
import { describe, test, before, after } from 'node:test';

import app from '../../src/app.js';
import { signAccessToken } from '../../src/utils/jwt.js';
import { initModels } from '../../src/db/models/index.js';
import { AUTH_ERROR_CODES } from '../../src/modules/auth/auth.constants.js';

describe('HTTP Integration: Email Verification & Protected Business Routes', () => {
  let server;
  let baseUrl;
  let originalFindByPk;
  let originalFindOne;
  const mockUsers = new Map();
  let dbErrorMode = false;

  before(async () => {
    // Ensure test environment JWT secrets
    process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test_jwt_access_secret_32_characters_long_min!';
    process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test_jwt_refresh_secret_32_characters_long_min!';

    // Mock models.User.findByPk and findOne to control authoritative DB state
    const models = initModels();
    if (models.User) {
      originalFindByPk = models.User.findByPk;
      originalFindOne = models.User.findOne;

      models.User.findByPk = async (id, _options) => {
        if (dbErrorMode) {
          throw new Error('Database connection lost (simulated)');
        }
        return mockUsers.get(Number(id)) || null;
      };

      models.User.findOne = async ({ where }) => {
        if (dbErrorMode) {
          throw new Error('Database connection lost (simulated)');
        }
        if (where?.email) {
          for (const user of mockUsers.values()) {
            if (user.email === where.email) return user;
          }
        }
        return null;
      };
    }

    if (models.EmailVerification) {
      models.EmailVerification.findOne = async () => null;
      models.EmailVerification.create = async () => ({ id: 1 });
      models.EmailVerification.update = async () => [1];
    }

    // Bind real Express HTTP server to random ephemeral port
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const port = server.address().port;
        baseUrl = `http://127.0.0.1:${port}/api/v1`;
        resolve();
      });
    });
  });

  after(async () => {
    const models = initModels();
    if (models.User) {
      if (originalFindByPk) models.User.findByPk = originalFindByPk;
      if (originalFindOne) models.User.findOne = originalFindOne;
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  // 1. Unauthenticated request
  test('POST /quotations/:id/accept rejects unauthenticated request with 401', async () => {
    const res = await fetch(`${baseUrl}/quotations/1/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    });

    assert.strictEqual(res.status, 401);
    const body = await res.json();
    assert.strictEqual(body.error?.code, AUTH_ERROR_CODES.UNAUTHORIZED);
  });

  // 2. Unverified traveller request
  test('POST /quotations/:id/accept rejects unverified traveller with 403 AUTH_EMAIL_NOT_VERIFIED', async () => {
    const userId = 101;
    mockUsers.set(userId, {
      id: userId,
      role: 'traveller',
      status: 'active',
      isEmailVerified: false,
    });

    const token = signAccessToken({ id: userId, role: 'traveller' });
    const res = await fetch(`${baseUrl}/quotations/1/accept`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.error?.code, AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED);
  });

  // 3. Unverified agency request on onboarding submit
  test('POST /agency/onboarding/submit rejects unverified agency with 403 AUTH_EMAIL_NOT_VERIFIED', async () => {
    const userId = 201;
    mockUsers.set(userId, {
      id: userId,
      role: 'agency',
      status: 'active',
      isEmailVerified: false,
    });

    const token = signAccessToken({ id: userId, role: 'agency' });
    const res = await fetch(`${baseUrl}/agency/onboarding/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.error?.code, AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED);
  });

  // 4. Role authorization check: traveller accessing agency endpoint
  test('POST /agency/onboarding/submit rejects wrong role with 403 AUTH_FORBIDDEN', async () => {
    const userId = 301;
    mockUsers.set(userId, {
      id: userId,
      role: 'traveller',
      status: 'active',
      isEmailVerified: true,
    });

    const token = signAccessToken({ id: userId, role: 'traveller' });
    const res = await fetch(`${baseUrl}/agency/onboarding/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });

    assert.strictEqual(res.status, 403);
    const body = await res.json();
    assert.strictEqual(body.error?.code, AUTH_ERROR_CODES.FORBIDDEN);
  });

  // 5. Verified traveller passes verification check on PATCH /jobs/:id/status
  test('PATCH /jobs/:id/status allows verified user through verification middleware', async () => {
    const userId = 401;
    mockUsers.set(userId, {
      id: userId,
      role: 'traveller',
      status: 'active',
      isEmailVerified: true,
    });

    const token = signAccessToken({ id: userId, role: 'traveller' });
    const res = await fetch(`${baseUrl}/jobs/999/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: 'completed' }),
    });

    // Verification middleware passed; downstream controller returns 404 (or 400) because job 999 doesn't exist
    assert.notStrictEqual(res.status, 401);
    const body = await res.json();
    assert.notStrictEqual(body.error?.code, AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED);
  });

  // 6. Admin unconditionally bypasses verification on protected routes
  test('PATCH /jobs/:id/status allows admin to bypass email verification check', async () => {
    const adminId = 1;
    mockUsers.set(adminId, {
      id: adminId,
      role: 'admin',
      status: 'active',
      isEmailVerified: false, // Even if unverified in DB, admin bypasses
    });

    const token = signAccessToken({ id: adminId, role: 'admin' });
    const res = await fetch(`${baseUrl}/jobs/999/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ status: 'completed' }),
    });

    assert.notStrictEqual(res.status, 401);
    const body = await res.json();
    assert.notStrictEqual(body.error?.code, AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED);
  });

  // 7. Database lookup failure handled gracefully
  test('Database lookup failure results in 500 error without server crash', async () => {
    const userId = 501;
    const token = signAccessToken({ id: userId, role: 'traveller' });

    dbErrorMode = true;
    try {
      const res = await fetch(`${baseUrl}/quotations/1/accept`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      assert.strictEqual(res.status, 500);
      const body = await res.json();
      assert.ok(body.error);
    } finally {
      dbErrorMode = false;
    }
  });

  // 8. Public authentication endpoint continues to work
  test('POST /auth/send-verification-otp validates input and responds with 200', async () => {
    const res = await fetch(`${baseUrl}/auth/send-verification-otp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test.integration@example.com' }),
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.ok(body.message);
  });
});

