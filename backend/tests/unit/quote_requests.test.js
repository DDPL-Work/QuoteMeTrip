/**
 * Unit Tests for Quote Requests 2.0 (Phase 2)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import assert from 'node:assert';
import { describe, test, before } from 'node:test';
import { initModels } from '../../src/db/models/index.js';
import { validateQuoteRequestPayload } from '../../src/modules/quote-requests/quote-request.validation.js';
import { quoteRequestService } from '../../src/modules/quote-requests/quote-request.service.js';

describe('Quote Requests Input Validation', () => {
  test('validates valid single-service payload', () => {
    const raw = {
      contactName: 'Elif Yilmaz',
      contactEmail: 'elif@example.com',
      contactPhone: '+90 555 123 4567',
      startDate: '2026-07-01',
      endDate: '2026-07-08',
      totalDays: 7,
      adultsCount: 2,
      childrenCount: 1,
      childrenAges: [6],
      destinations: ['Bodrum', 'Göcek'],
      services: [
        {
          serviceType: 'blue_cruise',
          serviceData: {
            cabinType: 'Cabin Charter (Double/Twin)',
            yachtType: 'Standard Gulet',
            days: 7,
            nights: 6,
          },
        },
      ],
    };

    const validated = validateQuoteRequestPayload(raw);
    assert.strictEqual(validated.contactName, 'Elif Yilmaz');
    assert.strictEqual(validated.contactEmail, 'elif@example.com');
    assert.strictEqual(validated.adultsCount, 2);
    assert.strictEqual(validated.childrenCount, 1);
    assert.deepStrictEqual(validated.childrenAges, [6]);
    assert.strictEqual(validated.services.length, 1);
    assert.strictEqual(validated.services[0].serviceType, 'blue_cruise');
    assert.strictEqual(validated.destinations.length, 2);
  });

  test('validates valid multi-service payload', () => {
    const raw = {
      contactName: 'John Smith',
      contactEmail: 'john.smith@example.com',
      adultsCount: 4,
      services: [
        {
          serviceType: 'hotel_reservation',
          serviceData: {
            city: 'Istanbul',
            roomType: 'Deluxe Double',
            hotelCategory: '5_star',
          },
        },
        {
          serviceType: 'airport_transfer',
          serviceData: {
            airport: 'Istanbul Airport (IST)',
            transferDirection: 'one_way_arrival',
            flightNumber: 'TK1984',
          },
        },
      ],
    };

    const validated = validateQuoteRequestPayload(raw);
    assert.strictEqual(validated.services.length, 2);
    assert.strictEqual(validated.services[0].serviceType, 'hotel_reservation');
    assert.strictEqual(validated.services[1].serviceType, 'airport_transfer');
  });

  test('rejects missing contact information', () => {
    assert.throws(
      () =>
        validateQuoteRequestPayload({
          contactEmail: 'invalid-email',
          services: [{ serviceType: 'hotel_reservation' }],
        }),
      /contactName is required/i,
    );
  });

  test('rejects missing or empty services array', () => {
    assert.throws(
      () =>
        validateQuoteRequestPayload({
          contactName: 'Jane Doe',
          contactEmail: 'jane@example.com',
          services: [],
        }),
      /At least one service must be selected/i,
    );
  });

  test('rejects invalid serviceType', () => {
    assert.throws(
      () =>
        validateQuoteRequestPayload({
          contactName: 'Jane Doe',
          contactEmail: 'jane@example.com',
          services: [{ serviceType: 'submarine_exploration' }],
        }),
      /Invalid serviceType/i,
    );
  });
});

describe('Quote Request Service Logic', () => {
  before(() => {
    initModels();
  });

  test('generates valid QMT reference numbers', () => {
    const ref1 = quoteRequestService.generateReferenceNumber();
    const ref2 = quoteRequestService.generateReferenceNumber();

    assert.match(ref1, /^QMT-\d{8}-[A-F0-9]{4}$/);
    assert.match(ref2, /^QMT-\d{8}-[A-F0-9]{4}$/);
    assert.notStrictEqual(ref1, ref2);
  });

  test('creates quote request and prevents duplicate when idempotencyKey is reused', async () => {
    const idempotencyKey = `unit-test-key-${Date.now()}`;
    const payload = validateQuoteRequestPayload({
      contactName: 'Idempotency Tester',
      contactEmail: 'idem@example.com',
      startDate: '2026-09-10',
      endDate: '2026-09-15',
      totalDays: 5,
      adultsCount: 2,
      destinations: ['Antalya'],
      services: [
        {
          serviceType: 'hotel_reservation',
          serviceData: {
            city: 'Antalya',
            hotelCategory: '5_star',
            roomType: 'Suite',
          },
        },
      ],
    });

    const first = await quoteRequestService.createQuoteRequest({
      payload,
      idempotencyKey,
    });
    assert.strictEqual(first.isDuplicate, false);
    assert.ok(first.quoteRequest);
    assert.ok(first.quoteRequest.referenceNo.startsWith('QMT-'));
    assert.strictEqual(first.quoteRequest.services.length, 1);
    assert.strictEqual(first.quoteRequest.destinations.length, 1);

    // Call again with same idempotencyKey
    const second = await quoteRequestService.createQuoteRequest({
      payload,
      idempotencyKey,
    });
    assert.strictEqual(second.isDuplicate, true);
    assert.strictEqual(second.quoteRequest.id, first.quoteRequest.id);
    assert.strictEqual(second.quoteRequest.referenceNo, first.quoteRequest.referenceNo);
  });
});
