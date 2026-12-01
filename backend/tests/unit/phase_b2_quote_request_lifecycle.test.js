import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../../src/app.js';
import { signAccessToken } from '../../src/utils/jwt.js';
import { QuoteRequestService } from '../../src/modules/quote-requests/quote-request.service.js';
import {
  validateQuoteRequestPayload,
  validateQuoteRequestDraftCreatePayload,
  validateQuoteRequestDraftPatchPayload,
} from '../../src/modules/quote-requests/quote-request.validation.js';
import { QUOTE_SERVICE_TYPES } from '../../src/db/models/QuoteRequestService.js';

function createInMemoryModels({ failOnStep = null } = {}) {
  let nextQrId = 1;
  let nextSrvId = 100;
  let nextDestId = 200;
  let nextTravId = 300;
  let nextHistId = 400;

  const store = {
    users: new Map([
      [
        1,
        {
          id: 1,
          name: 'Alice Traveller',
          email: 'alice@example.com',
          role: 'traveller',
          status: 'active',
        },
      ],
      [
        2,
        {
          id: 2,
          name: 'Bob Traveller',
          email: 'bob@example.com',
          role: 'traveller',
          status: 'active',
        },
      ],
    ]),
    quoteRequests: [],
    services: [],
    destinations: [],
    travelers: [],
    statusHistory: [],
  };

  function cloneRow(row) {
    const plain = { ...row };
    plain.get = () => ({ ...row });
    plain.save = async () => {
      const { get: _g, save: _s, ...dataOnly } = plain;
      const idx = store.quoteRequests.findIndex((r) => r.id === plain.id);
      if (idx >= 0) store.quoteRequests[idx] = { ...store.quoteRequests[idx], ...dataOnly };
      return plain;
    };
    return plain;
  }

  function hydrate(qr) {
    if (!qr) return null;
    const obj = cloneRow(qr);
    obj.services = store.services.filter((s) => s.quoteRequestId === qr.id).map((s) => ({ ...s }));
    obj.destinations = store.destinations
      .filter((d) => d.quoteRequestId === qr.id)
      .map((d) => ({ ...d }));
    obj.travelers = store.travelers
      .filter((t) => t.quoteRequestId === qr.id)
      .map((t) => ({ ...t }));
    obj.statusHistory = store.statusHistory
      .filter((h) => h.quoteRequestId === qr.id)
      .map((h) => ({ ...h }));
    obj.traveller = store.users.get(qr.travellerId) || null;
    obj.assignments = [];
    obj.quoteRequestQuotations = [];
    obj.get = () => ({
      ...qr,
      services: obj.services,
      destinations: obj.destinations,
      travelers: obj.travelers,
      statusHistory: obj.statusHistory,
      traveller: obj.traveller,
      assignments: [],
      quoteRequestQuotations: [],
    });
    return obj;
  }

  // Snapshot-based transaction mock to test rollback atomicity
  const sequelize = {
    async transaction(fn) {
      const snap = {
        quoteRequests: structuredClone(store.quoteRequests),
        services: structuredClone(store.services),
        destinations: structuredClone(store.destinations),
        travelers: structuredClone(store.travelers),
        statusHistory: structuredClone(store.statusHistory),
      };
      try {
        return await fn({ LOCK: { UPDATE: 'UPDATE' } });
      } catch (err) {
        store.quoteRequests = snap.quoteRequests;
        store.services = snap.services;
        store.destinations = snap.destinations;
        store.travelers = snap.travelers;
        store.statusHistory = snap.statusHistory;
        throw err;
      }
    },
  };

  const models = {
    sequelize,
    store,
    User: {
      async findByPk(id) {
        return store.users.get(Number(id)) || null;
      },
      async findOrCreate({ where, defaults }) {
        for (const u of store.users.values()) {
          if (u.email === where.email) return [u, false];
        }
        const id = store.users.size + 1;
        const created = { id, email: where.email, ...defaults };
        store.users.set(id, created);
        return [created, true];
      },
    },
    Route: {
      async create(data) {
        return { id: 500, ...data };
      },
    },
    TravelRequest: {
      async create(data) {
        return { id: 600, ...data };
      },
    },
    QuoteRequest: {
      async findOne({ where }) {
        const match = store.quoteRequests.find((r) => {
          if (where.id !== undefined) return Number(r.id) === Number(where.id);
          if (where.reference_no !== undefined) return r.referenceNo === where.reference_no;
          if (where.idempotency_key !== undefined)
            return r.idempotencyKey === where.idempotency_key;
          return false;
        });
        return hydrate(match);
      },
      async findByPk(id) {
        const match = store.quoteRequests.find((r) => Number(r.id) === Number(id));
        return hydrate(match);
      },
      async create(data) {
        if (failOnStep === 'create_qr')
          throw new Error('Simulated DB failure on QuoteRequest.create');
        const row = { id: nextQrId++, ...data, createdAt: new Date(), updatedAt: new Date() };
        store.quoteRequests.push(row);
        return cloneRow(row);
      },
    },
    QuoteRequestService: {
      async bulkCreate(rows) {
        if (failOnStep === 'bulk_services') throw new Error('Simulated DB failure on services');
        const created = rows.map((r) => {
          const item = { id: nextSrvId++, ...r };
          store.services.push(item);
          return item;
        });
        return created;
      },
      async findAll({ where }) {
        const ids = where.id?.[Symbol.for('nodejs.util.inspect.custom')]
          ? []
          : Object.values(where.id || {}).flat();
        const opIn =
          Object.getOwnPropertySymbols(where.id || {}).length > 0
            ? where.id[Object.getOwnPropertySymbols(where.id)[0]]
            : ids;
        return store.services.filter(
          (s) =>
            Number(s.quoteRequestId) === Number(where.quoteRequestId) &&
            (Array.isArray(opIn) ? opIn.includes(s.id) : true),
        );
      },
      async findOne({ where }) {
        const found = store.services.find(
          (s) =>
            Number(s.id) === Number(where.id) &&
            Number(s.quoteRequestId) === Number(where.quoteRequestId),
        );
        if (!found) return null;
        return {
          ...found,
          async update(patch) {
            if (failOnStep === 'update_service') throw new Error('Simulated DB failure on update');
            Object.assign(found, patch);
            return found;
          },
        };
      },
      async destroy({ where }) {
        const idObj = where.id || {};
        const syms = Object.getOwnPropertySymbols(idObj);
        const ids = syms.length > 0 ? idObj[syms[0]] : [idObj];
        store.services = store.services.filter(
          (s) => !(Number(s.quoteRequestId) === Number(where.quoteRequestId) && ids.includes(s.id)),
        );
      },
    },
    QuoteDestination: {
      async bulkCreate(rows) {
        return rows.map((r) => {
          const item = { id: nextDestId++, ...r };
          store.destinations.push(item);
          return item;
        });
      },
      async destroy({ where }) {
        store.destinations = store.destinations.filter(
          (d) => Number(d.quoteRequestId) !== Number(where.quoteRequestId),
        );
      },
    },
    QuoteTraveler: {
      async bulkCreate(rows) {
        return rows.map((r) => {
          const item = { id: nextTravId++, ...r };
          store.travelers.push(item);
          return item;
        });
      },
      async destroy({ where }) {
        store.travelers = store.travelers.filter(
          (t) => Number(t.quoteRequestId) !== Number(where.quoteRequestId),
        );
      },
    },
    QuoteStatusHistory: {
      async create(data) {
        if (failOnStep === 'status_history') throw new Error('Simulated DB failure on history');
        const row = { id: nextHistId++, ...data, createdAt: new Date() };
        store.statusHistory.push(row);
        return row;
      },
    },
    AgencyProfile: {
      async findOne() {
        return null;
      },
    },
  };

  return models;
}

