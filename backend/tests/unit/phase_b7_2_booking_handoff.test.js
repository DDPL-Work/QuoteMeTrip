import test, { describe } from 'node:test';
import assert from 'node:assert/strict';

import { handoffQuoteRequestToBooking } from '../../src/modules/bookings/booking-handoff.service.js';
import { QuoteRequestService } from '../../src/modules/quote-requests/quote-request.service.js';
import { LEGACY_BOOKING_STATUSES } from '../../src/modules/bookings/booking.constants.js';
import { initModels } from '../../src/db/models/index.js';
import {
  NOTIFICATION_EVENTS,
  onNotificationEvent,
  clearNotificationListeners,
} from '../../src/modules/notifications/notification-events.js';
import app from '../../src/app.js';

function createB72MockStore({
  quoteRequests = [],
  quoteRequestServices = [],
  quotations = [],
  quotationItems = [],
  quotationServiceScopes = [],
  agencies = [],
  bookings = [],
  bookingServiceItems = [],
  bookingStatusHistories = [],
  quoteStatusHistories = [],
  failOn = null,
} = {}) {
  let nextBookingId = bookings.length + 1;
  let nextServiceItemId = bookingServiceItems.length + 1;
  let nextBookingHistoryId = bookingStatusHistories.length + 1;
  let nextQuoteHistoryId = quoteStatusHistories.length + 1;
  let nextTxSeq = 1;

  const hydrateQuotation = (q) => {
    if (!q) return null;
    const items = quotationItems.filter((it) => Number(it.quotationId) === Number(q.id));
    const serviceScopes = quotationServiceScopes.filter(
      (s) => Number(s.quotationId) === Number(q.id),
    );
    const scopeSet = new Set(serviceScopes.map((s) => Number(s.quoteRequestServiceId)));
    const coveredServices = quoteRequestServices.filter((s) => scopeSet.has(Number(s.id)));
    const agency = agencies.find((a) => Number(a.id) === Number(q.agencyId)) || null;
    return {
      ...q,
      items,
      serviceScopes,
      coveredServices,
      agency,
    };
  };

  const hydrateBooking = (b) => {
    if (!b) return null;
    const serviceItems = bookingServiceItems.filter((it) => Number(it.bookingId) === Number(b.id));
    const statusHistories = bookingStatusHistories.filter(
      (h) => Number(h.bookingId) === Number(b.id),
    );
    return {
      ...b,
      serviceItems,
      statusHistories,
      commission: null,
      payments: [],
      toJSON() {
        return {
          ...b,
          serviceItems,
          statusHistories,
          commission: null,
          payments: [],
        };
      },
    };
  };

  const models = {
    sequelize: {
      async transaction(fn) {
        const txId = `tx-b72-${nextTxSeq++}`;
        const snapQR = quoteRequests.map((x) => ({
          ...x,
          metadata: x.metadata ? { ...x.metadata } : null,
        }));
        try {
          return await fn({ id: txId, LOCK: { UPDATE: 'UPDATE' } });
        } catch (err) {
          if (err?.name !== 'SequelizeUniqueConstraintError') {
            quoteRequests.splice(0, quoteRequests.length, ...snapQR);
          }
          for (let i = bookings.length - 1; i >= 0; i -= 1) {
            if (bookings[i]._txId === txId) bookings.splice(i, 1);
          }
          for (let i = bookingServiceItems.length - 1; i >= 0; i -= 1) {
            if (bookingServiceItems[i]._txId === txId) bookingServiceItems.splice(i, 1);
          }
          for (let i = bookingStatusHistories.length - 1; i >= 0; i -= 1) {
            if (bookingStatusHistories[i]._txId === txId) bookingStatusHistories.splice(i, 1);
          }
          for (let i = quoteStatusHistories.length - 1; i >= 0; i -= 1) {
            if (quoteStatusHistories[i]._txId === txId) quoteStatusHistories.splice(i, 1);
          }
          throw err;
        }
      },
    },
    QuoteRequest: {
      async findByPk(id) {
        const row = quoteRequests.find((r) => Number(r.id) === Number(id));
        if (!row) return null;
        return {
          ...row,
          async update(patch) {
            Object.assign(row, patch);
            return row;
          },
        };
      },
      async findOne({ where }) {
        const row = quoteRequests.find((r) =>
          Object.entries(where).every(([k, v]) => r[k] === v),
        );
        return row || null;
      },
      async update(patch, { where }) {
        if (failOn === 'QuoteRequest.update') {
          throw new Error('Simulated QuoteRequest update failure');
        }
        const idx = quoteRequests.findIndex(
          (r) =>
            Number(r.id) === Number(where.id) &&
            (where.status === undefined || r.status === where.status),
        );
        if (idx === -1) return [0];
        Object.assign(quoteRequests[idx], patch);
        return [1];
      },
    },
    QuoteRequestService: {
      async findAll({ where }) {
        return quoteRequestServices.filter(
          (s) => Number(s.quoteRequestId) === Number(where.quoteRequestId),
        );
      },
    },
    Quotation: {
      async findByPk(id) {
        const q = quotations.find((row) => Number(row.id) === Number(id));
        return hydrateQuotation(q);
      },
    },
    QuotationItem: {},
    QuotationServiceScope: {},
    AgencyProfile: {},
    Booking: {
      async findByPk(id) {
        const b = bookings.find((row) => Number(row.id) === Number(id));
        return hydrateBooking(b);
      },
      async findOne({ where }) {
        const b = bookings.find((row) =>
          Object.entries(where).every(([k, v]) => Number(row[k]) === Number(v)),
        );
        return hydrateBooking(b);
      },
      async create(payload, opts = {}) {
        if (failOn === 'Booking.create') {
          throw new Error('Simulated Booking.create failure');
        }
        if (bookings.some((b) => Number(b.quotationId) === Number(payload.quotationId))) {
          const dup = new Error('Duplicate quotationId');
          dup.name = 'SequelizeUniqueConstraintError';
          throw dup;
        }
        const row = {
          id: nextBookingId++,
          _txId: opts?.transaction?.id || null,
          createdAt: new Date().toISOString(),
          ...payload,
        };
        bookings.push(row);
        return row;
      },
    },
    BookingServiceItem: {
      async create(payload, opts = {}) {
        if (failOn === 'BookingServiceItem.create') {
          throw new Error('Simulated BookingServiceItem.create failure');
        }
        const row = { id: nextServiceItemId++, _txId: opts?.transaction?.id || null, ...payload };
        bookingServiceItems.push(row);
        return row;
      },
    },
    BookingStatusHistory: {
      async create(payload, opts = {}) {
        if (failOn === 'BookingStatusHistory.create') {
          throw new Error('Simulated BookingStatusHistory.create failure');
        }
        const row = { id: nextBookingHistoryId++, _txId: opts?.transaction?.id || null, ...payload };
        bookingStatusHistories.push(row);
        return row;
      },
    },
    QuoteStatusHistory: {
      async create(payload, opts = {}) {
        const row = { id: nextQuoteHistoryId++, _txId: opts?.transaction?.id || null, ...payload };
        quoteStatusHistories.push(row);
        return row;
      },
    },
    Commission: {},
    BookingPayment: {},
  };

  return {
    models,
    state: {
      quoteRequests,
      bookings,
      bookingServiceItems,
      bookingStatusHistories,
      quoteStatusHistories,
    },
  };
}

