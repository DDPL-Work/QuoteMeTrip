import test, { describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  computeAggregateBookingStatus,
  confirmBookingServiceItem,
  rejectBookingServiceItem,
  listPartnerBookings,
  getPartnerBookingDetail,
  getPartnerServiceItemDetail,
} from '../../src/modules/bookings/booking-lifecycle.service.js';
import { handoffQuoteRequestToBooking } from '../../src/modules/bookings/booking-handoff.service.js';
import {
  BOOKING_STATUSES as CONSTANTS_BOOKING_STATUSES,
  BOOKING_TRANSITIONS as CONSTANTS_BOOKING_TRANSITIONS,
  LEGACY_BOOKING_STATUSES,
  LEGACY_BOOKING_TRANSITIONS,
} from '../../src/modules/bookings/booking.constants.js';
import {
  BOOKING_STATUSES as MODEL_BOOKING_STATUSES,
  BOOKING_TRANSITIONS as MODEL_BOOKING_TRANSITIONS,
} from '../../src/db/models/Booking.js';
import {
  validateBookingStatusTransition,
  validateServiceItemTransition,
} from '../../src/modules/bookings/booking.validation.js';
import { initModels } from '../../src/db/models/index.js';
import {
  NOTIFICATION_EVENTS,
  onNotificationEvent,
  clearNotificationListeners,
} from '../../src/modules/notifications/notification-events.js';
import app from '../../src/app.js';

function createB73MockStore({
  agencies = [],
  bookings = [],
  bookingServiceItems = [],
  bookingStatusHistories = [],
  failOn = null,
} = {}) {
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
        const txId = `tx-b73-${nextTxSeq++}`;
        const snapBookings = bookings.map((x) => ({ ...x }));
        const snapItems = bookingServiceItems.map((x) => ({ ...x }));
        try {
          return await fn({ id: txId, LOCK: { UPDATE: 'UPDATE' } });
        } catch (err) {
          bookings.splice(0, bookings.length, ...snapBookings);
          bookingServiceItems.splice(0, bookingServiceItems.length, ...snapItems);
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
      async findAndCountAll({ where = {}, limit = 20, offset = 0 } = {}) {
        const filtered = bookings
          .filter((b) => (where.status ? b.status === where.status : true))
          .map(hydrateBooking)
          .filter((b) => b.serviceItems.length > 0);
        return {
          count: filtered.length,
          rows: filtered.slice(offset, offset + limit),
        };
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
          .filter((it) => Number(it.bookingId) === Number(where.bookingId))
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
    state: { agencies, bookings, bookingServiceItems, bookingStatusHistories },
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
        bookingReference: 'BK-20261128-1001',
        quoteRequestId: 101,
        quotationId: 501,
        partnerId: 30,
        customerId: 10,
        status: 'pending_partner_confirmation',
        totalAmount: 4200,
        currency: 'EUR',
        quotationVersion: 1,
        servicesSummary: ['blue_cruise', 'airport_transfer'],
        destinationsSummary: ['Bodrum'],
        commercialSnapshot: {
          snapshotVersion: 1,
          quoteRequest: { id: 101, referenceNo: 'QMT-101', adultsCount: 2, childrenCount: 0 },
          quotation: { id: 501, version: 1, totalAmount: 4200, currency: 'EUR' },
          items: [{ id: 1, title: 'Gulet', totalPrice: 4200 }],
        },
      },
    ],
    bookingServiceItems: [
      {
        id: 11,
        bookingId: 1,
        quoteRequestId: 101,
        quotationId: 501,
        partnerId: 30,
        quoteRequestServiceId: 201,
        serviceType: 'blue_cruise',
        serviceStatus: 'pending_confirmation',
        destinationCity: 'Bodrum',
        currency: 'EUR',
        allocatedAmount: null,
      },
      {
        id: 12,
        bookingId: 1,
        quoteRequestId: 101,
        quotationId: 501,
        partnerId: 30,
        quoteRequestServiceId: 202,
        serviceType: 'airport_transfer',
        serviceStatus: 'pending_confirmation',
        destinationCity: 'Bodrum',
        currency: 'EUR',
        allocatedAmount: null,
      },
    ],
    ...overrides,
  };
}