describe('Phase B2: Validation — Draft Create, Draft Patch & Submission', () => {
  test('validateQuoteRequestDraftCreatePayload supports all 6 canonical types and incomplete fields', () => {
    const draft = validateQuoteRequestDraftCreatePayload({
      services: QUOTE_SERVICE_TYPES.map((serviceType) => ({ serviceType })),
    });
    assert.strictEqual(draft.services.length, 6);
    assert.deepStrictEqual(
      draft.services.map((s) => s.serviceType),
      QUOTE_SERVICE_TYPES,
    );
    assert.strictEqual(draft.contactName, null);
    assert.strictEqual(draft.contactEmail, null);
  });

  test('validateQuoteRequestDraftCreatePayload rejects invalid serviceType', () => {
    assert.throws(
      () =>
        validateQuoteRequestDraftCreatePayload({
          services: [{ serviceType: 'helicopter_charter' }],
        }),
      /Invalid serviceType/,
    );
  });

  test('validateQuoteRequestDraftPatchPayload blocks status and travellerId tampering', () => {
    assert.throws(
      () => validateQuoteRequestDraftPatchPayload({ status: 'submitted', title: 'X' }),
      /Status cannot be changed/,
    );
    assert.throws(
      () => validateQuoteRequestDraftPatchPayload({ travellerId: 999, title: 'X' }),
      /travellerId cannot be modified/,
    );
  });

  test('validateQuoteRequestPayload rejects contradictory overall and service dates', () => {
    assert.throws(
      () =>
        validateQuoteRequestPayload({
          contactName: 'Alice',
          contactEmail: 'alice@example.com',
          startDate: '2026-08-10',
          endDate: '2026-08-05',
          services: [{ serviceType: 'blue_cruise' }],
        }),
      /endDate cannot be before startDate/,
    );

    assert.throws(
      () =>
        validateQuoteRequestPayload({
          contactName: 'Alice',
          contactEmail: 'alice@example.com',
          startDate: '2026-08-10',
          endDate: '2026-08-20',
          destinations: ['Bodrum'],
          services: [
            {
              serviceType: 'blue_cruise',
              startDate: '2026-08-01',
              endDate: '2026-08-15',
            },
          ],
        }),
      /cannot precede overallStartDate/,
    );
  });
});

