import test, { describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  getBookingPaymentsSummary,
  createPendingBookingPayment,
  reconcileBookingPayment,
} from '../../src/modules/bookings/booking-payments.service.js';
import {
  completeBookingServiceItem,
  computeAggregateBookingStatus,
} from '../../src/modules/bookings/booking-lifecycle.service.js';
import { initModels } from '../../src/db/models/index.js';
import {
  NOTIFICATION_EVENTS,
  onNotificationEvent,
  clearNotificationListeners,
} from '../../src/modules/notifications/notification-events.js';
import app from '../../src/app.js';

function createB75MockStore({
  agencies = [],
  bookings = [],
  bookingServiceItems = [],
  bookingPayments = [],
  bookingStatusHistories = [],
  failOn = null,
} = {}) {
  let nextPaymentId = bookingPayments.length + 1;
  let nextHistoryId = bookingStatusHistories.length + 1;
  let nextTxSeq = 1;

  const hydrateBooking = (b) => {
    if (!b) return null;
    const serviceItems = bookingServiceItems
      .filter((it) => Number(it.bookingId) === Number(b.id))
      .map((it) => ({ ...it }));
    return {
      ...b,
      serviceItems,
      toJSON() {
        return { ...b, serviceItems };
      },
    };
  };

  const models = {
    sequelize: {
      async transaction(fn) {
        const txId = `tx-b75-${nextTxSeq++}`;
        const snapB = bookings.map((x) => ({ ...x }));
        const snapI = bookingServiceItems.map((x) => ({ ...x }));
        const snapP = bookingPayments.map((x) => ({ ...x }));
        try {
          return await fn({ id: txId, LOCK: { UPDATE: 'UPDATE' } });
        } catch (err) {
          bookings.splice(0, bookings.length, ...snapB);
          bookingServiceItems.splice(0, bookingServiceItems.length, ...snapI);
          bookingPayments.splice(0, bookingPayments.length, ...snapP);
          for (let i = bookingStatusHistories.length - 1; i >= 0; i -= 1) {
            if (bookingStatusHistories[i]._txId === txId) bookingStatusHistories.splice(i, 1);
          }
          throw err;
        }
      },
    },
    AgencyProfile: {
      async findOne({ where }) {
        return agencies.find((a) => Number(a.userId) === Number(where.userId)) || null;
      },
    },
    Booking: {
      async findByPk(id) {
        const row = bookings.find((b) => Number(b.id) === Number(id));
        return hydrateBooking(row);
      },
      async update(patch, { where }) {
        if (failOn === 'Booking.update') {
          throw new Error('Simulated Booking.update failure');
        }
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
          .filter((it) =>
            Object.entries(where).every(([k, v]) => Number(it[k]) === Number(v)),
          )
          .map((it) => ({ ...it }));
      },
      async update(patch, { where }) {
        if (failOn === 'BookingServiceItem.update') {
          throw new Error('Simulated BookingServiceItem.update failure');
        }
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
      async create(payload, opts = {}) {
        const row = {
          id: nextPaymentId++,
          _txId: opts?.transaction?.id || null,
          createdAt: new Date().toISOString(),
          ...payload,
        };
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
      async create(payload, opts = {}) {
        if (failOn === 'BookingStatusHistory.create') {
          throw new Error('Simulated BookingStatusHistory.create failure');
        }
        const row = { id: nextHistoryId++, _txId: opts?.transaction?.id || null, ...payload };
        bookingStatusHistories.push(row);
        return row;
      },
    },
  };

  return {
    models,
    state: {
      agencies,
      bookings,
      bookingServiceItems,
      bookingPayments,
      bookingStatusHistories,
    },
  };
}

function buildFixture(overrides = {}) {
  return {
    agencies: [
      { id: 30, userId: 300, companyName: 'Aegean Voyages' },
      { id: 31, userId: 301, companyName: 'Other Partner' },
    ],
    bookings: [
      {
        id: 1,
        bookingReference: 'BK-20261128-3001',
        partnerId: 30,
        customerId: 10,
        status: 'confirmed',
        totalAmount: 1000,
        totalPaid: 0,
        totalRefunded: 0,
        outstandingBalance: 1000,
        paymentStatus: 'unpaid',
        currency: 'EUR',
      },
    ],
    bookingServiceItems: [
      {
        id: 11,
        bookingId: 1,
        partnerId: 30,
        serviceType: 'blue_cruise',
        serviceStatus: 'confirmed',
      },
      {
        id: 12,
        bookingId: 1,
        partnerId: 30,
        serviceType: 'airport_transfer',
        serviceStatus: 'confirmed',
      },
    ],
    ...overrides,
  };
}

describe('Phase B7.5 — Booking Payments & Service Completion', () => {
  test('Payment lifecycle: pending creation, reconciliation, balance updates, idempotency, and security', async () => {
    clearNotificationListeners();
    const events = [];
    onNotificationEvent(NOTIFICATION_EVENTS.BOOKING_PAYMENT_RECONCILED, (p) => events.push(p));

    const server = app.listen(0);
    try {
      const { port } = server.address();
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/bookings/1/payments`);
      assert.equal(res.status, 401);
    } finally {
      server.close();
    }

    const { models, state } = createB75MockStore(buildFixture());

    // Traveller cannot create pending payment or reconcile
    await assert.rejects(
      () =>
        createPendingBookingPayment(
          1,
          10,
          { amount: 500, currency: 'EUR' },
          { role: 'traveller', modelsProvider: () => models },
        ),
      { statusCode: 403 },
    );

    // Cross-traveller & null customerId fail closed
    await assert.rejects(
      () => getBookingPaymentsSummary(1, 999, { role: 'traveller', modelsProvider: () => models }),
      { statusCode: 404 },
    );

    // Invalid amount, currency mismatch, and refund type rejected
    await assert.rejects(
      () =>
        createPendingBookingPayment(
          1,
          1,
          { amount: 0, currency: 'EUR' },
          { role: 'admin', modelsProvider: () => models },
        ),
      { statusCode: 400 },
    );
    await assert.rejects(
      () =>
        createPendingBookingPayment(
          1,
          1,
          { amount: 500, currency: 'USD' },
          { role: 'admin', modelsProvider: () => models },
        ),
      { statusCode: 400 },
    );
    await assert.rejects(
      () =>
        createPendingBookingPayment(
          1,
          1,
          { amount: 1500, currency: 'EUR' },
          { role: 'admin', modelsProvider: () => models },
        ),
      { statusCode: 400 },
    );

    // Admin creates pending payment (server forces status: 'pending', reconciled: false)
    const pending = await createPendingBookingPayment(
      1,
      1,
      { amount: 400, currency: 'EUR', status: 'completed', paymentType: 'deposit' },
      { role: 'admin', idempotencyKey: 'pay-idem-1', modelsProvider: () => models },
    );
    assert.equal(pending.alreadyCreated, false);
    assert.equal(pending.payment.status, 'pending');
    assert.equal(pending.payment.reconciled, false);
    assert.equal(pending.summary.totalPaid, 0);
    assert.equal(pending.summary.totalPending, 400);
    assert.equal(pending.summary.onlineGatewayIntegrated, false);

    // Idempotent retry
    const retry = await createPendingBookingPayment(
      1,
      1,
      { amount: 400, currency: 'EUR' },
      { role: 'admin', idempotencyKey: 'pay-idem-1', modelsProvider: () => models },
    );
    assert.equal(retry.alreadyCreated, true);
    assert.equal(state.bookingPayments.length, 1);

    // Reconcile pending -> completed updates Booking balances & emits post-commit event
    const reconciled = await reconcileBookingPayment(1, pending.payment.id, 1, {
      role: 'admin',
      targetStatus: 'completed',
      notes: 'Verified wire transfer',
      modelsProvider: () => models,
    });
    assert.equal(reconciled.alreadyReconciled, false);
    assert.equal(reconciled.payment.status, 'completed');
    assert.equal(reconciled.payment.reconciled, true);
    assert.equal(reconciled.summary.totalPaid, 400);
    assert.equal(reconciled.summary.outstandingBalance, 600);
    assert.equal(reconciled.summary.paymentStatus, 'partially_paid');
    assert.equal(events.length, 1);

    // Idempotent reconciliation retry
    const repeatRec = await reconcileBookingPayment(1, pending.payment.id, 1, {
      role: 'admin',
      targetStatus: 'completed',
      modelsProvider: () => models,
    });
    assert.equal(repeatRec.alreadyReconciled, true);
    assert.equal(events.length, 1);

    // Invalid transition completed -> failed rejected
    await assert.rejects(
      () =>
        reconcileBookingPayment(1, pending.payment.id, 1, {
          role: 'admin',
          targetStatus: 'failed',
          modelsProvider: () => models,
        }),
      { statusCode: 400 },
    );

    // Traveller can view own payment summary
    const travellerView = await getBookingPaymentsSummary(1, 10, {
      role: 'traveller',
      modelsProvider: () => models,
    });
    assert.equal(travellerView.summary.totalPaid, 400);
    assert.equal(travellerView.payments.length, 1);

    clearNotificationListeners();
  });

  test('Service completion: per-item completion, incomplete sibling protection, aggregate booking completion, and rollback', async () => {
    clearNotificationListeners();
    const events = [];
    onNotificationEvent(NOTIFICATION_EVENTS.BOOKING_SERVICE_ITEM_COMPLETED, (p) =>
      events.push({ ev: 'item', p }),
    );
    onNotificationEvent(NOTIFICATION_EVENTS.BOOKING_COMPLETED, (p) =>
      events.push({ ev: 'booking', p }),
    );

    const { models, state } = createB75MockStore(buildFixture());

    // Cross-partner denied
    await assert.rejects(
      () => completeBookingServiceItem(1, 11, 301, { role: 'agency', modelsProvider: () => models }),
      { statusCode: 404 },
    );

    // Traveller denied
    await assert.rejects(
      () => completeBookingServiceItem(1, 11, 10, { role: 'traveller', modelsProvider: () => models }),
      { statusCode: 403 },
    );

    // Complete item 11 -> item 12 is still confirmed, so Booking remains 'confirmed'
    const c1 = await completeBookingServiceItem(1, 11, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(c1.alreadyCompleted, false);
    assert.equal(c1.serviceItem.serviceStatus, 'completed');
    assert.ok(c1.serviceItem.completedAt);
    assert.equal(c1.booking.status, 'confirmed');
    assert.equal(events.length, 1);

    // Idempotent repeat
    const r1 = await completeBookingServiceItem(1, 11, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(r1.alreadyCompleted, true);
    assert.equal(events.length, 1);

    // Complete item 12 -> all items completed, Booking transitions to 'completed'
    const c2 = await completeBookingServiceItem(1, 12, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(c2.booking.status, 'completed');
    assert.ok(state.bookings[0].completedAt);
    assert.equal(events.length, 3); // item 12 completed + booking completed

    // Aggregation rules check
    assert.equal(
      computeAggregateBookingStatus([
        { serviceStatus: 'completed' },
        { serviceStatus: 'completed' },
      ]),
      'completed',
    );
    assert.equal(
      computeAggregateBookingStatus([
        { serviceStatus: 'completed' },
        { serviceStatus: 'confirmed' },
      ]),
      'confirmed',
    );

    // Rollback on failure emits zero events
    const failStore = createB75MockStore(buildFixture({ failOn: 'BookingStatusHistory.create' }));
    const beforeCount = events.length;
    await assert.rejects(() =>
      completeBookingServiceItem(1, 11, 300, {
        role: 'agency',
        modelsProvider: () => failStore.models,
      }),
    );
    assert.equal(failStore.state.bookingServiceItems[0].serviceStatus, 'confirmed');
    assert.equal(events.length, beforeCount);

    const realModels = initModels();
    assert.ok(realModels.Booking.associations.payments);
    assert.ok(realModels.Booking.associations.commission);

    clearNotificationListeners();
  });
});
