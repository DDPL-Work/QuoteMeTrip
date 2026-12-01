import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import app from '../../src/app.js';
import { signAccessToken } from '../../src/utils/jwt.js';
import {
  PartnerMatchingService,
  scopeQuoteRequestToAssignment,
} from '../../src/modules/quote-requests/partner-matching.service.js';
import { QuoteRequestService } from '../../src/modules/quote-requests/quote-request.service.js';

function createB4MockModels({ failOnStep = null } = {}) {
  let nextAssignId = 1;
  let nextLinkId = 100;

  const store = {
    quoteRequests: [
      {
        id: 10,
        referenceNo: 'QMT-20261128-B410',
        travellerId: 1,
        status: 'submitted',
        contactName: 'Alice Traveller',
        contactEmail: 'secret-alice@example.com',
        contactPhone: '+90-555-SECRET',
        travelRequestId: null,
        destinations: [{ id: 1, quoteRequestId: 10, city: 'Istanbul', country: 'Türkiye' }],
        services: [
          {
            id: 101,
            quoteRequestId: 10,
            serviceType: 'hotel_reservation',
            destinationCity: 'Istanbul',
            passengerCount: 2,
          },
          {
            id: 102,
            quoteRequestId: 10,
            serviceType: 'airport_transfer',
            destinationCity: 'Istanbul',
            passengerCount: 2,
          },
          {
            id: 103,
            quoteRequestId: 10,
            serviceType: 'vehicle_with_driver',
            destinationCity: 'Cappadocia',
            passengerCount: 2,
          },
        ],
      },
      {
        id: 11,
        referenceNo: 'QMT-20261128-DFT11',
        travellerId: 1,
        status: 'draft',
        contactName: 'Alice Traveller',
        contactEmail: 'secret-alice@example.com',
        destinations: [],
        services: [
          {
            id: 201,
            quoteRequestId: 11,
            serviceType: 'blue_cruise',
            destinationCity: 'Bodrum',
            passengerCount: 4,
          },
        ],
      },
    ],
    agencies: [
      {
        id: 50,
        userId: 500,
        agencyName: 'Istanbul Stay & Transfer Co',
        contactPerson: 'Mert',
        city: 'Istanbul',
        country: 'Türkiye',
        status: 'approved',
        isAcceptingRequests: true,
        user: { id: 500, status: 'active', role: 'agency' },
        capabilities: [
          { serviceType: 'hotel', isEnabled: true },
          { serviceType: 'vehicle', isEnabled: true },
          { serviceType: 'driver', isEnabled: true },
        ],
        coverages: [{ locationName: 'Istanbul' }],
        memberships: [
          {
            status: 'active',
            startsAt: new Date(Date.now() - 86400000),
            endsAt: new Date(Date.now() + 86400000 * 30),
          },
        ],
      },
      {
        id: 51,
        userId: 501,
        agencyName: 'Cappadocia Chauffeur Ltd',
        contactPerson: 'Selin',
        city: 'Cappadocia',
        country: 'Türkiye',
        status: 'approved',
        isAcceptingRequests: true,
        user: { id: 501, status: 'active', role: 'agency' },
        capabilities: [
          { serviceType: 'vehicle', isEnabled: true },
          { serviceType: 'driver', isEnabled: true },
        ],
        coverages: [{ locationName: 'Cappadocia' }],
        memberships: [
          {
            status: 'active',
            startsAt: new Date(Date.now() - 86400000),
            endsAt: new Date(Date.now() + 86400000 * 30),
          },
        ],
      },
      {
        id: 52,
        userId: 502,
        agencyName: 'Paused Agency',
        city: 'Istanbul',
        country: 'Türkiye',
        status: 'approved',
        isAcceptingRequests: false,
        user: { id: 502, status: 'active', role: 'agency' },
        capabilities: [{ serviceType: 'full_package', isEnabled: true }],
        coverages: [{ locationName: 'Istanbul' }],
        memberships: [
          {
            status: 'active',
            startsAt: new Date(Date.now() - 86400000),
            endsAt: new Date(Date.now() + 86400000 * 30),
          },
        ],
      },
      {
        id: 53,
        userId: 503,
        agencyName: 'Pending Agency',
        city: 'Istanbul',
        country: 'Türkiye',
        status: 'pending',
        isAcceptingRequests: true,
        user: { id: 503, status: 'active', role: 'agency' },
        capabilities: [{ serviceType: 'full_package', isEnabled: true }],
        coverages: [{ locationName: 'Istanbul' }],
        memberships: [],
      },
      {
        id: 54,
        userId: 504,
        agencyName: 'Inactive User Agency',
        city: 'Istanbul',
        country: 'Türkiye',
        status: 'approved',
        isAcceptingRequests: true,
        user: { id: 504, status: 'suspended', role: 'agency' },
        capabilities: [{ serviceType: 'full_package', isEnabled: true }],
        coverages: [{ locationName: 'Istanbul' }],
        memberships: [],
      },
    ],
    assignments: [],
    assignmentServices: [],
  };

  function wrapQuoteRequest(qr) {
    if (!qr) return null;
    const obj = { ...qr };
    obj.get = () => ({ ...qr });
    obj.update = async (patch) => {
      Object.assign(qr, patch);
      Object.assign(obj, patch);
      return obj;
    };
    return obj;
  }

  function wrapAssignment(a) {
    if (!a) return null;
    const links = store.assignmentServices.filter((l) => l.quoteAssignmentId === a.id);
    const qr = store.quoteRequests.find((q) => q.id === a.quoteRequestId);
    const assignedServices = qr
      ? qr.services.filter((s) => links.some((l) => l.quoteRequestServiceId === s.id))
      : [];
    const obj = {
      ...a,
      serviceLinks: links,
      assignedServices,
      quoteRequest: qr ? { ...qr } : null,
      partner: store.agencies.find((ag) => ag.id === a.partnerId) || null,
    };
    obj.get = () => ({
      ...a,
      serviceLinks: links,
      assignedServices,
      quoteRequest: qr ? { ...qr } : null,
      partner: obj.partner,
    });
    obj.update = async (patch) => {
      Object.assign(a, patch);
      Object.assign(obj, patch);
      return obj;
    };
    return obj;
  }

  const sequelize = {
    async transaction(fn) {
      const snap = {
        quoteRequests: structuredClone(store.quoteRequests),
        assignments: structuredClone(store.assignments),
        assignmentServices: structuredClone(store.assignmentServices),
      };
      try {
        return await fn({ LOCK: { UPDATE: 'UPDATE' } });
      } catch (err) {
        store.quoteRequests = snap.quoteRequests;
        store.assignments = snap.assignments;
        store.assignmentServices = snap.assignmentServices;
        throw err;
      }
    },
  };

  const models = {
    sequelize,
    store,
    QuoteRequest: {
      async findByPk(id) {
        return wrapQuoteRequest(store.quoteRequests.find((q) => Number(q.id) === Number(id)));
      },
      async findOne({ where }) {
        const match = store.quoteRequests.find((q) =>
          where.id !== undefined
            ? Number(q.id) === Number(where.id)
            : q.referenceNo === where.reference_no,
        );
        if (!match) return null;
        const wrapped = wrapQuoteRequest(match);
        wrapped.assignments = store.assignments
          .filter((a) => a.quoteRequestId === match.id)
          .map((a) => wrapAssignment(a));
        wrapped.quoteRequestQuotations = [];
        wrapped.traveller = { id: 1, name: 'Alice Traveller', email: 'secret-alice@example.com' };
        wrapped.get = () => ({
          ...match,
          assignments: wrapped.assignments.map((a) => a.get()),
          quoteRequestQuotations: [],
          traveller: wrapped.traveller,
        });
        return wrapped;
      },
    },
    QuoteRequestService: {},
    QuoteDestination: {},
    QuoteTraveler: {},
    QuoteStatusHistory: {},
    User: {},
    AgencyCapability: {},
    AgencyCoverage: {},
    AgencyMembership: {},
    TravelService: {},
    Quotation: {},
    QuotationItem: {},
    QuotationStatusHistory: {},
    Attachment: {},
    TravelRequestAgency: {
      async findOrCreate() {
        return [{}, false];
      },
    },
    AgencyProfile: {
      async findAll() {
        return store.agencies.filter(
          (ag) => ag.status === 'approved' && ag.user?.status === 'active',
        );
      },
      async findByPk(id) {
        return store.agencies.find((ag) => Number(ag.id) === Number(id)) || null;
      },
      async findOne({ where }) {
        return store.agencies.find((ag) => Number(ag.userId) === Number(where.userId)) || null;
      },
    },
    QuoteAssignment: {
      async count({ where }) {
        return store.assignments.filter((a) => Number(a.partnerId) === Number(where.partnerId))
          .length;
      },
      async findOrCreate({ where, defaults }) {
        const existing = store.assignments.find(
          (a) =>
            Number(a.quoteRequestId) === Number(where.quoteRequestId) &&
            Number(a.partnerId) === Number(where.partnerId),
        );
        if (existing) return [wrapAssignment(existing), false];
        const created = { id: nextAssignId++, ...where, ...defaults };
        store.assignments.push(created);
        return [wrapAssignment(created), true];
      },
      async findAll({ where }) {
        return store.assignments
          .filter((a) => Number(a.quoteRequestId) === Number(where.quoteRequestId))
          .map(wrapAssignment);
      },
      async findAndCountAll({ where }) {
        const matched = store.assignments
          .filter((a) => Number(a.partnerId) === Number(where.partnerId))
          .map(wrapAssignment);
        return { count: matched.length, rows: matched };
      },
      async findOne({ where }) {
        const match = store.assignments.find(
          (a) =>
            Number(a.id) === Number(where.id) && Number(a.partnerId) === Number(where.partnerId),
        );
        return wrapAssignment(match);
      },
    },
    QuoteAssignmentService: {
      async findOrCreate({ where, defaults }) {
        if (failOnStep === 'create_link') {
          throw new Error('Simulated DB failure on QuoteAssignmentService');
        }
        const existing = store.assignmentServices.find(
          (l) =>
            Number(l.quoteAssignmentId) === Number(where.quoteAssignmentId) &&
            Number(l.quoteRequestServiceId) === Number(where.quoteRequestServiceId),
        );
        if (existing) return [existing, false];
        const row = { id: nextLinkId++, ...defaults };
        store.assignmentServices.push(row);
        return [row, true];
      },
    },
  };

  return models;
}

