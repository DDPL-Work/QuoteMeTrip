/**
 * HTTP Integration Tests for Quote Requests 2.0 (Phase 2)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import assert from 'node:assert';
import http from 'node:http';
import { describe, test, before, after } from 'node:test';

import app from '../../src/app.js';
import { signAccessToken } from '../../src/utils/jwt.js';
import { initModels } from '../../src/db/models/index.js';

describe('HTTP Integration: Quote Requests 2.0 API', () => {
  let server;
  let baseUrl;
  let adminToken;
  let travellerToken;
  let agencyToken;
  let createdReferenceNo;
  let createdId;

  before(async () => {
    process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test_jwt_access_secret_32_characters_long_min!';
    process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test_jwt_refresh_secret_32_characters_long_min!';

    initModels();

    adminToken = signAccessToken({
      id: 9101,
      email: 'admin_quotes@quotemetrip.com',
      role: 'admin',
    });

    travellerToken = signAccessToken({
      id: 9102,
      email: 'traveller_quotes@quotemetrip.com',
      role: 'traveller',
    });

    agencyToken = signAccessToken({
      id: 9103,
      email: 'agency_quotes@quotemetrip.com',
      role: 'agency',
    });

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  // 1. PUBLIC SUBMISSION
  test('POST /api/v1/quote-requests creates a new multi-service quote request', async () => {
    const payload = {
      contactName: 'Selim Demir',
      contactEmail: 'selim@example.com',
      contactPhone: '+90 532 999 8877',
      startDate: '2026-08-10',
      endDate: '2026-08-20',
      totalDays: 10,
      adultsCount: 2,
      childrenCount: 1,
      childrenAges: [8],
      preferredCurrency: 'EUR',
      estimatedBudget: 3500,
      specialRequirements: 'Vegetarian meals on cruise and high floor hotel room.',
      destinations: [
        { city: 'Istanbul', country: 'Türkiye' },
        { city: 'Bodrum', country: 'Türkiye' },
      ],
      services: [
        {
          serviceType: 'hotel_reservation',
          serviceData: {
            city: 'Istanbul',
            roomType: 'Deluxe Bosphorus View',
            rooms: 1,
            hotelCategory: '5_star',
          },
        },
        {
          serviceType: 'blue_cruise',
          serviceData: {
            cabinType: 'Private Gulet Charter',
            days: 4,
            nights: 3,
            departurePort: 'Bodrum',
          },
        },
      ],
    };

    const res = await fetch(`${baseUrl}/api/v1/quote-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.isDuplicate, false);
    assert.ok(body.data.referenceNo);
    assert.match(body.data.referenceNo, /^QMT-\d{8}-[A-F0-9]{4}$/);
    assert.strictEqual(body.data.status, 'submitted');
    assert.strictEqual(body.data.services.length, 2);
    assert.strictEqual(body.data.destinations.length, 2);

    createdReferenceNo = body.data.referenceNo;
    createdId = body.data.id;
  });

  // 2. IDEMPOTENCY
  test('POST /api/v1/quote-requests enforces idempotency with duplicate key', async () => {
    const idempotencyKey = `idem-test-key-${Date.now()}`;
    const payload = {
      contactName: 'Idem User',
      contactEmail: 'idem@example.com',
      startDate: '2026-09-01',
      totalDays: 5,
      adultsCount: 1,
      destinations: [{ city: 'Antalya' }],
      services: [
        {
          serviceType: 'airport_transfer',
          serviceData: {
            airport: 'Antalya Airport (AYT)',
            transferDirection: 'round_trip',
          },
        },
      ],
    };

    const resFirst = await fetch(`${baseUrl}/api/v1/quote-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });
    assert.strictEqual(resFirst.status, 201);
    const bodyFirst = await resFirst.json();
    assert.strictEqual(bodyFirst.isDuplicate, false);

    // Replay exact same request with same key
    const resSecond = await fetch(`${baseUrl}/api/v1/quote-requests`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(payload),
    });
    assert.strictEqual(resSecond.status, 200);
    const bodySecond = await resSecond.json();
    assert.strictEqual(bodySecond.isDuplicate, true);
    assert.strictEqual(bodySecond.data.referenceNo, bodyFirst.data.referenceNo);
    assert.strictEqual(bodySecond.data.id, bodyFirst.data.id);
  });

  // 3. RETRIEVAL BY REFERENCE (SECURED)
  test('GET /api/v1/quote-requests/:reference rejects unauthenticated with 401 and numeric IDs with 403', async () => {
    assert.ok(createdReferenceNo);
    const unauthRes = await fetch(`${baseUrl}/api/v1/quote-requests/${createdReferenceNo}`);
    assert.strictEqual(unauthRes.status, 401);

    const numRes = await fetch(`${baseUrl}/api/v1/quote-requests/${createdId}`, {
      headers: { Authorization: `Bearer ${travellerToken}` },
    });
    assert.strictEqual(numRes.status, 403);
  });

  test('GET /api/v1/quote-requests/:reference returns full composite request for authorized admin', async () => {
    assert.ok(createdReferenceNo);
    const res = await fetch(`${baseUrl}/api/v1/quote-requests/${createdReferenceNo}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.referenceNo, createdReferenceNo);
    assert.strictEqual(body.data.services.length, 2);
    assert.ok(body.data.statusHistory.length >= 1);
  });

  // 4. AUTHENTICATED MY REQUESTS
  test('GET /api/v1/quote-requests/my returns traveller quote requests', async () => {
    const res = await fetch(`${baseUrl}/api/v1/quote-requests/my`, {
      headers: {
        Authorization: `Bearer ${travellerToken}`,
      },
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(Array.isArray(body.data));
  });

  // 5. ADMIN RBAC & VISIBILITY
  test('GET /api/v1/admin/quote-requests rejects unauthenticated with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/quote-requests`);
    assert.strictEqual(res.status, 401);
  });

  test('GET /api/v1/admin/quote-requests rejects non-admin with 403', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/quote-requests`, {
      headers: { Authorization: `Bearer ${agencyToken}` },
    });
    assert.strictEqual(res.status, 403);
  });

  test('GET /api/v1/admin/quote-requests allows admin with 200 and pagination', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/quote-requests`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(Array.isArray(body.data.items));
    assert.ok(body.data.total >= 1);

    const found = body.data.items.find((item) => item.referenceNo === createdReferenceNo);
    assert.ok(found);
  });

  // 6. ADMIN STATUS UPDATE
  test('PATCH /api/v1/admin/quote-requests/:id/status updates status and creates history', async () => {
    assert.ok(createdId);
    const res = await fetch(`${baseUrl}/api/v1/admin/quote-requests/${createdId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        status: 'matching',
        reason: 'Assigned to Aegean regional partner agencies',
      }),
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.status, 'matching');

    // Verify status history (authorized admin)
    const histRes = await fetch(`${baseUrl}/api/v1/quote-requests/${createdReferenceNo}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const histBody = await histRes.json();
    const latestHistory = histBody.data.statusHistory.slice(-1)[0];
    assert.strictEqual(latestHistory.newStatus, 'matching');
    assert.strictEqual(latestHistory.reason, 'Assigned to Aegean regional partner agencies');
  });
});
