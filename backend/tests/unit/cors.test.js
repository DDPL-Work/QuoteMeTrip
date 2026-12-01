import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert';
import express from 'express';
import cors from 'cors';
import { isAllowedOrigin, corsOptions } from '../../src/config/cors.js';

describe('CORS configuration', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) delete process.env[key];
    }
    Object.assign(process.env, originalEnv);
  });

  it('allows non-browser requests without origin header', (t, done) => {
    corsOptions.origin(undefined, (err, allow) => {
      assert.strictEqual(err, null);
      assert.strictEqual(allow, true);
      done();
    });
  });

  it('enforces credentials: true in corsOptions', () => {
    assert.strictEqual(corsOptions.credentials, true);
  });

  it('allows standard localhost and 127.0.0.1 origins in development/test', () => {
    process.env.NODE_ENV = 'development';
    assert.strictEqual(isAllowedOrigin('http://localhost:5173'), true);
    assert.strictEqual(isAllowedOrigin('http://localhost:5174'), true);
    assert.strictEqual(isAllowedOrigin('http://localhost:5175'), true);
    assert.strictEqual(isAllowedOrigin('http://127.0.0.1:5173'), true);
  });

  it('allows approved staging origins and rejects unauthorized origins in staging', () => {
    process.env.NODE_ENV = 'staging';
    delete process.env.WEB_TRAVELLER_URL;
    delete process.env.CORS_ALLOWED_ORIGINS;

    assert.strictEqual(isAllowedOrigin('https://staging.quotemetrip.com'), true);
    assert.strictEqual(isAllowedOrigin('https://agency-staging.quotemetrip.com'), true);
    assert.strictEqual(isAllowedOrigin('https://admin-staging.quotemetrip.com'), true);

    // Reject unauthorized & wildcard third-party origins in staging
    assert.strictEqual(isAllowedOrigin('https://evil-attacker.com'), false);
    assert.strictEqual(isAllowedOrigin('https://attacker-preview.vercel.app'), false);
    assert.strictEqual(isAllowedOrigin('https://attacker.onrender.com'), false);
    assert.strictEqual(isAllowedOrigin('http://localhost:5173'), false);
  });

  it('allows approved production origins and rejects unauthorized origins in production', () => {
    process.env.NODE_ENV = 'production';
    assert.strictEqual(isAllowedOrigin('https://quotemetrip.com'), true);
    assert.strictEqual(isAllowedOrigin('https://www.quotemetrip.com'), true);
    assert.strictEqual(isAllowedOrigin('https://quote-me-trip-omega.vercel.app'), true);
    assert.strictEqual(isAllowedOrigin('https://quotemetrip.onrender.com'), true);

    assert.strictEqual(isAllowedOrigin('https://evil-attacker.com'), false);
    assert.strictEqual(isAllowedOrigin('https://untrusted-app.vercel.app'), false);
    assert.strictEqual(isAllowedOrigin('https://untrusted-app.onrender.com'), false);
  });

  it('supports explicitly configured CORS_ALLOWED_ORIGINS', () => {
    process.env.NODE_ENV = 'staging';
    process.env.CORS_ALLOWED_ORIGINS = 'https://custom-staging.example.com';
    assert.strictEqual(isAllowedOrigin('https://custom-staging.example.com'), true);
  });

  it('corsOptions rejects unauthorized origin in callback when in staging', (t, done) => {
    process.env.NODE_ENV = 'staging';
    corsOptions.origin('https://evil-attacker.com', (err, allow) => {
      assert.ok(err instanceof Error);
      assert.match(err.message, /Not allowed by CORS/);
      assert.strictEqual(allow, undefined);
      done();
    });
  });

  it('permits both idempotency headers alongside existing allowedHeaders', () => {
    const expectedHeaders = [
      'Content-Type',
      'Authorization',
      'X-Requested-With',
      'Accept',
      'Origin',
      'x-request-id',
      'Idempotency-Key',
      'X-Idempotency-Key',
    ];
    for (const header of expectedHeaders) {
      assert.ok(
        corsOptions.allowedHeaders.includes(header),
        `Expected allowedHeaders to include ${header}`
      );
    }
    assert.deepStrictEqual(corsOptions.exposedHeaders, ['x-request-id', 'Content-Disposition']);
  });

  it('handles OPTIONS preflight with idempotency headers for approved staging origin and rejects unauthorized origin', async () => {
    process.env.NODE_ENV = 'staging';
    const app = express();
    app.use(cors(corsOptions));
    app.options('*', cors(corsOptions));
    app.post('/api/v1/test', (req, res) => res.json({ ok: true }));
    app.use((err, req, res, _next) => {
      res.status(403).json({ error: err.message });
    });

    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const { port } = server.address();
      const baseUrl = `http://127.0.0.1:${port}`;

      const allowedRes = await fetch(`${baseUrl}/api/v1/test`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://staging.quotemetrip.com',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers':
            'Content-Type, Authorization, x-request-id, Idempotency-Key, X-Idempotency-Key',
        },
      });

      assert.strictEqual(allowedRes.status, 204);
      assert.strictEqual(
        allowedRes.headers.get('access-control-allow-origin'),
        'https://staging.quotemetrip.com'
      );
      assert.strictEqual(allowedRes.headers.get('access-control-allow-credentials'), 'true');
      const allowHeaders = (allowedRes.headers.get('access-control-allow-headers') || '').toLowerCase();
      assert.ok(allowHeaders.includes('idempotency-key'));
      assert.ok(allowHeaders.includes('x-idempotency-key'));
      assert.ok(allowHeaders.includes('authorization'));
      assert.ok(allowHeaders.includes('content-type'));
      assert.ok(allowHeaders.includes('x-request-id'));

      const blockedRes = await fetch(`${baseUrl}/api/v1/test`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil-attacker.com',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Headers': 'Content-Type, Idempotency-Key',
        },
      });

      assert.strictEqual(blockedRes.status, 403);
      assert.strictEqual(blockedRes.headers.get('access-control-allow-origin'), null);
    } finally {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});