describe('Phase B2: Service Lifecycle — Draft Create, Retrieve, Update, Submit & Rollback', () => {
  test('creates multi-service draft owned by authenticated user and retrieves safely', async () => {
    const models = createInMemoryModels();
    const service = new QuoteRequestService({ modelsProvider: () => models });

    const payload = validateQuoteRequestDraftCreatePayload({
      title: 'Aegean Multi-Service Draft',
      adultsCount: 2,
      childrenCount: 1,
      childrenAges: [5],
      destinations: [{ city: 'Bodrum', country: 'Türkiye' }],
      services: [
        { serviceType: 'blue_cruise', serviceData: { charterType: 'private_gulet' } },
        { serviceType: 'airport_transfer', serviceData: { airportName: 'BJV' } },
      ],
    });

    const { isDuplicate, quoteRequest } = await service.createQuoteRequestDraft({
      userId: 1,
      payload,
    });

    assert.strictEqual(isDuplicate, false);
    assert.strictEqual(quoteRequest.status, 'draft');
    assert.strictEqual(quoteRequest.travellerId, 1);
    assert.strictEqual(quoteRequest.submittedAt, null);
    assert.strictEqual(quoteRequest.services.length, 2);
    assert.strictEqual(quoteRequest.services[0].destinationCity, 'Bodrum');
    assert.strictEqual(quoteRequest.services[0].passengerCount, 3);

    // Owner can retrieve by referenceNo
    const ownView = await service.getAuthorizedQuoteRequest(quoteRequest.referenceNo, {
      id: 1,
      role: 'traveller',
    });
    assert.strictEqual(ownView.referenceNo, quoteRequest.referenceNo);

    // Another user cannot retrieve
    await assert.rejects(
      () =>
        service.getAuthorizedQuoteRequest(quoteRequest.referenceNo, {
          id: 2,
          role: 'traveller',
        }),
      /permission/i,
    );

    // Sequential numeric ID rejected for non-admin
    await assert.rejects(
      () =>
        service.getAuthorizedQuoteRequest(String(quoteRequest.id), { id: 1, role: 'traveller' }),
      /Sequential numeric IDs are not permitted/,
    );
  });

  test('draft update modifies master fields, updates/adds/removes services, and preserves omitted collections', async () => {
    const models = createInMemoryModels();
    const service = new QuoteRequestService({ modelsProvider: () => models });

    const { quoteRequest: draft1 } = await service.createQuoteRequestDraft({
      userId: 1,
      payload: validateQuoteRequestDraftCreatePayload({
        title: 'Initial Draft',
        destinations: [{ city: 'Istanbul', country: 'Türkiye' }],
        services: [
          { serviceType: 'hotel_reservation', serviceData: { city: 'Istanbul' } },
          { serviceType: 'guide_activities', serviceData: { language: 'English' } },
        ],
      }),
    });

    const { quoteRequest: draft2 } = await service.createQuoteRequestDraft({
      userId: 2,
      payload: validateQuoteRequestDraftCreatePayload({
        services: [{ serviceType: 'blue_cruise' }],
      }),
    });

    const hotelSrvId = draft1.services[0].id;
    const guideSrvId = draft1.services[1].id;
    const foreignSrvId = draft2.services[0].id;

    // Cross-request service ID update must fail
    await assert.rejects(
      () =>
        service.updateQuoteRequestDraft(draft1.id, {
          userId: 1,
          payload: validateQuoteRequestDraftPatchPayload({
            services: [{ id: foreignSrvId, serviceType: 'blue_cruise' }],
          }),
        }),
      /does not belong to this quote request/,
    );

    // Cross-request removeServiceIds must fail
    await assert.rejects(
      () =>
        service.updateQuoteRequestDraft(draft1.id, {
          userId: 1,
          payload: validateQuoteRequestDraftPatchPayload({
            removeServiceIds: [foreignSrvId],
          }),
        }),
      /do not belong to this quote request/,
    );

    // Non-owner update must fail
    await assert.rejects(
      () =>
        service.updateQuoteRequestDraft(draft1.id, {
          userId: 2,
          payload: validateQuoteRequestDraftPatchPayload({ title: 'Hijacked' }),
        }),
      /permission/i,
    );

    // Partial update without destinations/services preserves existing destinations & services
    const afterTitleOnly = await service.updateQuoteRequestDraft(draft1.id, {
      userId: 1,
      payload: validateQuoteRequestDraftPatchPayload({ title: 'Updated Title Only' }),
    });
    assert.strictEqual(afterTitleOnly.title, 'Updated Title Only');
    assert.strictEqual(afterTitleOnly.destinations.length, 1);
    assert.strictEqual(afterTitleOnly.services.length, 2);

    // Update hotel service, remove guide service, add airport_transfer
    const updated = await service.updateQuoteRequestDraft(draft1.id, {
      userId: 1,
      payload: validateQuoteRequestDraftPatchPayload({
        removeServiceIds: [guideSrvId],
        services: [
          {
            id: hotelSrvId,
            serviceType: 'hotel_reservation',
            serviceData: { city: 'Cappadocia', roomCount: 2 },
          },
          {
            serviceType: 'airport_transfer',
            serviceData: { airportName: 'Kayseri (ASR)' },
          },
        ],
      }),
    });

    assert.strictEqual(updated.services.length, 2);
    assert.ok(
      updated.services.some((s) => s.id === hotelSrvId && s.destinationCity === 'Cappadocia'),
    );
    assert.ok(updated.services.some((s) => s.serviceType === 'airport_transfer'));
    assert.ok(!updated.services.some((s) => s.id === guideSrvId));
  });

  test('submission validates business rules, transitions draft -> submitted, blocks re-edit & duplicate submit', async () => {
    const models = createInMemoryModels();
    const service = new QuoteRequestService({ modelsProvider: () => models });

    // 1. Empty draft cannot be submitted
    const { quoteRequest: emptyDraft } = await service.createQuoteRequestDraft({
      userId: 1,
      payload: validateQuoteRequestDraftCreatePayload({ title: 'Empty Draft' }),
    });
    await assert.rejects(
      () => service.submitQuoteRequestDraft(emptyDraft.id, { userId: 1 }),
      /At least one service must be selected/,
    );

    // 2. Incomplete airport_transfer draft cannot be submitted
    const { quoteRequest: badTransferDraft } = await service.createQuoteRequestDraft({
      userId: 1,
      payload: validateQuoteRequestDraftCreatePayload({
        services: [{ serviceType: 'airport_transfer', serviceData: {} }],
      }),
    });
    await assert.rejects(
      () => service.submitQuoteRequestDraft(badTransferDraft.id, { userId: 1 }),
      /Airport transfer requires an airport selection/,
    );

    // 3. Valid draft submission succeeds
    const { quoteRequest: validDraft } = await service.createQuoteRequestDraft({
      userId: 1,
      payload: validateQuoteRequestDraftCreatePayload({
        contactName: 'Alice Traveller',
        contactEmail: 'alice@example.com',
        destinations: [{ city: 'Istanbul', country: 'Türkiye' }],
        services: [
          { serviceType: 'hotel_reservation', serviceData: { city: 'Istanbul' } },
          { serviceType: 'airport_transfer', serviceData: { airportName: 'IST' } },
        ],
      }),
    });

    // Non-owner cannot submit
    await assert.rejects(
      () => service.submitQuoteRequestDraft(validDraft.id, { userId: 2 }),
      /permission/i,
    );

    const submittedRes = await service.submitQuoteRequestDraft(validDraft.id, {
      userId: 1,
      idempotencyKey: 'idem-submit-1',
    });
    assert.strictEqual(submittedRes.isDuplicate, false);
    assert.strictEqual(submittedRes.quoteRequest.status, 'submitted');
    assert.ok(submittedRes.quoteRequest.submittedAt);
    assert.strictEqual(submittedRes.quoteRequest.statusHistory.length, 2);
    assert.strictEqual(submittedRes.quoteRequest.statusHistory[1].previousStatus, 'draft');
    assert.strictEqual(submittedRes.quoteRequest.statusHistory[1].newStatus, 'submitted');

    // Same idempotencyKey returns duplicate safely
    const dupRes = await service.submitQuoteRequestDraft(validDraft.id, {
      userId: 1,
      idempotencyKey: 'idem-submit-1',
    });
    assert.strictEqual(dupRes.isDuplicate, true);
    assert.strictEqual(dupRes.quoteRequest.status, 'submitted');

    // Without matching idempotencyKey, duplicate submit is rejected (409)
    await assert.rejects(
      () => service.submitQuoteRequestDraft(validDraft.id, { userId: 1 }),
      /already in "submitted" status/,
    );

    // Submitted request cannot be edited via draft endpoint
    await assert.rejects(
      () =>
        service.updateQuoteRequestDraft(validDraft.id, {
          userId: 1,
          payload: validateQuoteRequestDraftPatchPayload({ title: 'After submit' }),
        }),
      /Only draft quote requests can be edited/,
    );

    // Admin cannot revert submitted request back to draft
    await assert.rejects(
      () => service.updateQuoteRequestStatus(validDraft.id, { newStatus: 'draft' }),
      /cannot be reverted to draft/,
    );
  });

  test('transaction rolls back cleanly on DB failure during draft creation and update', async () => {
    const failingModels = createInMemoryModels({ failOnStep: 'bulk_services' });
    const failingService = new QuoteRequestService({ modelsProvider: () => failingModels });

    await assert.rejects(
      () =>
        failingService.createQuoteRequestDraft({
          userId: 1,
          payload: validateQuoteRequestDraftCreatePayload({
            services: [{ serviceType: 'blue_cruise' }],
          }),
        }),
      /Simulated DB failure/,
    );
    assert.strictEqual(failingModels.store.quoteRequests.length, 0);
    assert.strictEqual(failingModels.store.services.length, 0);

    const updateFailModels = createInMemoryModels({ failOnStep: 'update_service' });
    const updateFailService = new QuoteRequestService({ modelsProvider: () => updateFailModels });
    const { quoteRequest: draft } = await updateFailService.createQuoteRequestDraft({
      userId: 1,
      payload: validateQuoteRequestDraftCreatePayload({
        title: 'Original Title',
        services: [{ serviceType: 'blue_cruise' }],
      }),
    });
    const srvId = draft.services[0].id;

    await assert.rejects(
      () =>
        updateFailService.updateQuoteRequestDraft(draft.id, {
          userId: 1,
          payload: validateQuoteRequestDraftPatchPayload({
            title: 'Should Rollback',
            services: [{ id: srvId, serviceType: 'blue_cruise', destinationCity: 'Bodrum' }],
          }),
        }),
      /Simulated DB failure/,
    );
    assert.strictEqual(updateFailModels.store.quoteRequests[0].title, 'Original Title');
  });
});

describe('Phase B2: HTTP Route Guards (Auth, Role & User-ID Spoofing)', () => {
  let server;
  let baseUrl;
  let agencyToken;

  test('unauthenticated and agency callers cannot create drafts', async () => {
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET || 'test_jwt_access_secret_32_characters_long_min!';
    agencyToken = signAccessToken({ id: 9201, email: 'agency@example.com', role: 'agency' });

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });

    try {
      const unauthDraft = await fetch(`${baseUrl}/api/v1/quote-requests/drafts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ services: [{ serviceType: 'blue_cruise' }] }),
      });
      assert.strictEqual(unauthDraft.status, 401);

      const unauthMainDraft = await fetch(`${baseUrl}/api/v1/quote-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'draft', services: [{ serviceType: 'blue_cruise' }] }),
      });
      assert.strictEqual(unauthMainDraft.status, 401);

      const agencyDraft = await fetch(`${baseUrl}/api/v1/quote-requests/drafts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${agencyToken}`,
        },
        body: JSON.stringify({ services: [{ serviceType: 'blue_cruise' }] }),
      });
      assert.strictEqual(agencyDraft.status, 403);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
