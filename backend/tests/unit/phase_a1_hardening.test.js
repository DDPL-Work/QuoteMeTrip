import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { QUOTATION_TYPES } from '../../src/db/models/Quotation.js';
import {
  validateCreateQuotationInput,
  validatePatchQuotationInput,
} from '../../src/modules/quotations/quotation.validation.js';
import { errorHandler } from '../../src/middleware/errorHandler.js';
import { AppError } from '../../src/utils/errors.js';
import {
  createRegistrationRateLimiter,
  createQuoteRequestRateLimiter,
} from '../../src/middleware/rateLimiter.js';
import authRoutes from '../../src/modules/auth/auth.routes.js';
import { quoteRequestPublicRoutes } from '../../src/modules/quote-requests/quote-request.routes.js';

const EXPECTED_QUOTATION_TYPES = [
  'blue_cruise',
  'full_package',
  'hotel_only',
  'vehicle_driver',
  'guide_activities',
  'package',
  'custom',
  'itemized',
];

function makeValidItem() {
  return {
    itemType: 'hotel',
    title: 'Boutique Stay',
    quantity: 1,
    unitPrice: 250,
  };
}

describe('Phase A.1 F-06: Quotation ENUM alignment', () => {
  test('QUOTATION_TYPES matches migration 202611170007 canonical enum values', () => {
    assert.deepStrictEqual([...QUOTATION_TYPES].sort(), [...EXPECTED_QUOTATION_TYPES].sort());
  });

  test('validateCreateQuotationInput accepts all 8 canonical quotation types', () => {
    for (const quotationType of EXPECTED_QUOTATION_TYPES) {
      const result = validateCreateQuotationInput({
        quotationType,
        items: [makeValidItem()],
      });
      assert.strictEqual(result.quotationType, quotationType);
    }
  });

  test('validatePatchQuotationInput accepts all 8 canonical quotation types', () => {
    for (const quotationType of EXPECTED_QUOTATION_TYPES) {
      const result = validatePatchQuotationInput({ quotationType });
      assert.strictEqual(result.quotationType, quotationType);
    }
  });

  test('quotation validation rejects invalid quotationType values', () => {
    for (const badType of ['unknown_type', 'flight_only', '', null, 123]) {
      assert.throws(
        () =>
          validateCreateQuotationInput({
            quotationType: badType,
            items: [makeValidItem()],
          }),
        /quotationType must be one of/,
      );
      assert.throws(
        () => validatePatchQuotationInput({ quotationType: badType }),
        /quotationType must be one of|Nothing to update/,
      );
    }
  });
});