describe('Phase B4: Partner Matching & Service-Level Eligibility', () => {
  test('evaluates canonical services, destination coverage, availability, and excludes ineligible partners without Traveller PII', async () => {
    const models = createB4MockModels();
    const res = await PartnerMatchingService.getSuggestionsForRequest(10, {
      modelsProvider: () => models,
    });

    assert.strictEqual(res.quoteRequestId, 10);
    // Paused (isAcceptingRequests=false), Pending, and Inactive agencies must be excluded
    const returnedIds = res.suggestions.map((s) => s.partnerId);
    assert.ok(returnedIds.includes(50));
    assert.ok(returnedIds.includes(51));
    assert.ok(!returnedIds.includes(52), 'Agency not accepting requests must be excluded');
    assert.ok(!returnedIds.includes(53), 'Pending agency must be excluded');
    assert.ok(!returnedIds.includes(54), 'Inactive user agency must be excluded');

    const istanbulPartner = res.suggestions.find((s) => s.partnerId === 50);
    // Matches Istanbul hotel_reservation (101) & airport_transfer (102), NOT Cappadocia vehicle_with_driver (103)
    assert.deepStrictEqual(istanbulPartner.matchedServiceIds, [101, 102]);
    assert.deepStrictEqual(istanbulPartner.unmatchedServiceIds, [103]);
    assert.strictEqual(istanbulPartner.isEligible, true);

    const cappadociaPartner = res.suggestions.find((s) => s.partnerId === 51);
    // Matches Cappadocia vehicle_with_driver (103), NOT Istanbul hotel (101) or Istanbul transfer (102)
    assert.deepStrictEqual(cappadociaPartner.matchedServiceIds, [103]);
    assert.deepStrictEqual(cappadociaPartner.unmatchedServiceIds, [101, 102]);

    // Ensure no Traveller contact PII leaks in suggestions
    assert.ok(!JSON.stringify(res).includes('secret-alice@example.com'));
    assert.ok(!JSON.stringify(res).includes('+90-555-SECRET'));
  });

  test('rejects matching for draft quote requests', async () => {
    const models = createB4MockModels();
    await assert.rejects(
      () =>
        PartnerMatchingService.getSuggestionsForRequest(11, {
          modelsProvider: () => models,
        }),
      /Cannot match partners for a draft/,
    );
  });
});

