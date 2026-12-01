import test, { describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  createBookingModificationRequest,
  createBookingCancellationRequest,
  listTravellerBookingChangeRequests,
  getTravellerBookingChangeRequest,
  withdrawBookingChangeRequest,
  listPartnerBookingChangeRequests,
  respondToPartnerBookingChangeRequest,
  listAdminBookingChangeRequests,
  getAdminBookingChangeRequest,
  approveBookingChangeRequest,
  declineBookingChangeRequest,
} from '../../src/modules/bookings/booking-change-requests.service.js';
import { initModels } from '../../src/db/models/index.js';
import {
  NOTIFICATION_EVENTS,
  onNotificationEvent,
  clearNotificationListeners,
} from '../../src/modules/notifications/notification-events.js';
import app from '../../src/app.js';

function createB74MockStore({
  agencies = [],
  bookings = [],
  bookingServiceItems = [],
  bookingChangeRequests = [],
  bookingStatusHistories = [],
  failOn = null,
} = {}) {
  let nextCrId = bookingChangeRequests.length + 1;
  let nextHistoryId = bookingStatusHistories.length + 1;
  let nextTxSeq = 1;

  const models = {
    sequelize: {
      async transaction(fn) {
        const txId = `tx-b74-${nextTxSeq++}`;
        const snapB = bookings.map((x) => ({ ...x }));
        const snapI = bookingServiceItems.map((x) => ({ ...x }));
        const snapCR = bookingChangeRequests.map((x) => ({ ...x }));
        try {
          return await fn({ id: txId, LOCK: { UPDATE: 'UPDATE' } });
        } catch (err) {
          bookings.splice(0, bookings.length, ...snapB);
          bookingServiceItems.splice(0, bookingServiceItems.length, ...snapI);
          bookingChangeRequests.splice(0, bookingChangeRequests.length, ...snapCR);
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
        return row ? { ...row } : null;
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
          .filter((r) =>
            Object.entries(where).every(([k, v]) => Number(r[k]) === Number(v)),
          )
          .map((r) => ({ ...r }));
      },
      async findAndCountAll({ where = {}, limit = 20, offset = 0 } = {}) {
        const filtered = bookingChangeRequests.filter((r) =>
          Object.entries(where).every(([k, v]) => String(r[k]) === String(v)),
        );
        return { count: filtered.length, rows: filtered.slice(offset, offset + limit) };
      },
      async create(payload, opts = {}) {
        if (failOn === 'BookingChangeRequest.create') {
          throw new Error('Simulated BookingChangeRequest.create failure');
        }
        const row = {
          id: nextCrId++,
          _txId: opts?.transaction?.id || null,
          createdAt: new Date().toISOString(),
          ...payload,
        };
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
      bookingChangeRequests,
      bookingStatusHistories,
    },
  };
}

function buildFixture(overrides = {}) {
  return {
    agencies: [
      { id: 30, userId: 300, companyName: 'Aegean Voyages' },
      { id: 31, userId: 301, companyName: 'Transfer Co' },
    ],
    bookings: [
      {
        id: 1,
        bookingReference: 'BK-20261128-2001',
        partnerId: 30,
        customerId: 10,
        status: 'confirmed',
        totalAmount: 4200,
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
        partnerId: 31,
        serviceType: 'airport_transfer',
        serviceStatus: 'confirmed',
      },
    ],
    ...overrides,
  };
}

describe('Phase B7.4 — Booking Modification & Cancellation Workflows', () => {
  test('Traveller: modification & cancellation requests, idempotency, conflict protection, and withdrawal', async () => {
    clearNotificationListeners();
    const events = [];
    for (const ev of [
      NOTIFICATION_EVENTS.BOOKING_MODIFICATION_REQUESTED,
      NOTIFICATION_EVENTS.BOOKING_CANCELLATION_REQUESTED,
      NOTIFICATION_EVENTS.BOOKING_CHANGE_REQUEST_WITHDRAWN,
    ]) {
      onNotificationEvent(ev, (p) => events.push({ ev, p }));
    }

    const { models, state } = createB74MockStore(buildFixture());

    // Service-item modification request
    const mod = await createBookingModificationRequest(
      1,
      10,
      {
        bookingServiceItemId: 11,
        reason: 'Need to shift cruise dates by one day',
        requestedChanges: { startDate: '2026-12-11', endDate: '2026-12-15' },
      },
      { role: 'traveller', idempotencyKey: 'idem-mod-1', modelsProvider: () => models },
    );
    assert.equal(mod.alreadyRequested, false);
    assert.equal(mod.changeRequest.status, 'pending');
    assert.equal(mod.changeRequest.requestType, 'modification');
    assert.equal(mod.bookingStatus, 'modification_requested');
    assert.equal(state.bookingServiceItems[0].serviceStatus, 'modification_requested');
    assert.equal(state.bookingServiceItems[1].serviceStatus, 'confirmed'); // unrelated item untouched
    assert.equal(events.length, 1);

    // Idempotent retry with same idempotencyKey
    const retry = await createBookingModificationRequest(
      1,
      10,
      {
        bookingServiceItemId: 11,
        reason: 'Need to shift cruise dates by one day',
        requestedChanges: { startDate: '2026-12-11', endDate: '2026-12-15' },
      },
      { role: 'traveller', idempotencyKey: 'idem-mod-1', modelsProvider: () => models },
    );
    assert.equal(retry.alreadyRequested, true);
    assert.equal(state.bookingChangeRequests.length, 1);
    assert.equal(events.length, 1);

    // Conflicting cancellation request on same service item is blocked (409)
    await assert.rejects(
      () =>
        createBookingCancellationRequest(
          1,
          10,
          { bookingServiceItemId: 11, reason: 'Cancel instead' },
          { role: 'traveller', modelsProvider: () => models },
        ),
      { statusCode: 409 },
    );

    // Traveller lists & views own change requests
    const list = await listTravellerBookingChangeRequests(1, 10, {
      role: 'traveller',
      modelsProvider: () => models,
    });
    assert.equal(list.length, 1);
    const single = await getTravellerBookingChangeRequest(1, mod.changeRequest.id, 10, {
      role: 'traveller',
      modelsProvider: () => models,
    });
    assert.equal(single.id, mod.changeRequest.id);

    // Traveller withdraws pending modification -> restores Booking & item status
    const withdrawn = await withdrawBookingChangeRequest(1, mod.changeRequest.id, 10, {
      role: 'traveller',
      notes: 'Keep original dates',
      modelsProvider: () => models,
    });
    assert.equal(withdrawn.changeRequest.status, 'withdrawn');
    assert.equal(withdrawn.bookingStatus, 'confirmed');
    assert.equal(state.bookingServiceItems[0].serviceStatus, 'confirmed');
    assert.equal(events.length, 2);

    clearNotificationListeners();
  });

  test('Traveller security & validation: unauthenticated HTTP 401, cross-traveller 404, null customerId, terminal booking, invalid payload', async () => {
    const server = app.listen(0);
    try {
      const { port } = server.address();
      const res1 = await fetch(`http://127.0.0.1:${port}/api/v1/bookings/1/modification-requests`, {
        method: 'POST',
      });
      assert.equal(res1.status, 401);
      const res2 = await fetch(`http://127.0.0.1:${port}/api/v1/admin/booking-change-requests`);
      assert.equal(res2.status, 401);
    } finally {
      server.close();
    }

    const { models } = createB74MockStore(buildFixture());

    // Cross-traveller fails closed (404)
    await assert.rejects(
      () =>
        createBookingCancellationRequest(
          1,
          999,
          { reason: 'Cancel please' },
          { role: 'traveller', modelsProvider: () => models },
        ),
      { statusCode: 404 },
    );

    // Null customerId (guest booking) fails closed (404)
    const guestStore = createB74MockStore(
      buildFixture({ bookings: [{ id: 1, partnerId: 30, customerId: null, status: 'confirmed' }] }),
    );
    await assert.rejects(
      () =>
        createBookingCancellationRequest(
          1,
          10,
          { reason: 'Cancel please' },
          { role: 'traveller', modelsProvider: () => guestStore.models },
        ),
      { statusCode: 404 },
    );

    // Terminal booking rejected (400)
    for (const term of ['rejected', 'completed', 'cancelled']) {
      const termStore = createB74MockStore(
        buildFixture({ bookings: [{ id: 1, partnerId: 30, customerId: 10, status: term }] }),
      );
      await assert.rejects(
        () =>
          createBookingCancellationRequest(
            1,
            10,
            { reason: 'Cancel please' },
            { role: 'traveller', modelsProvider: () => termStore.models },
          ),
        { statusCode: 400 },
      );
    }

    // Invalid payload (bad dates, unsupported field, short reason) rejected (400)
    await assert.rejects(
      () =>
        createBookingModificationRequest(
          1,
          10,
          {
            reason: 'Bad dates',
            requestedChanges: { startDate: '2026-12-15', endDate: '2026-12-10' },
          },
          { role: 'traveller', modelsProvider: () => models },
        ),
      { statusCode: 400 },
    );
    await assert.rejects(
      () =>
        createBookingModificationRequest(
          1,
          10,
          { reason: 'Hack price', requestedChanges: { totalAmount: 1 } },
          { role: 'traveller', modelsProvider: () => models },
        ),
      { statusCode: 400 },
    );
    await assert.rejects(
      () =>
        createBookingCancellationRequest(
          1,
          10,
          { reason: '  ' },
          { role: 'traveller', modelsProvider: () => models },
        ),
      { statusCode: 400 },
    );
  });

  test('Partner & Admin workflows: scoped access, cross-partner isolation, approval, decline, and idempotency', async () => {
    clearNotificationListeners();
    const events = [];
    for (const ev of [
      NOTIFICATION_EVENTS.BOOKING_CHANGE_REQUEST_APPROVED,
      NOTIFICATION_EVENTS.BOOKING_CHANGE_REQUEST_DECLINED,
    ]) {
      onNotificationEvent(ev, (p) => events.push({ ev, p }));
    }

    const { models, state } = createB74MockStore(buildFixture());

    // Traveller creates item-11 modification (partner 30) and whole-booking cancellation? No, item-12 cancellation (partner 31)
    const cr1 = await createBookingModificationRequest(
      1,
      10,
      {
        bookingServiceItemId: 11,
        reason: 'Add 1 passenger',
        requestedChanges: { passengerCount: 4 },
      },
      { role: 'traveller', modelsProvider: () => models },
    );

    // Partner 30 sees cr1; partner 31 sees nothing for item 11
    const p30List = await listPartnerBookingChangeRequests(1, 300, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(p30List.length, 1);

    const p31List = await listPartnerBookingChangeRequests(1, 301, {
      role: 'agency',
      modelsProvider: () => models,
    });
    assert.equal(p31List.length, 0);

    // Partner 31 cannot respond to Partner 30's item request (404)
    await assert.rejects(
      () =>
        respondToPartnerBookingChangeRequest(1, cr1.changeRequest.id, 301, {
          role: 'agency',
          decision: 'approved',
          modelsProvider: () => models,
        }),
      { statusCode: 404 },
    );

    // Partner 30 declines cr1 with mandatory notes -> restores Booking & item 11 to confirmed
    const p30Decline = await respondToPartnerBookingChangeRequest(1, cr1.changeRequest.id, 300, {
      role: 'agency',
      decision: 'declined',
      responseNotes: 'Max boat capacity reached',
      modelsProvider: () => models,
    });
    assert.equal(p30Decline.changeRequest.status, 'declined');
    assert.equal(p30Decline.bookingStatus, 'confirmed');
    assert.equal(state.bookingServiceItems[0].serviceStatus, 'confirmed');
    assert.equal(events.length, 1);

    // Cannot approve an already-declined request (400)
    await assert.rejects(
      () =>
        approveBookingChangeRequest(cr1.changeRequest.id, 1, {
          role: 'admin',
          modelsProvider: () => models,
        }),
      { statusCode: 400 },
    );

    // Admin cannot be spoofed by non-admin (403)
    await assert.rejects(
      () => listAdminBookingChangeRequests({ role: 'traveller', modelsProvider: () => models }),
      { statusCode: 403 },
    );

    // Traveller creates whole-booking cancellation -> Admin lists, inspects, and approves -> Booking becomes cancelled without modifying payment/commission
    const cr2 = await createBookingCancellationRequest(
      1,
      10,
      { reason: 'Trip postponed indefinitely' },
      { role: 'traveller', modelsProvider: () => models },
    );

    // Partner cannot unilaterally approve multi-partner whole-booking request (403)
    await assert.rejects(
      () =>
        respondToPartnerBookingChangeRequest(1, cr2.changeRequest.id, 300, {
          role: 'agency',
          decision: 'approved',
          modelsProvider: () => models,
        }),
      { statusCode: 403 },
    );

    const adminList = await listAdminBookingChangeRequests({
      role: 'admin',
      status: 'pending',
      modelsProvider: () => models,
    });
    assert.equal(adminList.items.length, 1);

    const adminDetail = await getAdminBookingChangeRequest(cr2.changeRequest.id, {
      role: 'admin',
      modelsProvider: () => models,
    });
    assert.equal(adminDetail.booking.id, 1);

    const approved = await approveBookingChangeRequest(cr2.changeRequest.id, 900, {
      role: 'admin',
      responseNotes: 'Cancellation approved per policy',
      modelsProvider: () => models,
    });
    assert.equal(approved.alreadyDecided, false);
    assert.equal(approved.changeRequest.status, 'approved');
    assert.equal(approved.bookingStatus, 'cancelled');
    assert.equal(state.bookings[0].totalAmount, 4200); // financial fields untouched

    // Idempotent repeat approval -> no duplicate history or events
    const historyCount = state.bookingStatusHistories.length;
    const eventCount = events.length;
    const repeatApprove = await approveBookingChangeRequest(cr2.changeRequest.id, 900, {
      role: 'admin',
      modelsProvider: () => models,
    });
    assert.equal(repeatApprove.alreadyDecided, true);
    assert.equal(state.bookingStatusHistories.length, historyCount);
    assert.equal(events.length, eventCount);

    // Decline requires notes
    await assert.rejects(
      () =>
        declineBookingChangeRequest(cr2.changeRequest.id, 900, {
          role: 'admin',
          responseNotes: ' ',
          modelsProvider: () => models,
        }),
      { statusCode: 400 },
    );

    clearNotificationListeners();
  });

  test('Transactions, rollback, no pre-commit events, listener isolation, and model compatibility', async () => {
    clearNotificationListeners();
    const events = [];
    onNotificationEvent(NOTIFICATION_EVENTS.BOOKING_MODIFICATION_REQUESTED, (p) => events.push(p));

    for (const failOn of [
      'BookingChangeRequest.create',
      'Booking.update',
      'BookingStatusHistory.create',
    ]) {
      const { models, state } = createB74MockStore(buildFixture({ failOn }));
      await assert.rejects(() =>
        createBookingModificationRequest(
          1,
          10,
          { reason: 'Change dates', requestedChanges: { startDate: '2026-12-12' } },
          { role: 'traveller', modelsProvider: () => models },
        ),
      );
      assert.equal(state.bookingChangeRequests.length, 0);
      assert.equal(state.bookings[0].status, 'confirmed');
      assert.equal(state.bookingStatusHistories.length, 0);
      assert.equal(events.length, 0);
    }

    onNotificationEvent(NOTIFICATION_EVENTS.BOOKING_MODIFICATION_REQUESTED, () => {
      throw new Error('Listener crashed');
    });
    const { models, state } = createB74MockStore(buildFixture());
    const res = await createBookingModificationRequest(
      1,
      10,
      { reason: 'Change dates', requestedChanges: { startDate: '2026-12-12' } },
      { role: 'traveller', modelsProvider: () => models },
    );
    assert.equal(res.changeRequest.status, 'pending');
    assert.equal(state.bookings[0].status, 'modification_requested');

    const realModels = initModels();
    assert.ok(realModels.Booking.associations.changeRequests);
    assert.ok(realModels.Booking.associations.commission);
    assert.ok(realModels.Booking.associations.payments);

    clearNotificationListeners();
  });
});
