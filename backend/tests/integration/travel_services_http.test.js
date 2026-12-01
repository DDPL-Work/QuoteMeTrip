/**
 * HTTP Integration Tests for Travel Services CMS & Hero CTAs (Phase 1)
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

describe('HTTP Integration: Travel Services & Hero CTA CMS Routes', () => {
  let server;
  let baseUrl;
  let adminToken;
  let travellerToken;
  let agencyToken;

  before(async () => {
    process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || 'test_jwt_access_secret_32_characters_long_min!';
    process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test_jwt_refresh_secret_32_characters_long_min!';

    const models = initModels();
    await models.sequelize.query("DELETE FROM travel_services WHERE service_code = 'TEST_HELI_TOUR'");

    // Generate tokens for RBAC tests
    adminToken = signAccessToken({
      userId: 9001,
      email: 'admin_test@quotemetrip.com',
      role: 'admin',
    });

    travellerToken = signAccessToken({
      userId: 9002,
      email: 'traveller_test@quotemetrip.com',
      role: 'traveller',
    });

    agencyToken = signAccessToken({
      userId: 9003,
      email: 'agency_test@quotemetrip.com',
      role: 'agency',
    });

    // Start HTTP server on random dynamic port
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
    try {
      const models = initModels();
      await models.sequelize.query("DELETE FROM travel_services WHERE service_code = 'TEST_HELI_TOUR'");
    } catch {
      // ignore
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  // 1. PUBLIC ROUTES
  test('GET /api/v1/travel-services returns 200 with foundation services without auth', async () => {
    const res = await fetch(`${baseUrl}/api/v1/travel-services`);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 6);

    const blueCruise = body.data.find((s) => s.serviceCode === 'BLUE_CRUISE');
    assert.ok(blueCruise);
    assert.strictEqual(blueCruise.slug, 'blue-cruise');
  });

  test('GET /api/v1/travel-services/:slug returns single service or 404', async () => {
    const resSuccess = await fetch(`${baseUrl}/api/v1/travel-services/blue-cruise`);
    assert.strictEqual(resSuccess.status, 200);
    const bodySuccess = await resSuccess.json();
    assert.strictEqual(bodySuccess.success, true);
    assert.strictEqual(bodySuccess.data.serviceCode, 'BLUE_CRUISE');

    const resNotFound = await fetch(`${baseUrl}/api/v1/travel-services/definitely-non-existent-slug`);
    assert.strictEqual(resNotFound.status, 404);
  });

  test('GET /api/v1/hero-ctas returns 200 with active hero CTAs', async () => {
    const res = await fetch(`${baseUrl}/api/v1/hero-ctas`);
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 6);

    const firstCta = body.data[0];
    assert.ok(firstCta.label);
    assert.ok(firstCta.ctaCode);
  });

  // 2. ADMIN RBAC & PERMISSION PROTECTION
  test('GET /api/v1/admin/travel-services rejects unauthenticated requests with 401', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/travel-services`);
    assert.strictEqual(res.status, 401);
  });

  test('GET /api/v1/admin/travel-services rejects non-admin roles with 403', async () => {
    const resTraveller = await fetch(`${baseUrl}/api/v1/admin/travel-services`, {
      headers: { Authorization: `Bearer ${travellerToken}` },
    });
    assert.strictEqual(resTraveller.status, 403);

    const resAgency = await fetch(`${baseUrl}/api/v1/admin/travel-services`, {
      headers: { Authorization: `Bearer ${agencyToken}` },
    });
    assert.strictEqual(resAgency.status, 403);
  });

  test('GET /api/v1/admin/travel-services allows admin with 200', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/travel-services`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.strictEqual(res.status, 200);

    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(Array.isArray(body.data));
    assert.ok(body.data.length >= 6);
  });

  // 3. ADMIN CRUD OPERATIONS
  let testCreatedServiceId = null;

  test('POST /api/v1/admin/travel-services creates a new service', async () => {
    const newService = {
      serviceCode: 'TEST_HELI_TOUR',
      name: 'Helicopter Sightseeing Tour',
      slug: 'helicopter-sightseeing-tour',
      shortDescription: 'Aerial tour over Bosphorus and Cappadocia',
      description: 'Stunning luxury aerial sightseeing flight.',
      icon: 'FiNavigation',
      displayOrder: 99,
      isActive: true,
      isPublished: true,
    };

    const res = await fetch(`${baseUrl}/api/v1/admin/travel-services`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(newService),
    });

    assert.strictEqual(res.status, 201);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.serviceCode, 'TEST_HELI_TOUR');
    testCreatedServiceId = body.data.id;
  });

  test('POST /api/v1/admin/travel-services rejects duplicate code with 409 Conflict', async () => {
    const duplicate = {
      serviceCode: 'TEST_HELI_TOUR',
      name: 'Duplicate Helicopter',
      slug: 'duplicate-heli-slug',
    };

    const res = await fetch(`${baseUrl}/api/v1/admin/travel-services`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(duplicate),
    });

    assert.strictEqual(res.status, 409);
  });

  test('PATCH /api/v1/admin/travel-services/:id/status updates active/published status', async () => {
    assert.ok(testCreatedServiceId);

    const res = await fetch(`${baseUrl}/api/v1/admin/travel-services/${testCreatedServiceId}/status`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ isPublished: false }),
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.strictEqual(body.data.isPublished, false);
  });

  test('DELETE /api/v1/admin/travel-services/:id archives the test service', async () => {
    assert.ok(testCreatedServiceId);

    const res = await fetch(`${baseUrl}/api/v1/admin/travel-services/${testCreatedServiceId}`, {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
  });

  test('PUT /api/v1/admin/hero-ctas/reorder atomically updates display order', async () => {
    const res = await fetch(`${baseUrl}/api/v1/admin/hero-ctas/reorder`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        items: [
          { id: 1, displayOrder: 1 },
          { id: 2, displayOrder: 2 },
        ],
      }),
    });

    assert.strictEqual(res.status, 200);
    const body = await res.json();
    assert.strictEqual(body.success, true);
    assert.ok(Array.isArray(body.data));
  });
});