describe('Phase B4: Service-Scoped Assignment Integrity & Transactions', () => {
  test('creates service-scoped assignments atomically and updates QuoteRequest status to partner_assigned', async () => {
    const models = createB4MockModels();
    const res = await PartnerMatchingService.assignPartners(
      10,
      {
        assignments: [
          { partnerId: 50, serviceIds: [101, 102] },
          { partnerId: 51, serviceIds: [103] },
        ],
      },
      999,
      { modelsProvider: () => models },
    );

    assert.strictEqual(res.assignedCount, 2);
    assert.strictEqual(models.store.quoteRequests[0].status, 'partner_assigned');
    assert.strictEqual(models.store.assignmentServices.length, 3);
  });

  test('rejects draft requests, cross-request serviceIds, duplicates, empty serviceIds, and incompatible services', async () => {
    const models = createB4MockModels();

    // Draft request
    await assert.rejects(
      () =>
        PartnerMatchingService.assignPartners(
          11,
          { assignments: [{ partnerId: 50, serviceIds: [201] }] },
          999,
          { modelsProvider: () => models },
        ),
      /Cannot assign partners to a draft/,
    );

    // Cross-request service ID (201 belongs to request 11, not 10)
    await assert.rejects(
      () =>
        PartnerMatchingService.assignPartners(
          10,
          { assignments: [{ partnerId: 50, serviceIds: [201] }] },
          999,
          { modelsProvider: () => models },
        ),
      /does not belong to quote request #10/,
    );

    // Duplicate service ID
    await assert.rejects(
      () =>
        PartnerMatchingService.assignPartners(
          10,
          { assignments: [{ partnerId: 50, serviceIds: [101, 101] }] },
          999,
          { modelsProvider: () => models },
        ),
      /Duplicate serviceId/,
    );

    // Empty service list
    await assert.rejects(
      () =>
        PartnerMatchingService.assignPartners(
          10,
          { assignments: [{ partnerId: 50, serviceIds: [] }] },
          999,
          { modelsProvider: () => models },
        ),
      /at least one serviceId/,
    );

    // Incompatible service (Partner 51 has vehicle+driver only, not hotel_reservation 101)
    await assert.rejects(
      () =>
        PartnerMatchingService.assignPartners(
          10,
          { assignments: [{ partnerId: 51, serviceIds: [101] }] },
          999,
          { modelsProvider: () => models },
        ),
      /does not support service type "hotel_reservation"/,
    );

    // Partner not accepting requests (52)
    await assert.rejects(
      () =>
        PartnerMatchingService.assignPartners(
          10,
          { assignments: [{ partnerId: 52, serviceIds: [101] }] },
          999,
          { modelsProvider: () => models },
        ),
      /not accepting quote requests/,
    );
  });

  test('rolls back entire assignment transaction if QuoteAssignmentService persistence fails', async () => {
    const models = createB4MockModels({ failOnStep: 'create_link' });
    await assert.rejects(
      () =>
        PartnerMatchingService.assignPartners(
          10,
          { assignments: [{ partnerId: 50, serviceIds: [101, 102] }] },
          999,
          { modelsProvider: () => models },
        ),
      /Simulated DB failure/,
    );
    assert.strictEqual(models.store.assignments.length, 0);
    assert.strictEqual(models.store.assignmentServices.length, 0);
    assert.strictEqual(models.store.quoteRequests[0].status, 'submitted');
  });

  test('preserves legacy partnerIds-only assignment compatibility', async () => {
    const models = createB4MockModels();
    const res = await PartnerMatchingService.assignPartners(10, { partnerIds: [50] }, 999, {
      modelsProvider: () => models,
    });
    assert.strictEqual(res.assignedCount, 1);
    assert.strictEqual(models.store.assignmentServices.length, 3);
  });
});

