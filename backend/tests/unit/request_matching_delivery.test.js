import test, { describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeLocationText,
  explainAgencyEligibility,
} from '../../src/modules/agency-matching/matching.service.js';
import { QuoteRequestService } from '../../src/modules/quote-requests/quote-request.service.js';

function makeAgency(overrides = {}) {
  return {
    id: 101,
    agencyName: 'Aegean Voyages',
    status: 'approved',
    city: 'Antalya',
    country: 'Türkiye',
    user: { id: 10, role: 'agency', status: 'active' },
    memberships: [
      {
        status: 'active',
        startsAt: new Date('2025-01-01T00:00:00Z'),
        endsAt: new Date('2030-01-01T00:00:00Z'),
      },
    ],
    coverages: [{ locationName: 'Antalya' }, { locationName: 'Istanbul' }],
    capabilities: [
      { serviceType: 'hotel', isEnabled: true },
      { serviceType: 'guide', isEnabled: true },
      { serviceType: 'vehicle', isEnabled: true },
      { serviceType: 'driver', isEnabled: true },
      { serviceType: 'full_package', isEnabled: true },
      { serviceType: 'blue_cruise', isEnabled: true },
    ],
    ...overrides,
  };
}

function makeRequest(overrides = {}) {
  return {
    id: 500,
    status: 'submitted',
    packageType: 'blue_cruise',
    route: {
      startLocation: 'Antalya',
      finalDestination: 'Antalya',
      stops: [{ locationName: 'Antalya' }],
    },
    days: [],
    ...overrides,
  };
}