describe('Phase A.1 F-07: Staging and production 500 error masking', () => {
  function createMockRes() {
    return {
      statusCode: 200,
      headers: {},
      body: null,
      setHeader(name, value) {
        this.headers[name.toLowerCase()] = value;
      },
      getHeader(name) {
        return this.headers[name.toLowerCase()];
      },
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(payload) {
        this.body = payload;
        return this;
      },
    };
  }

  function createMockReq() {
    return {
      id: 'req-test-123',
      originalUrl: '/api/v1/test',
      url: '/api/v1/test',
      method: 'GET',
      headers: {},
    };
  }

  test('masks unhandled 500 error messages in staging and production', () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      for (const env of ['staging', 'production']) {
        process.env.NODE_ENV = env;
        const res = createMockRes();
        errorHandler(
          new Error('SELECT * FROM users WHERE secret_token = "leak"'),
          createMockReq(),
          res,
          () => {},
        );
        assert.strictEqual(res.statusCode, 500);
        assert.strictEqual(res.body.success, false);
        assert.strictEqual(res.body.error.code, 'INTERNAL_ERROR');
        assert.strictEqual(
          res.body.error.message,
          'An unexpected error occurred. Please try again later.',
        );
        assert.ok(!JSON.stringify(res.body).includes('secret_token'));
      }
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  test('preserves 4xx AppError messages in staging and raw 500 messages in development', () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'staging';
      const clientRes = createMockRes();
      errorHandler(
        new AppError('Invalid destination format', { statusCode: 400, code: 'VALIDATION_ERROR' }),
        createMockReq(),
        clientRes,
        () => {},
      );
      assert.strictEqual(clientRes.statusCode, 400);
      assert.strictEqual(clientRes.body.error.message, 'Invalid destination format');

      process.env.NODE_ENV = 'development';
      const devRes = createMockRes();
      errorHandler(new Error('Detailed dev error'), createMockReq(), devRes, () => {});
      assert.strictEqual(devRes.statusCode, 500);
      assert.strictEqual(devRes.body.error.message, 'Detailed dev error');
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});

describe('Phase A.1 F-08: Rate limiting on registration and quote requests', () => {
  async function withTestServer(app, fn) {
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
      await fn(`http://127.0.0.1:${port}`);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }

  test('createRegistrationRateLimiter enforces max and returns 429', async () => {
    const app = express();
    app.post('/reg', createRegistrationRateLimiter({ max: 2, windowMs: 60_000 }), (req, res) => {
      res.status(201).json({ success: true });
    });

    await withTestServer(app, async (baseUrl) => {
      const r1 = await fetch(`${baseUrl}/reg`, { method: 'POST' });
      const r2 = await fetch(`${baseUrl}/reg`, { method: 'POST' });
      const r3 = await fetch(`${baseUrl}/reg`, { method: 'POST' });
      const body3 = await r3.json();

      assert.strictEqual(r1.status, 201);
      assert.strictEqual(r2.status, 201);
      assert.strictEqual(r3.status, 429);
      assert.strictEqual(body3.success, false);
      assert.strictEqual(body3.error.code, 'AUTH_RATE_LIMITED');
    });
  });

  test('createQuoteRequestRateLimiter enforces max and returns 429', async () => {
    const app = express();
    app.post('/quotes', createQuoteRequestRateLimiter({ max: 2, windowMs: 60_000 }), (req, res) => {
      res.status(201).json({ success: true });
    });

    await withTestServer(app, async (baseUrl) => {
      const r1 = await fetch(`${baseUrl}/quotes`, { method: 'POST' });
      const r2 = await fetch(`${baseUrl}/quotes`, { method: 'POST' });
      const r3 = await fetch(`${baseUrl}/quotes`, { method: 'POST' });
      const body3 = await r3.json();

      assert.strictEqual(r1.status, 201);
      assert.strictEqual(r2.status, 201);
      assert.strictEqual(r3.status, 429);
      assert.strictEqual(body3.success, false);
      assert.strictEqual(body3.error.code, 'TOO_MANY_REQUESTS');
    });
  });

  test('authRoutes and quoteRequestPublicRoutes attach rateLimit middleware to target POST routes', () => {
    const travellerRegLayer = authRoutes.stack.find(
      (layer) => layer.route?.path === '/register/traveller' && layer.route?.methods?.post,
    );
    const agencyRegLayer = authRoutes.stack.find(
      (layer) => layer.route?.path === '/register/agency' && layer.route?.methods?.post,
    );
    const quotePostLayer = quoteRequestPublicRoutes.stack.find(
      (layer) => layer.route?.path === '/' && layer.route?.methods?.post,
    );

    assert.ok(travellerRegLayer, '/register/traveller POST route must exist');
    assert.ok(agencyRegLayer, '/register/agency POST route must exist');
    assert.ok(quotePostLayer, 'POST / quote-request route must exist');

    assert.ok(
      travellerRegLayer.route.stack.length >= 2,
      '/register/traveller should have rate limiter middleware before controller',
    );
    assert.ok(
      agencyRegLayer.route.stack.length >= 2,
      '/register/agency should have rate limiter middleware before controller',
    );
    assert.ok(
      quotePostLayer.route.stack.length >= 3,
      'POST / quote-request should have rate limiter + optionalAuthenticate + handler',
    );
  });
});