describe('Phase B4: Agency Scope Isolation, IDOR & HTTP Auth Guards', () => {
  test('agency retrieves ONLY its assigned services and cannot access another agency assignment (IDOR)', async () => {
    const models = createB4MockModels();
    await PartnerMatchingService.assignPartners(
      10,
      {
        assignments: [
          { partnerId: 50, serviceIds: [101, 102] },
          { partnerId: 51, serviceIds: [103] },
        ],
      },
      999,
      { modelsProvider: () => models },
    );

    const a50 = models.store.assignments.find((a) => a.partnerId === 50);
    const a51 = models.store.assignments.find((a) => a.partnerId === 51);

    // Agency 50 sees ONLY services 101 and 102, never 103 or Traveller PII
    const detail50 = await PartnerMatchingService.getAgencyAssignmentById(a50.id, 50, {
      modelsProvider: () => models,
    });
    assert.deepStrictEqual(
      detail50.quoteRequest.services.map((s) => s.id),
      [101, 102],
    );
    assert.strictEqual(detail50.quoteRequest.contactEmail, undefined);
    assert.strictEqual(detail50.quoteRequest.contactPhone, undefined);

    // Agency 51 list view sees ONLY service 103
    const list51 = await PartnerMatchingService.listAgencyAssignments(
      51,
      {},
      { modelsProvider: () => models },
    );
    assert.strictEqual(list51.items.length, 1);
    assert.deepStrictEqual(
      list51.items[0].quoteRequest.services.map((s) => s.id),
      [103],
    );

    // Agency 50 cannot access Agency 51's assignment (IDOR -> 404)
    await assert.rejects(
      () =>
        PartnerMatchingService.getAgencyAssignmentById(a51.id, 50, {
          modelsProvider: () => models,
        }),
      /Assignment not found/,
    );

    // getAuthorizedQuoteRequest for agency role also filters services strictly
    const qrService = new QuoteRequestService({ modelsProvider: () => models });
    const scopedQr51 = await qrService.getAuthorizedQuoteRequest('QMT-20261128-B410', {
      id: 501,
      role: 'agency',
    });
    assert.deepStrictEqual(
      scopedQr51.services.map((s) => s.id),
      [103],
    );
    assert.strictEqual(scopedQr51.contactEmail, undefined);
  });

  test('scopeQuoteRequestToAssignment returns empty services when no serviceLinks exist (fail closed)', () => {
    const scoped = scopeQuoteRequestToAssignment(
      {
        id: 10,
        contactEmail: 'hidden@example.com',
        services: [{ id: 101 }, { id: 102 }],
      },
      { id: 1, serviceLinks: [], assignedServices: [] },
    );
    assert.deepStrictEqual(scoped.services, []);
    assert.strictEqual(scoped.contactEmail, undefined);
  });

  test('HTTP routes enforce authentication and RBAC roles on agency and admin assignment endpoints', async () => {
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET || 'test_jwt_access_secret_32_characters_long_min!';
    const travellerToken = signAccessToken({ id: 9301, email: 't@example.com', role: 'traveller' });
    const agencyToken = signAccessToken({ id: 9302, email: 'a@example.com', role: 'agency' });

    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    try {
      const rUnauth = await fetch(`${baseUrl}/api/v1/agency/quote-assignments`);
      assert.strictEqual(rUnauth.status, 401);

      const rTravellerAsAgency = await fetch(`${baseUrl}/api/v1/agency/quote-assignments`, {
        headers: { Authorization: `Bearer ${travellerToken}` },
      });
      assert.strictEqual(rTravellerAsAgency.status, 403);

      const rAgencyAsAdminAssign = await fetch(
        `${baseUrl}/api/v1/admin/quote-requests/10/assignments`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${agencyToken}`,
          },
          body: JSON.stringify({ assignments: [{ partnerId: 50, serviceIds: [101] }] }),
        },
      );
      assert.strictEqual(rAgencyAsAdminAssign.status, 403);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