function buildValidFixture(overrides = {}) {
  return {
    quoteRequests: [
      {
        id: 101,
        referenceNo: 'QMT-20261128-AAAA',
        travellerId: 10,
        title: 'Turkey Autumn Escape',
        status: 'customer_selected',
        overallStartDate: '2026-12-10',
        overallEndDate: '2026-12-17',
        totalDays: 8,
        adultsCount: 2,
        childrenCount: 1,
        preferredCurrency: 'EUR',
        contactEmail: 'traveller@example.com',
        metadata: { selectedQuotationId: 501 },
      },
    ],
    quoteRequestServices: [
      {
        id: 201,
        quoteRequestId: 101,
        serviceType: 'blue_cruise',
        destinationCity: 'Bodrum',
        startDate: '2026-12-10',
        endDate: '2026-12-14',
        durationDays: 5,
        passengerCount: 3,
        serviceData: { cabinType: 'master' },
        specialRequests: 'Vegetarian meals',
      },
      {
        id: 202,
        quoteRequestId: 101,
        serviceType: 'airport_transfer',
        destinationCity: 'Bodrum',
        startDate: '2026-12-10',
        endDate: '2026-12-10',
        durationDays: 1,
        passengerCount: 3,
        serviceData: { vehicleClass: 'VIP Vito' },
        specialRequests: null,
      },
    ],
    quotations: [
      {
        id: 501,
        quoteRequestId: 101,
        agencyId: 30,
        status: 'accepted_by_customer',
        quotationType: 'package',
        offerScope: 'consolidated',
        currency: 'EUR',
        subtotal: 4200,
        taxRate: 0,
        taxAmount: 0,
        totalAmount: 4200,
        validUntil: '2099-12-31',
        version: 2,
        termsConditions: '50% deposit upon partner confirmation',
        cancellationPolicy: 'Free cancellation up to 14 days prior',
      },
      {
        id: 502,
        quoteRequestId: 101,
        agencyId: 31,
        status: 'submitted',
        quotationType: 'package',
        offerScope: 'consolidated',
        currency: 'EUR',
        subtotal: 4900,
        totalAmount: 4900,
      },
    ],
    quotationItems: [
      {
        id: 601,
        quotationId: 501,
        itemType: 'blue_cruise',
        title: 'Gulet Charter 5 Days',
        quantity: 1,
        unitPrice: 4200,
        totalPrice: 4200,
      },
    ],
    quotationServiceScopes: [
      { id: 701, quotationId: 501, quoteRequestServiceId: 201 },
      { id: 702, quotationId: 501, quoteRequestServiceId: 202 },
    ],
    agencies: [
      {
        id: 30,
        companyName: 'Aegean Voyages',
        contactEmail: 'secret-partner@aegean.test',
        contactPhone: '+90-555-000-1111',
      },
      {
        id: 31,
        companyName: 'Competing Agency',
        contactEmail: 'competing@agency.test',
      },
    ],
    ...overrides,
  };
}

