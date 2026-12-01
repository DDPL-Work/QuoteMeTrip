import test, { describe } from 'node:test';
import assert from 'node:assert/strict';

import { handoffQuoteRequestToBooking } from '../../src/modules/bookings/booking-handoff.service.js';
import {
  computeAggregateBookingStatus,
  confirmBookingServiceItem,
  rejectBookingServiceItem,
  completeBookingServiceItem,
} from '../../src/modules/bookings/booking-lifecycle.service.js';
import {
  createBookingModificationRequest,
  createBookingCancellationRequest,
  approveBookingChangeRequest,
  declineBookingChangeRequest,
} from '../../src/modules/bookings/booking-change-requests.service.js';
import {
  createPendingBookingPayment,
  reconcileBookingPayment,
  getBookingPaymentsSummary,
} from '../../src/modules/bookings/booking-payments.service.js';
import {
  NOTIFICATION_EVENTS,
  onNotificationEvent,
  clearNotificationListeners,
} from '../../src/modules/notifications/notification-events.js';

function createIntegratedStore({
  agencies = [
    { id: 30, userId: 300, companyName: 'Aegean Voyages' },
    { id: 31, userId: 301, companyName: 'Transfer Co' },
  ],
  quoteRequests = [
    {
      id: 101,
      referenceNo: 'QMT-20261130-INT1',
      travellerId: 10,
      title: 'Multi-Service Integration Trip',
      status: 'customer_selected',
      overallStartDate: '2026-12-10',
      overallEndDate: '2026-12-15',
      adultsCount: 2,
      childrenCount: 0,
      preferredCurrency: 'EUR',
      metadata: { selectedQuotationId: 501 },
    },
  ],
  quoteRequestServices = [
    {
      id: 201,
      quoteRequestId: 101,
      serviceType: 'blue_cruise',
      destinationCity: 'Bodrum',
      startDate: '2026-12-10',
      endDate: '2026-12-14',
      durationDays: 5,
      passengerCount: 2,
    },
    {
      id: 202,
      quoteRequestId: 101,
      serviceType: 'airport_transfer',
      destinationCity: 'Bodrum',
      startDate: '2026-12-10',
      endDate: '2026-12-10',
      durationDays: 1,
      passengerCount: 2,
    },
  ],
  quotations = [
    {
      id: 501,
      quoteRequestId: 101,
      agencyId: 30,
      status: 'accepted_by_customer',
      quotationType: 'package',
      offerScope: 'consolidated',
      currency: 'EUR',
      subtotal: 3000,
      totalAmount: 3000,
      validUntil: '2099-12-31',
      version: 1,
    },
  ],
  quotationItems = [],
  quotationServiceScopes = [
    { id: 701, quotationId: 501, quoteRequestServiceId: 201 },
    { id: 702, quotationId: 501, quoteRequestServiceId: 202 },
  ],
} = {}) {
  const bookings = [];
  const bookingServiceItems = [];
  const bookingChangeRequests = [];
  const bookingPayments = [];
  const bookingStatusHistories = [];
  const quoteStatusHistories = [];
  let nextBookingId = 1;
  let nextItemId = 1;
  let nextCrId = 1;
  let nextPayId = 1;
  let nextBshId = 1;
  let nextQshId = 1;

  const hydrateBooking = (b) => {
    if (!b) return null;
    const serviceItems = bookingServiceItems
      .filter((it) => Number(it.bookingId) === Number(b.id))
      .map((it) => ({ ...it }));
    return {
      ...b,
      serviceItems,
      statusHistories: bookingStatusHistories.filter((h) => Number(h.bookingId) === Number(b.id)),
      commission: null,
      payments: bookingPayments.filter((p) => Number(p.bookingId) === Number(b.id)),
      toJSON() {
        return { ...b, serviceItems };
      },
    };
  };

  const models = {
    sequelize: {
      async transaction(fn) {
        return fn({ id: 'tx-int', LOCK: { UPDATE: 'UPDATE' } });
      },
    },
    AgencyProfile: {
      async findOne({ where }) {
        return agencies.find((a) => Number(a.userId) === Number(where.userId)) || null;
      },
    },
    QuoteRequest: {
      async findByPk(id) {
        return quoteRequests.find((r) => Number(r.id) === Number(id)) || null;
      },
      async findOne({ where }) {
        return quoteRequests.find((r) => Object.entries(where).every(([k, v]) => r[k] === v)) || null;
      },
      async update(patch, { where }) {
        const idx = quoteRequests.findIndex(
          (r) => Number(r.id) === Number(where.id) && r.status === where.status,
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
        const q = quotations.find((r) => Number(r.id) === Number(id));
        if (!q) return null;
        return {
          ...q,
          items: quotationItems.filter((it) => Number(it.quotationId) === Number(q.id)),
          serviceScopes: quotationServiceScopes.filter((s) => Number(s.quotationId) === Number(q.id)),
          agency: agencies.find((a) => Number(a.id) === Number(q.agencyId)) || null,
        };
      },
    },
    QuotationItem: {},
    QuotationServiceScope: {},
    QuoteStatusHistory: {
      async create(payload) {
        const row = { id: nextQshId++, ...payload };
        quoteStatusHistories.push(row);
        return row;
      },
    },
    Booking: {
      async findByPk(id) {
        return hydrateBooking(bookings.find((b) => Number(b.id) === Number(id)));
      },
      async findOne({ where }) {
        const row = bookings.find((b) =>
          Object.entries(where).every(([k, v]) => Number(b[k]) === Number(v)),
        );
        return hydrateBooking(row);
      },
      async create(payload) {
        const row = {
          id: nextBookingId++,
          totalPaid: 0,
          totalRefunded: 0,
          outstandingBalance: payload.totalAmount,
          paymentStatus: 'unpaid',
          createdAt: new Date().toISOString(),
          ...payload,
        };
        bookings.push(row);
        return { ...row };
      },
      async update(patch, { where }) {
        const idx = bookings.findIndex(
          (b) =>
            Number(b.id) === Number(where.id) &&
            (where.status === undefined || b.status === where.status),
        );
        if (idx === -1) return [0];
        Object.assign(bookings[idx], patch);
        return [1];
      },
    },
    BookingServiceItem: {
      async findByPk(id) {
        const row = bookingServiceItems.find((it) => Number(it.id) === Number(id));
        return row ? { ...row } : null;
      },
      async findAll({ where }) {
        return bookingServiceItems
          .filter((it) => Object.entries(where).every(([k, v]) => Number(it[k]) === Number(v)))
          .map((it) => ({ ...it }));
      },
      async create(payload) {
        const row = { id: nextItemId++, ...payload };
        bookingServiceItems.push(row);
        return { ...row };
      },
      async update(patch, { where }) {
        const idx = bookingServiceItems.findIndex(
          (it) =>
            Number(it.id) === Number(where.id) &&
            (where.serviceStatus === undefined || it.serviceStatus === where.serviceStatus),
        );
        if (idx === -1) return [0];
        Object.assign(bookingServiceItems[idx], patch);
        return [1];
      },
    },
    BookingChangeRequest: {
      async findByPk(id) {
        const row = bookingChangeRequests.find((r) => Number(r.id) === Number(id));
        return row ? { ...row } : null;
      },
      async findAll({ where = {} } = {}) {
        return bookingChangeRequests
          .filter((r) => Object.entries(where).every(([k, v]) => Number(r[k]) === Number(v)))
          .map((r) => ({ ...r }));
      },
      async create(payload) {
        const row = { id: nextCrId++, createdAt: new Date().toISOString(), ...payload };
        bookingChangeRequests.push(row);
        return { ...row };
      },
      async update(patch, { where }) {
        const idx = bookingChangeRequests.findIndex(
          (r) =>
            Number(r.id) === Number(where.id) &&
            (where.status === undefined || r.status === where.status),
        );
        if (idx === -1) return [0];
        Object.assign(bookingChangeRequests[idx], patch);
        return [1];
      },
    },
    BookingPayment: {
      async findByPk(id) {
        const row = bookingPayments.find((p) => Number(p.id) === Number(id));
        return row ? { ...row } : null;
      },
      async findOne({ where }) {
        const row = bookingPayments.find((p) =>
          Object.entries(where).every(([k, v]) => p[k] === v),
        );
        return row ? { ...row } : null;
      },
      async findAll({ where }) {
        return bookingPayments
          .filter((p) => Number(p.bookingId) === Number(where.bookingId))
          .map((p) => ({ ...p }));
      },
      async create(payload) {
        const row = { id: nextPayId++, createdAt: new Date().toISOString(), ...payload };
        bookingPayments.push(row);
        return { ...row };
      },
      async update(patch, { where }) {
        const idx = bookingPayments.findIndex(
          (p) =>
            Number(p.id) === Number(where.id) &&
            (where.status === undefined || p.status === where.status),
        );
        if (idx === -1) return [0];
        Object.assign(bookingPayments[idx], patch);
        return [1];
      },
    },
    BookingStatusHistory: {
      async create(payload) {
        const row = { id: nextBshId++, createdAt: new Date().toISOString(), ...payload };
        bookingStatusHistories.push(row);
        return row;
      },
    },
    Commission: {},
  };

  return {
    models,
    state: {
      quoteRequests,
      bookings,
      bookingServiceItems,
      bookingChangeRequests,
      bookingPayments,
      bookingStatusHistories,
    },
  };
}

describe('Phase B7.6 — Integration Verification & Hardening', () => {
  test('Scenario A & B: Full multi-service lifecycle from handoff through confirmation, payment reconciliation, and completion', async () => {
    clearNotificationListeners();
    const events = [];
    for (const ev of Object.values(NOTIFICATION_EVENTS)) {
      onNotificationEvent(ev, (payload) => events.push({ ev, payload }));
    }

    const { models, state } = createIntegratedStore();

    // 1. B7.2 Handoff
    const handoff = await handoffQuoteRequestToBooking(10, 101, {
      role: 'traveller',
      modelsProvider: () => models,
    });
    assert.equal(handoff.quoteRequestStatus, 'booking_handoff');
    assert.equal(handoff.booking.status, 'pending_partner_confirmation');
    assert.equal(handoff.booking.serviceItems.length, 2);

    // Simulate multi-partner assignment on item 2
    state.bookingServiceItems[1].partnerId = 31;

    // 2. Partner 30 confirms item 1 -> partially_confirmed; Partner 31 cannot touch item 1
    await assert.rejects(
      () => confirmBookingServiceItem(1, 1, 301, { role: 'agency', modelsProvider: () => models }),
      { statusCode: 404 },
    );
    const c1 = await confirmBookingServiceItem(1, 1, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(c1.booking.status, 'partially_confirmed');

    // 3. Partner 31 confirms item 2 -> confirmed
    const c2 = await confirmBookingServiceItem(1, 2, 301, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(c2.booking.status, 'confirmed');

    // 4. Payment pending + reconciliation -> paid
    const pay = await createPendingBookingPayment(
      1,
      1,
      { amount: 3000, currency: 'EUR', paymentType: 'full' },
      { role: 'admin', idempotencyKey: 'int-pay-1', modelsProvider: () => models },
    );
    assert.equal(pay.payment.status, 'pending');
    const rec = await reconcileBookingPayment(1, pay.payment.id, 1, {
      role: 'admin',
      targetStatus: 'completed',
      modelsProvider: () => models,
    });
    assert.equal(rec.summary.paymentStatus, 'paid');
    assert.equal(rec.summary.outstandingBalance, 0);

    // 5. Partner 30 completes item 1 -> Booking stays 'confirmed' (sibling item 2 incomplete)
    const comp1 = await completeBookingServiceItem(1, 1, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(comp1.serviceItem.serviceStatus, 'completed');
    assert.equal(comp1.booking.status, 'confirmed');

    // 6. Partner 31 completes item 2 -> Booking becomes 'completed'
    const comp2 = await completeBookingServiceItem(1, 2, 301, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(comp2.booking.status, 'completed');
    assert.ok(events.some((e) => e.ev === NOTIFICATION_EVENTS.BOOKING_COMPLETED));

    clearNotificationListeners();
  });

  test('B7.6-DEF-01 & B7.6-DEF-02 Regression: Complete 12-case aggregate matrix and mixed cancelled+completed safety', async () => {
    assert.equal(
      computeAggregateBookingStatus([{ serviceStatus: 'confirmed' }, { serviceStatus: 'confirmed' }]),
      'confirmed',
    );
    assert.equal(
      computeAggregateBookingStatus([{ serviceStatus: 'completed' }, { serviceStatus: 'confirmed' }]),
      'confirmed',
    );
    assert.equal(
      computeAggregateBookingStatus([{ serviceStatus: 'completed' }, { serviceStatus: 'completed' }]),
      'completed',
    );
    assert.equal(
      computeAggregateBookingStatus([{ serviceStatus: 'completed' }, { serviceStatus: 'rejected' }]),
      'partially_confirmed',
    );
    assert.equal(
      computeAggregateBookingStatus([{ serviceStatus: 'completed' }, { serviceStatus: 'cancelled' }]),
      'partially_confirmed',
    );
    assert.equal(
      computeAggregateBookingStatus([{ serviceStatus: 'cancelled' }, { serviceStatus: 'cancelled' }]),
      'cancelled',
    );
    assert.equal(
      computeAggregateBookingStatus([{ serviceStatus: 'rejected' }, { serviceStatus: 'rejected' }]),
      'rejected',
    );
    assert.equal(
      computeAggregateBookingStatus([
        { serviceStatus: 'confirmed' },
        { serviceStatus: 'pending_confirmation' },
      ]),
      'partially_confirmed',
    );
    assert.equal(
      computeAggregateBookingStatus([
        { serviceStatus: 'pending_confirmation' },
        { serviceStatus: 'rejected' },
      ]),
      'partially_confirmed',
    );
    assert.throws(() => computeAggregateBookingStatus([]), { statusCode: 400 });
    assert.throws(() => computeAggregateBookingStatus([{ serviceStatus: 'bogus_status' }]), {
      statusCode: 400,
    });
    assert.throws(
      () =>
        computeAggregateBookingStatus([
          { serviceStatus: 'completed' },
          { serviceStatus: 'modification_requested' },
        ]),
      { statusCode: 400 },
    );

    // End-to-end mixed cancelled + completed flow
    const { models } = createIntegratedStore();
    await handoffQuoteRequestToBooking(10, 101, { role: 'traveller', modelsProvider: () => models });
    await confirmBookingServiceItem(1, 1, 300, { role: 'agency', modelsProvider: () => models });
    await confirmBookingServiceItem(1, 2, 300, { role: 'agency', modelsProvider: () => models });

    // Cancel service item 2 via B7.4
    const cr = await createBookingCancellationRequest(
      1,
      10,
      { bookingServiceItemId: 2, reason: 'No longer need airport transfer' },
      { role: 'traveller', modelsProvider: () => models },
    );
    const approved = await approveBookingChangeRequest(cr.changeRequest.id, 1, {
      role: 'admin',
      modelsProvider: () => models,
    });
    assert.equal(approved.bookingStatus, 'partially_confirmed');

    // Complete remaining item 1 -> must stay 'partially_confirmed' (NOT falsely 'completed')
    const comp1 = await completeBookingServiceItem(1, 1, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(comp1.booking.status, 'partially_confirmed');
  });

  test('Scenario C, D, E, F, G: Rejection, Modification decline, Payment edge cases, Concurrent reconciliation, and Security', async () => {
    const { models } = createIntegratedStore();
    await handoffQuoteRequestToBooking(10, 101, { role: 'traveller', modelsProvider: () => models });

    // Partner rejects item 1, confirms item 2 -> partially_confirmed
    await rejectBookingServiceItem(1, 1, 300, {
      role: 'agency',
      rejectionReason: 'Gulet dry-docked',
      modelsProvider: () => models,
    });
    const c2 = await confirmBookingServiceItem(1, 2, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(c2.booking.status, 'partially_confirmed');

    // Modification request + decline restores partially_confirmed
    const mod = await createBookingModificationRequest(
      1,
      10,
      {
        bookingServiceItemId: 2,
        reason: 'Adjust pickup time',
        requestedChanges: { notes: 'Pickup 14:00' },
      },
      { role: 'traveller', modelsProvider: () => models },
    );
    assert.equal(mod.bookingStatus, 'modification_requested');
    const dec = await declineBookingChangeRequest(mod.changeRequest.id, 1, {
      role: 'admin',
      responseNotes: 'Driver unavailable at 14:00',
      modelsProvider: () => models,
    });
    assert.equal(dec.bookingStatus, 'partially_confirmed');

    // Payment edge cases: negative, zero, > balance, wrong currency, refund type
    for (const bad of [
      { amount: -10, currency: 'EUR' },
      { amount: 0, currency: 'EUR' },
      { amount: 9999, currency: 'EUR' },
      { amount: 100, currency: 'USD' },
      { amount: 100, currency: 'EUR', paymentType: 'refund' },
    ]) {
      await assert.rejects(
        () =>
          createPendingBookingPayment(1, 1, bad, { role: 'admin', modelsProvider: () => models }),
        { statusCode: 400 },
      );
    }

    // Concurrent reconciliation & idempotency
    const pay = await createPendingBookingPayment(
      1,
      1,
      { amount: 500, currency: 'EUR', paymentReference: 'REF-CONC-1' },
      { role: 'admin', modelsProvider: () => models },
    );
    const [r1, r2] = await Promise.all([
      reconcileBookingPayment(1, pay.payment.id, 1, {
        role: 'admin',
        targetStatus: 'completed',
        modelsProvider: () => models,
      }),
      reconcileBookingPayment(1, pay.payment.id, 1, {
        role: 'admin',
        targetStatus: 'completed',
        modelsProvider: () => models,
      }),
    ]);
    assert.equal(r1.summary.totalPaid, 500);
    assert.equal(r2.summary.totalPaid, 500);

    // Cross-traveller & guest security
    await assert.rejects(
      () => getBookingPaymentsSummary(1, 999, { role: 'traveller', modelsProvider: () => models }),
      { statusCode: 404 },
    );
  });
});