describe('P0 Request Matching & Delivery Regression Suite', () => {
  test('normalizeLocationText handles Turkish characters and Türkiye/Turkey alias', () => {
    assert.equal(normalizeLocationText('İstanbul'), 'istanbul');
    assert.equal(normalizeLocationText('İzmir'), 'izmir');
    assert.equal(normalizeLocationText('Kaş'), 'kas');
    assert.equal(normalizeLocationText('Türkiye'), 'turkey');
    assert.equal(normalizeLocationText('Turkey'), 'turkey');
    assert.equal(normalizeLocationText(''), '');
  });

  test('eligible verified agency matches Blue Cruise Antalya request', () => {
    const result = explainAgencyEligibility(makeAgency(), makeRequest());
    assert.equal(result.eligible, true);
    assert.deepEqual(result.reasons, []);
  });

  test('matches Turkish Unicode city names across agency coverage and request route', () => {
    const agency = makeAgency({ coverages: [{ locationName: 'Istanbul' }] });
    const req = makeRequest({
      packageType: 'hotel_only',
      route: { startLocation: 'İstanbul', finalDestination: 'İstanbul', stops: [] },
    });
    const result = explainAgencyEligibility(agency, req);
    assert.equal(result.eligible, true);
  });

  test('matches intermediate multi-city RouteStop', () => {
    const agency = makeAgency({ coverages: [{ locationName: 'Cappadocia' }] });
    const req = makeRequest({
      packageType: 'full_package',
      route: {
        startLocation: 'Istanbul',
        finalDestination: 'Antalya',
        stops: [
          { locationName: 'Istanbul' },
          { locationName: 'Cappadocia' },
          { locationName: 'Antalya' },
        ],
      },
    });
    assert.equal(explainAgencyEligibility(agency, req).eligible, true);
  });

  test('rejects pending, suspended, inactive user, expired membership, coverage/service mismatch', () => {
    assert.equal(
      explainAgencyEligibility(makeAgency({ status: 'pending' }), makeRequest()).eligible,
      false,
    );
    assert.equal(
      explainAgencyEligibility(makeAgency({ status: 'suspended' }), makeRequest()).eligible,
      false,
    );
    assert.equal(
      explainAgencyEligibility(
        makeAgency({ user: { id: 10, role: 'agency', status: 'suspended' } }),
        makeRequest(),
      ).eligible,
      false,
    );
    assert.equal(
      explainAgencyEligibility(
        makeAgency({
          memberships: [
            {
              status: 'active',
              startsAt: new Date('2020-01-01T00:00:00Z'),
              endsAt: new Date('2021-01-01T00:00:00Z'),
            },
          ],
        }),
        makeRequest(),
      ).eligible,
      false,
    );
    assert.equal(
      explainAgencyEligibility(
        makeAgency({ coverages: [{ locationName: 'Bodrum' }], city: 'Bodrum', country: 'Greece' }),
        makeRequest(),
      ).eligible,
      false,
    );
    assert.equal(
      explainAgencyEligibility(
        makeAgency({ capabilities: [{ serviceType: 'hotel', isEnabled: true }] }),
        makeRequest({ packageType: 'blue_cruise' }),
      ).eligible,
      false,
    );
  });

  test('QuoteRequestService.createQuoteRequest triggers matching after commit, while drafts do not', async () => {
    const fakeTx = {};
    const mockModels = {
      sequelize: { transaction: async (fn) => fn(fakeTx) },
      User: { findByPk: async (id) => ({ id, name: 'Verified Traveller', role: 'traveller' }) },
      QuoteRequest: {
        findOne: async () => null,
        create: async (data) => ({ id: 901, ...data }),
      },
      QuoteRequestService: { bulkCreate: async () => [] },
      QuoteDestination: { bulkCreate: async () => [] },
      QuoteTraveler: { destroy: async () => 0, bulkCreate: async () => [] },
      QuoteStatusHistory: { create: async () => ({}) },
      Route: { create: async () => ({ id: 301 }) },
      RouteStop: { bulkCreate: async () => [] },
      TravelRequest: { create: async () => ({ id: 401 }) },
      TravelRequestAgency: {},
    };

    const svc = new QuoteRequestService({ modelsProvider: () => mockModels });
    const triggered = [];
    svc._triggerAgencyMatchingAndNotify = async (trId, qrId) => {
      triggered.push({ trId, qrId });
      return [];
    };
    svc.getQuoteRequest = async (id) => ({ id, status: 'submitted', travelRequestId: 401 });

    await svc.createQuoteRequest({
      userId: 77,
      payload: {
        overallStartDate: '2026-12-28',
        overallEndDate: '2027-01-03',
        totalDays: 7,
        adultsCount: 2,
        childrenCount: 0,
        childrenAges: [],
        preferredCurrency: 'EUR',
        contactName: 'Verified Traveller',
        contactEmail: 'traveller@example.com',
        destinations: [{ country: 'Türkiye', city: 'Antalya' }],
        services: [{ serviceType: 'blue_cruise', destinationCity: 'Antalya', serviceData: {} }],
      },
    });

    assert.equal(triggered.length, 1);
    assert.deepEqual(triggered[0], { trId: 401, qrId: 901 });

    // Draft creation must NOT trigger agency matching
    await svc.createQuoteRequestDraft({
      userId: 77,
      payload: {
        contactName: 'Verified Traveller',
        contactEmail: 'traveller@example.com',
        destinations: [{ country: 'Türkiye', city: 'Antalya' }],
        services: [{ serviceType: 'blue_cruise', destinationCity: 'Antalya', serviceData: {} }],
      },
    });

    assert.equal(triggered.length, 1);
  });

  test('_triggerAgencyMatchingAndNotify never throws and preserves saved request when matching fails', async () => {
    const svc = new QuoteRequestService({
      modelsProvider: () => ({ TravelRequestAgency: null }),
    });
    const result = await svc._triggerAgencyMatchingAndNotify(401, 901);
    assert.deepEqual(result, []);
  });

  test('_bridgeTravelRequest creates RouteStop rows with exact schema fields (sequence, stopType, latitude, longitude)', async () => {
    let createdStops = [];
    const mockModels = {
      Route: { create: async () => ({ id: 88 }) },
      RouteStop: {
        bulkCreate: async (rows) => {
          createdStops = rows;
          return rows;
        },
      },
      TravelRequest: { create: async () => ({ id: 99 }) },
    };
    const svc = new QuoteRequestService({ modelsProvider: () => mockModels });
    const trId = await svc._bridgeTravelRequest(mockModels, {
      effectiveTravellerId: 11,
      referenceNo: 'QMT-TEST-STOP',
      defaultTitle: 'Test Route',
      payload: {
        overallStartDate: '2026-12-26',
        overallEndDate: '2026-12-28',
        totalDays: 3,
        adultsCount: 2,
        childrenCount: 0,
        destinations: [
          { city: 'Istanbul', country: 'Türkiye' },
          { city: 'Cappadocia', country: 'Türkiye' },
          { city: 'Antalya', country: 'Türkiye' },
        ],
        services: [{ serviceType: 'blue_cruise', destinationCity: 'Istanbul' }],
      },
      transaction: {},
    });

    assert.equal(trId, 99);
    assert.equal(createdStops.length, 3);
    assert.deepEqual(
      createdStops.map((s) => ({
        routeId: s.routeId,
        sequence: s.sequence,
        stopType: s.stopType,
        locationName: s.locationName,
        latitude: s.latitude,
        longitude: s.longitude,
      })),
      [
        { routeId: 88, sequence: 0, stopType: 'start', locationName: 'Istanbul', latitude: 0, longitude: 0 },
        { routeId: 88, sequence: 1, stopType: 'intermediate', locationName: 'Cappadocia', latitude: 0, longitude: 0 },
        { routeId: 88, sequence: 2, stopType: 'final', locationName: 'Antalya', latitude: 0, longitude: 0 },
      ],
    );
  });

  test('_bridgeTravelRequest still returns TravelRequest ID and logs identifiers when RouteStop.bulkCreate fails', async () => {
    const warnings = [];
    const originalWarn = console.warn;
    console.warn = (...args) => warnings.push(args.join(' '));
    try {
      const mockModels = {
        Route: { create: async () => ({ id: 88 }) },
        RouteStop: {
          bulkCreate: async () => {
            throw new Error('Simulated RouteStop insert failure');
          },
        },
        TravelRequest: { create: async () => ({ id: 99 }) },
      };
      const svc = new QuoteRequestService({ modelsProvider: () => mockModels });
      const trId = await svc._bridgeTravelRequest(mockModels, {
        effectiveTravellerId: 11,
        referenceNo: 'QMT-FAIL-STOP',
        defaultTitle: 'Test Route',
        payload: {
          overallStartDate: '2026-12-26',
          overallEndDate: '2026-12-28',
          totalDays: 3,
          adultsCount: 2,
          childrenCount: 0,
          destinations: [{ city: 'Antalya', country: 'Türkiye' }],
          services: [{ serviceType: 'blue_cruise', destinationCity: 'Antalya' }],
        },
        transaction: {},
      });
      assert.equal(trId, 99);
      assert.ok(
        warnings.some((w) => w.includes('referenceNo=QMT-FAIL-STOP') && w.includes('travelRequestId=99')),
      );
    } finally {
      console.warn = originalWarn;
    }
  });
});