describe('Phase B7.2 — Booking Handoff Service', () => {
  test('1-7: Positive handoff creates Booking, BookingServiceItems, snapshots, histories, transitions QuoteRequest, emits post-commit event, and is idempotent', async () => {
    clearNotificationListeners();
    const emitted = [];
    onNotificationEvent(NOTIFICATION_EVENTS.BOOKING_INITIATED, (payload) => emitted.push(payload));

    const { models, state } = createB72MockStore(buildValidFixture());
    const result = await handoffQuoteRequestToBooking(10, 101, {
      role: 'traveller',
      modelsProvider: () => models,
    });

    assert.equal(result.alreadyHandedOff, false);
    assert.equal(result.quoteRequestStatus, 'booking_handoff');
    assert.equal(result.booking.status, 'pending_partner_confirmation');
    assert.equal(result.booking.quotationId, 501);
    assert.equal(result.booking.customerId, 10);
    assert.equal(result.booking.partnerId, 30);
    assert.equal(result.booking.totalAmount, 4200);
    assert.equal(result.booking.currency, 'EUR');

    // Service items created without fabricated allocatedAmount for consolidated offer
    assert.equal(result.booking.serviceItems.length, 2);
    assert.equal(result.booking.serviceItems[0].serviceStatus, 'pending_confirmation');
    assert.equal(result.booking.serviceItems[0].allocatedAmount, null);
    assert.equal(result.booking.serviceItems[1].allocatedAmount, null);
    assert.equal(result.booking.serviceItems[0].serviceSnapshot.serviceType, 'blue_cruise');

    // Commercial snapshot populated and free of private partner contact details
    assert.equal(result.booking.commercialSnapshot.quotation.id, 501);
    assert.equal(result.booking.commercialSnapshot.quotation.totalAmount, 4200);
    assert.equal(result.booking.commercialSnapshot.partner.companyName, 'Aegean Voyages');
    assert.equal(result.booking.commercialSnapshot.partner.contactEmail, undefined);

    // QuoteRequest transitioned + QuoteStatusHistory + BookingStatusHistory recorded
    assert.equal(state.quoteRequests[0].status, 'booking_handoff');
    assert.equal(state.quoteStatusHistories.length, 1);
    assert.equal(state.quoteStatusHistories[0].newStatus, 'booking_handoff');
    assert.equal(state.bookingStatusHistories.length, 3); // 1 booking + 2 service items
    assert.equal(state.bookingStatusHistories[0].actorRole, 'traveller');
    assert.equal(state.bookingStatusHistories[0].action, 'booking_handoff_initiated');
    assert.equal(state.bookingStatusHistories[0].source, 'quote_request_handoff');

    // Post-commit event emitted once
    assert.equal(emitted.length, 1);
    assert.equal(emitted[0].bookingId, result.booking.id);

    // Repeat request is idempotent
    const originalSnapshot = JSON.stringify(result.booking.commercialSnapshot);
    const repeat = await handoffQuoteRequestToBooking(10, 101, {
      role: 'traveller',
      modelsProvider: () => models,
    });
    assert.equal(repeat.alreadyHandedOff, true);
    assert.equal(repeat.booking.id, result.booking.id);
    assert.equal(state.bookings.length, 1);
    assert.equal(state.bookingServiceItems.length, 2);
    assert.equal(state.bookingStatusHistories.length, 3);
    assert.equal(state.quoteStatusHistories.length, 1);
    assert.equal(emitted.length, 1);
    assert.equal(JSON.stringify(repeat.booking.commercialSnapshot), originalSnapshot);

    clearNotificationListeners();
  });

  test('single_service quotation populates genuine allocatedAmount', async () => {
    const { models } = createB72MockStore(
      buildValidFixture({
        quoteRequestServices: [
          {
            id: 201,
            quoteRequestId: 101,
            serviceType: 'blue_cruise',
            destinationCity: 'Bodrum',
            startDate: '2026-12-10',
            endDate: '2026-12-14',
            durationDays: 5,
            passengerCount: 3,
          },
        ],
        quotations: [
          {
            id: 501,
            quoteRequestId: 101,
            agencyId: 30,
            status: 'accepted_by_customer',
            quotationType: 'blue_cruise',
            offerScope: 'single_service',
            currency: 'EUR',
            subtotal: 2500,
            totalAmount: 2500,
            validUntil: '2099-12-31',
          },
        ],
        quotationServiceScopes: [{ id: 701, quotationId: 501, quoteRequestServiceId: 201 }],
      }),
    );

    const result = await handoffQuoteRequestToBooking(10, 101, {
      role: 'traveller',
      modelsProvider: () => models,
    });
    assert.equal(result.booking.serviceItems.length, 1);
    assert.equal(result.booking.serviceItems[0].allocatedAmount, 2500);
  });

  test('8-12: Unauthenticated HTTP request, wrong role, cross-traveller, guest request, and competing quotation isolation', async () => {
    // Unauthenticated route call returns 401
    const server = app.listen(0);
    try {
      const { port } = server.address();
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/quote-requests/101/booking-handoff`, {
        method: 'POST',
      });
      assert.equal(res.status, 401);
    } finally {
      server.close();
    }

    const { models } = createB72MockStore(buildValidFixture());

    // Wrong role rejected
    await assert.rejects(
      () => handoffQuoteRequestToBooking(10, 101, { role: 'agency', modelsProvider: () => models }),
      { statusCode: 403 },
    );

    // Cross-traveller rejected without leaking existence
    await assert.rejects(
      () => handoffQuoteRequestToBooking(999, 101, { role: 'traveller', modelsProvider: () => models }),
      { statusCode: 404 },
    );

    // Guest request (travellerId: null) fails closed even if user exists
    const guestStore = createB72MockStore(
      buildValidFixture({
        quoteRequests: [
          {
            id: 101,
            referenceNo: 'QMT-GUEST-1',
            travellerId: null,
            status: 'customer_selected',
            contactEmail: 'traveller@example.com',
            metadata: { selectedQuotationId: 501 },
          },
        ],
      }),
    );
    await assert.rejects(
      () =>
        handoffQuoteRequestToBooking(10, 101, {
          role: 'traveller',
          modelsProvider: () => guestStore.models,
        }),
      { statusCode: 404 },
    );

    // Competing quotation 502 never exposed in handoff output
    const ok = await handoffQuoteRequestToBooking(10, 101, {
      role: 'traveller',
      modelsProvider: () => models,
    });
    assert.equal(JSON.stringify(ok).includes('Competing Agency'), false);
    assert.equal(JSON.stringify(ok).includes('502'), false);
  });

  test('13-19: Rejects missing selection, mismatched metadata, foreign quotation, invalid status/expiry, invalid scope, and arbitrary status transition', async () => {
    // Missing selectedQuotationId
    const noSel = createB72MockStore(
      buildValidFixture({
        quoteRequests: [
          { id: 101, travellerId: 10, status: 'customer_selected', metadata: {} },
        ],
      }),
    );
    await assert.rejects(
      () =>
        handoffQuoteRequestToBooking(10, 101, {
          role: 'traveller',
          modelsProvider: () => noSel.models,
        }),
      { statusCode: 400 },
    );

    // Ineligible QuoteRequest status
    const wrongState = createB72MockStore(
      buildValidFixture({
        quoteRequests: [
          {
            id: 101,
            travellerId: 10,
            status: 'offers_ready',
            metadata: { selectedQuotationId: 501 },
          },
        ],
      }),
    );
    await assert.rejects(
      () =>
        handoffQuoteRequestToBooking(10, 101, {
          role: 'traveller',
          modelsProvider: () => wrongState.models,
        }),
      { statusCode: 400 },
    );

    // Selected quotation belongs to another QuoteRequest
    const foreignQuote = createB72MockStore(
      buildValidFixture({
        quotations: [
          {
            id: 501,
            quoteRequestId: 999,
            agencyId: 30,
            status: 'accepted_by_customer',
            totalAmount: 4200,
          },
        ],
      }),
    );
    await assert.rejects(
      () =>
        handoffQuoteRequestToBooking(10, 101, {
          role: 'traveller',
          modelsProvider: () => foreignQuote.models,
        }),
      { statusCode: 400 },
    );

    // Expired or non-accepted quotation
    const expiredQuote = createB72MockStore(
      buildValidFixture({
        quotations: [
          {
            id: 501,
            quoteRequestId: 101,
            agencyId: 30,
            status: 'accepted_by_customer',
            validUntil: '2020-01-01',
            totalAmount: 4200,
          },
        ],
      }),
    );
    await assert.rejects(
      () =>
        handoffQuoteRequestToBooking(10, 101, {
          role: 'traveller',
          modelsProvider: () => expiredQuote.models,
        }),
      { statusCode: 400 },
    );

    // Invalid scope (empty)
    const emptyScope = createB72MockStore(
      buildValidFixture({ quotationServiceScopes: [] }),
    );
    await assert.rejects(
      () =>
        handoffQuoteRequestToBooking(10, 101, {
          role: 'traveller',
          modelsProvider: () => emptyScope.models,
        }),
      { statusCode: 400 },
    );

    // Arbitrary admin status update to booking_handoff is blocked
    const qrService = new QuoteRequestService({ modelsProvider: () => noSel.models });
    await assert.rejects(
      () => qrService.updateQuoteRequestStatus(101, { newStatus: 'booking_handoff' }),
      { statusCode: 409 },
    );
  });

  test('20-26: Transactional rollback on Booking/ServiceItem/History/QuoteRequest failure, no pre-commit events, and concurrent handoff safety', async () => {
    clearNotificationListeners();
    const emitted = [];
    onNotificationEvent(NOTIFICATION_EVENTS.BOOKING_INITIATED, (p) => emitted.push(p));

    for (const failPoint of [
      'Booking.create',
      'BookingServiceItem.create',
      'QuoteRequest.update',
      'BookingStatusHistory.create',
    ]) {
      const store = createB72MockStore(buildValidFixture({ failOn: failPoint }));
      await assert.rejects(() =>
        handoffQuoteRequestToBooking(10, 101, {
          role: 'traveller',
          modelsProvider: () => store.models,
        }),
      );
      assert.equal(store.state.bookings.length, 0, `Rollback failed for ${failPoint}`);
      assert.equal(store.state.bookingServiceItems.length, 0);
      assert.equal(store.state.bookingStatusHistories.length, 0);
      assert.equal(store.state.quoteRequests[0].status, 'customer_selected');
      assert.equal(emitted.length, 0);
    }

    // Concurrent calls do not create duplicates
    const concurrentStore = createB72MockStore(buildValidFixture());
    const [r1, r2] = await Promise.all([
      handoffQuoteRequestToBooking(10, 101, {
        role: 'traveller',
        modelsProvider: () => concurrentStore.models,
      }),
      handoffQuoteRequestToBooking(10, 101, {
        role: 'traveller',
        modelsProvider: () => concurrentStore.models,
      }),
    ]);
    assert.equal(r1.booking.id, r2.booking.id);
    assert.equal(concurrentStore.state.bookings.length, 1);
    assert.equal(concurrentStore.state.bookingServiceItems.length, 2);
    assert.equal(emitted.length, 1);

    clearNotificationListeners();
  });

  test('27-30: Legacy Booking constants and model associations (Commission, BookingPayment) remain intact', () => {
    assert.deepEqual(LEGACY_BOOKING_STATUSES, [
      'pending_partner_confirmation',
      'confirmed',
      'rejected',
      'completed',
      'cancelled',
    ]);

    const models = initModels();
    assert.ok(models.Booking.associations.commission);
    assert.ok(models.Booking.associations.payments);
    assert.ok(models.Booking.associations.serviceItems);
    assert.ok(models.Booking.associations.statusHistories);
  });
});