describe('Phase B7.3 — Booking Lifecycle & Partner Service Operations', () => {
  test('A: Partner ownership, retrieval scoping, unauthenticated HTTP 401, and role enforcement', async () => {
    const server = app.listen(0);
    try {
      const { port } = server.address();
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/bookings/partner/assigned`);
      assert.equal(res.status, 401);
      const confirmRes = await fetch(
        `http://127.0.0.1:${port}/api/v1/bookings/1/service-items/11/confirm`,
        { method: 'POST' },
      );
      assert.equal(confirmRes.status, 401);
    } finally {
      server.close();
    }

    const { models } = createB73MockStore(buildFixture());

    // Assigned partner can list and retrieve their booking & service item
    const list = await listPartnerBookings(300, { role: 'agency', modelsProvider: () => models });
    assert.equal(list.items.length, 1);
    assert.equal(list.items[0].serviceItems.length, 2);

    const detail = await getPartnerBookingDetail(1, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(detail.id, 1);
    assert.equal(detail.customerId, undefined); // traveller ownership/PII not exposed

    const item = await getPartnerServiceItemDetail(1, 11, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(item.id, 11);

    // Other partner cannot view, confirm, or reject (404 without leakage)
    await assert.rejects(
      () => getPartnerBookingDetail(1, 301, { role: 'agency', modelsProvider: () => models }),
      { statusCode: 404 },
    );
    await assert.rejects(
      () => getPartnerServiceItemDetail(1, 11, 301, { role: 'agency', modelsProvider: () => models }),
      { statusCode: 404 },
    );
    await assert.rejects(
      () => confirmBookingServiceItem(1, 11, 301, { role: 'agency', modelsProvider: () => models }),
      { statusCode: 404 },
    );
    await assert.rejects(
      () =>
        rejectBookingServiceItem(1, 11, 301, {
          role: 'agency',
          rejectionReason: 'Unavailable',
          modelsProvider: () => models,
        }),
      { statusCode: 404 },
    );

    // Missing AgencyProfile fails closed (403)
    await assert.rejects(
      () => confirmBookingServiceItem(1, 11, 999, { role: 'agency', modelsProvider: () => models }),
      { statusCode: 403 },
    );

    // Traveller role forbidden (403)
    await assert.rejects(
      () => confirmBookingServiceItem(1, 11, 10, { role: 'traveller', modelsProvider: () => models }),
      { statusCode: 403 },
    );
  });

  test('B & F: Confirmation workflow, partial->confirmed aggregation, history, post-commit events, and idempotency', async () => {
    clearNotificationListeners();
    const events = [];
    for (const ev of [
      NOTIFICATION_EVENTS.BOOKING_SERVICE_ITEM_CONFIRMED,
      NOTIFICATION_EVENTS.BOOKING_STATUS_CHANGED,
      NOTIFICATION_EVENTS.BOOKING_PARTIALLY_CONFIRMED,
      NOTIFICATION_EVENTS.BOOKING_CONFIRMED,
    ]) {
      onNotificationEvent(ev, (payload) => events.push({ ev, payload }));
    }

    const { models, state } = createB73MockStore(buildFixture());

    // Confirm first item -> partially_confirmed
    const res1 = await confirmBookingServiceItem(1, 11, 300, {
      role: 'agency',
      notes: 'Vessel reserved',
      modelsProvider: () => models,
    });
    assert.equal(res1.alreadyConfirmed, false);
    assert.equal(res1.serviceItem.serviceStatus, 'confirmed');
    assert.ok(res1.serviceItem.confirmedAt);
    assert.equal(res1.booking.status, 'partially_confirmed');
    assert.equal(state.bookingStatusHistories.length, 2); // item + aggregate

    assert.equal(events.length, 3); // ITEM_CONFIRMED + STATUS_CHANGED + PARTIALLY_CONFIRMED

    // Idempotent repeat of item 11 -> no duplicate history or events
    const repeat1 = await confirmBookingServiceItem(1, 11, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(repeat1.alreadyConfirmed, true);
    assert.equal(state.bookingStatusHistories.length, 2);
    assert.equal(events.length, 3);

    // Confirm second item -> confirmed
    const res2 = await confirmBookingServiceItem(1, 12, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(res2.booking.status, 'confirmed');
    assert.ok(res2.booking.partnerConfirmedAt);
    assert.equal(state.bookingStatusHistories.length, 4);
    assert.equal(events.length, 6); // + ITEM_CONFIRMED + STATUS_CHANGED + BOOKING_CONFIRMED

    // Confirmed item cannot be rejected or reset
    await assert.rejects(
      () =>
        rejectBookingServiceItem(1, 11, 300, {
          role: 'agency',
          rejectionReason: 'Changed mind',
          modelsProvider: () => models,
        }),
      { statusCode: 400 },
    );
    assert.throws(() => validateServiceItemTransition('confirmed', 'pending_confirmation'), {
      statusCode: 400,
    });

    clearNotificationListeners();
  });

  test('C: Rejection workflow requires meaningful reason, records history/events, aggregates to rejected, and blocks re-confirm', async () => {
    clearNotificationListeners();
    const events = [];
    for (const ev of [
      NOTIFICATION_EVENTS.BOOKING_SERVICE_ITEM_REJECTED,
      NOTIFICATION_EVENTS.BOOKING_STATUS_CHANGED,
      NOTIFICATION_EVENTS.BOOKING_REJECTED,
    ]) {
      onNotificationEvent(ev, (payload) => events.push({ ev, payload }));
    }

    const { models, state } = createB73MockStore(
      buildFixture({
        bookingServiceItems: [
          {
            id: 11,
            bookingId: 1,
            partnerId: 30,
            quoteRequestServiceId: 201,
            serviceType: 'blue_cruise',
            serviceStatus: 'pending_confirmation',
            currency: 'EUR',
          },
        ],
      }),
    );

    // Empty & whitespace-only reasons rejected
    for (const badReason of ['', '   ', 'ab', null, undefined]) {
      await assert.rejects(
        () =>
          rejectBookingServiceItem(1, 11, 300, {
            role: 'agency',
            rejectionReason: badReason,
            modelsProvider: () => models,
          }),
        { statusCode: 400 },
      );
    }

    const rej = await rejectBookingServiceItem(1, 11, 300, {
      role: 'agency',
      rejectionReason: 'Gulet under maintenance on selected dates',
      modelsProvider: () => models,
    });
    assert.equal(rej.alreadyRejected, false);
    assert.equal(rej.serviceItem.serviceStatus, 'rejected');
    assert.equal(rej.serviceItem.rejectionReason, 'Gulet under maintenance on selected dates');
    assert.equal(rej.booking.status, 'rejected');
    assert.equal(state.bookingStatusHistories.length, 2);
    assert.equal(events.length, 3);

    // Idempotent repeat
    const repeat = await rejectBookingServiceItem(1, 11, 300, {
      role: 'agency',
      rejectionReason: 'Gulet under maintenance on selected dates',
      modelsProvider: () => models,
    });
    assert.equal(repeat.alreadyRejected, true);
    assert.equal(state.bookingStatusHistories.length, 2);
    assert.equal(events.length, 3);

    // Rejected item cannot be confirmed
    await assert.rejects(
      () => confirmBookingServiceItem(1, 11, 300, { role: 'agency', modelsProvider: () => models }),
      { statusCode: 400 },
    );

    clearNotificationListeners();
  });

  test('D: Booking aggregation matrix, excluded states preservation, and empty/invalid guards', async () => {
    assert.equal(
      computeAggregateBookingStatus([
        { serviceStatus: 'pending_confirmation' },
        { serviceStatus: 'pending_confirmation' },
      ]),
      'pending_partner_confirmation',
    );
    assert.equal(
      computeAggregateBookingStatus([{ serviceStatus: 'confirmed' }, { serviceStatus: 'confirmed' }]),
      'confirmed',
    );
    assert.equal(
      computeAggregateBookingStatus([{ serviceStatus: 'rejected' }, { serviceStatus: 'rejected' }]),
      'rejected',
    );
    assert.equal(
      computeAggregateBookingStatus([
        { serviceStatus: 'pending_confirmation' },
        { serviceStatus: 'confirmed' },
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
    assert.equal(
      computeAggregateBookingStatus([
        { serviceStatus: 'confirmed' },
        { serviceStatus: 'rejected' },
      ]),
      'partially_confirmed',
    );
    assert.equal(
      computeAggregateBookingStatus([
        { serviceStatus: 'pending_confirmation' },
        { serviceStatus: 'confirmed' },
        { serviceStatus: 'rejected' },
      ]),
      'partially_confirmed',
    );

    assert.throws(() => computeAggregateBookingStatus([]), { statusCode: 400 });
    assert.equal(
      computeAggregateBookingStatus([{ serviceStatus: 'cancelled' }]),
      'cancelled',
    );
    assert.throws(() => computeAggregateBookingStatus([{ serviceStatus: 'modification_requested' }]), {
      statusCode: 400,
    });

    // Excluded booking lifecycle states cannot be overwritten by partner operations
    for (const excluded of ['cancelled', 'completed', 'modification_requested', 'cancellation_requested']) {
      const { models } = createB73MockStore(
        buildFixture({
          bookings: [{ id: 1, partnerId: 30, customerId: 10, status: excluded }],
        }),
      );
      await assert.rejects(
        () => confirmBookingServiceItem(1, 11, 300, { role: 'agency', modelsProvider: () => models }),
        { statusCode: 400 },
      );
    }
  });

  test('E: Reconciled Booking status definitions and transition validation', () => {
    assert.deepEqual(CONSTANTS_BOOKING_STATUSES, MODEL_BOOKING_STATUSES);
    assert.deepEqual(CONSTANTS_BOOKING_TRANSITIONS, MODEL_BOOKING_TRANSITIONS);
    assert.deepEqual(LEGACY_BOOKING_STATUSES, [
      'pending_partner_confirmation',
      'confirmed',
      'rejected',
      'completed',
      'cancelled',
    ]);
    assert.ok(Array.isArray(LEGACY_BOOKING_TRANSITIONS.pending_partner_confirmation));

    // Valid B7.3 transitions pass
    validateBookingStatusTransition('pending_partner_confirmation', 'partially_confirmed');
    validateBookingStatusTransition('partially_confirmed', 'confirmed');
    validateBookingStatusTransition('partially_confirmed', 'rejected');

    // Invalid transitions fail
    assert.throws(() => validateBookingStatusTransition('confirmed', 'pending_partner_confirmation'), {
      statusCode: 400,
    });
    assert.throws(() => validateBookingStatusTransition('rejected', 'confirmed'), {
      statusCode: 400,
    });
  });

  test('F & G: Transaction rollback on item/history/aggregate failure, no pre-commit events, and listener fault isolation', async () => {
    clearNotificationListeners();
    const events = [];
    onNotificationEvent(NOTIFICATION_EVENTS.BOOKING_SERVICE_ITEM_CONFIRMED, (p) => events.push(p));

    for (const failOn of [
      'BookingServiceItem.update',
      'BookingStatusHistory.create',
      'Booking.update',
    ]) {
      const { models, state } = createB73MockStore(buildFixture({ failOn }));
      await assert.rejects(() =>
        confirmBookingServiceItem(1, 11, 300, { role: 'agency', modelsProvider: () => models }),
      );
      assert.equal(state.bookingServiceItems[0].serviceStatus, 'pending_confirmation');
      assert.equal(state.bookings[0].status, 'pending_partner_confirmation');
      assert.equal(state.bookingStatusHistories.length, 0);
      assert.equal(events.length, 0);
    }

    // Listener failure must not corrupt committed Booking state
    onNotificationEvent(NOTIFICATION_EVENTS.BOOKING_SERVICE_ITEM_CONFIRMED, () => {
      throw new Error('Listener crashed');
    });
    const { models, state } = createB73MockStore(buildFixture());
    const ok = await confirmBookingServiceItem(1, 11, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(ok.serviceItem.serviceStatus, 'confirmed');
    assert.equal(state.bookings[0].status, 'partially_confirmed');

    clearNotificationListeners();
  });

  test('H: Model associations and B7.2 handoff compatibility remain intact', () => {
    const models = initModels();
    assert.ok(models.Booking.associations.commission);
    assert.ok(models.Booking.associations.payments);
    assert.ok(models.Booking.associations.serviceItems);
    assert.ok(models.Booking.associations.statusHistories);
    assert.equal(typeof handoffQuoteRequestToBooking, 'function');
  });
});
