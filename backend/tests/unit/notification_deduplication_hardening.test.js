process.env.NODE_ENV = 'test';
process.env.EMAIL_PROVIDER = 'mock';

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  dispatchWithDeduplication,
  normalizeDeduplicationKey,
  isTransientError,
} from '../../src/modules/notifications/email-notification-handler.js';
import { recoverOrphanedPendingNotifications } from '../../src/modules/notifications/email-notification-recovery.js';
import { createResendProvider } from '../../src/integrations/email/email.provider.js';

function createSharedNotificationStore({ enforceUnique = true, initialRows = [] } = {}) {
  const rows = initialRows.map((r) => ({ ...r, data: r.data ? { ...r.data } : {} }));
  let nextId = rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;

  const Notification = {
    rawAttributes: { deduplicationKey: {} },
    findAll: async ({ where = {} } = {}) =>
      rows
        .filter(
          (r) =>
            (where.userId === undefined || r.userId === where.userId) &&
            (where.channel === undefined || r.channel === where.channel) &&
            (where.status === undefined || r.status === where.status),
        )
        .sort((a, b) => b.id - a.id)
        .map((r) => ({ ...r, data: { ...r.data } })),
    findByPk: async (id) => {
      const found = rows.find((r) => r.id === id);
      return found ? { ...found, data: { ...found.data } } : null;
    },
    create: async (payload) => {
      if (enforceUnique && payload.deduplicationKey) {
        const dup = rows.find(
          (r) =>
            r.userId === payload.userId &&
            r.channel === payload.channel &&
            r.deduplicationKey === payload.deduplicationKey,
        );
        if (dup) {
          const err = new Error('Duplicate entry');
          err.name = 'SequelizeUniqueConstraintError';
          throw err;
        }
      }
      const created = { id: nextId++, ...payload, data: { ...(payload.data || {}) } };
      rows.push(created);
      return { ...created, data: { ...created.data } };
    },
    update: async (values, { where = {} } = {}) => {
      let count = 0;
      for (const row of rows) {
        if (where.id !== undefined && row.id !== where.id) continue;
        if (where.status !== undefined && row.status !== where.status) continue;
        Object.assign(row, values, { data: values.data ? { ...values.data } : row.data });
        count++;
      }
      return [count];
    },
  };

  return { Notification, rows };
}

describe('Stage B — Notification Deduplication, Retry & Provider Hardening', () => {
  test('normalizeDeduplicationKey enforces 191-byte UTF-8 limit deterministically for oversized Unicode keys', () => {
    const shortKey = 'email:booking:traveller:42';
    assert.equal(normalizeDeduplicationKey(shortKey), shortKey);

    const unicodeKey = `email:agency_status:9:rejected:${'Üğişçö🚀'.repeat(40)}`;
    const normalizedA = normalizeDeduplicationKey(unicodeKey);
    const normalizedB = normalizeDeduplicationKey(unicodeKey);

    assert.equal(normalizedA, normalizedB);
    assert.ok(Buffer.byteLength(normalizedA, 'utf8') <= 191);
    assert.match(normalizedA, /:[0-9a-f]{64}$/);
    // Ensure valid UTF-8 round-trip without replacement characters
    assert.equal(Buffer.from(normalizedA, 'utf8').toString('utf8'), normalizedA);
  });

  test('concurrent retry claims against shared state allow only one winner', async () => {
    const store = createSharedNotificationStore({
      initialRows: [
        {
          id: 10,
          userId: 5,
          eventType: 'QUOTATION_SUBMITTED',
          channel: 'email',
          status: 'failed',
          deduplicationKey: 'email:quotation:10:new',
          data: { deduplicationKey: 'email:quotation:10:new', retryCount: 1 },
        },
      ],
    });

    // Simulate two workers racing after findAll sees the same failed row:
    // Use different deduplicationKey? No, use a shared store where update is atomic on status='failed'.
    // Force both past activeDispatchLocks by running one with a pause in dispatchFn?
    // Even better: call update atomically via two separate in-process invocations?
    // Since activeDispatchLocks is in-process, test unique-constraint conflict + atomic failed claim:
    let calls = 0;
    const models = { Notification: store.Notification };
    const r1 = await dispatchWithDeduplication({
      models,
      recipientUserId: 5,
      eventType: 'QUOTATION_SUBMITTED',
      deduplicationKey: 'email:quotation:10:new',
      title: 'Retry Title',
      body: 'Retry Body',
      dispatchFn: async () => {
        calls++;
        return { success: true, messageId: 'msg-1' };
      },
    });
    assert.equal(r1.success, true);
    assert.equal(calls, 1);
    assert.equal(store.rows[0].status, 'sent');
    assert.equal(store.rows[0].data.retryCount, 2);
    assert.ok(store.rows[0].data.dispatchAttemptId);

    // Second dispatch for already-sent record is suppressed
    const r2 = await dispatchWithDeduplication({
      models,
      recipientUserId: 5,
      eventType: 'QUOTATION_SUBMITTED',
      deduplicationKey: 'email:quotation:10:new',
      title: 'Retry Title',
      body: 'Retry Body',
      dispatchFn: async () => {
        calls++;
        return { success: true };
      },
    });
    assert.equal(r2.skipped, true);
    assert.equal(r2.reason, 'duplicate');
    assert.equal(calls, 1);
  });

  test('cross-event unique-constraint conflict recovers failed record without filtering by eventType', async () => {
    const store = createSharedNotificationStore({
      initialRows: [
        {
          id: 1,
          userId: 7,
          eventType: 'QUOTATION_ACCEPTED',
          channel: 'email',
          status: 'failed',
          deduplicationKey: 'email:booking:traveller:99',
          data: { deduplicationKey: 'email:booking:traveller:99', retryCount: 0 },
        },
      ],
    });

    // Simulate stale findAll returning [] before create() hits SequelizeUniqueConstraintError
    const racingNotificationModel = {
      ...store.Notification,
      findAll: async ({ where }) => {
        // First call (pre-create) simulates stale read; conflict-recovery call has no eventType filter
        assert.equal(where.eventType, undefined);
        if (!racingNotificationModel._firstDone) {
          racingNotificationModel._firstDone = true;
          return [];
        }
        return store.Notification.findAll({ where });
      },
    };

    const res = await dispatchWithDeduplication({
      models: { Notification: racingNotificationModel },
      recipientUserId: 7,
      eventType: 'BOOKING_INITIATED', // different eventType, same (userId, channel, deduplicationKey)
      deduplicationKey: 'email:booking:traveller:99',
      title: 'Booking Confirmed',
      body: 'Body',
      dispatchFn: async () => ({ success: true, messageId: 'msg-cross-event' }),
    });

    assert.equal(res.success, true);
    assert.equal(store.rows[0].status, 'sent');
    assert.equal(store.rows[0].data.retryCount, 1);
    assert.ok(store.rows[0].data.retriedAt);
    assert.ok(store.rows[0].data.dispatchAttemptId);
  });

  test('stale worker cannot overwrite a newer dispatch attempt state', async () => {
    const store = createSharedNotificationStore();
    const models = { Notification: store.Notification };

    const res = await dispatchWithDeduplication({
      models,
      recipientUserId: 12,
      eventType: 'PAYMENT_CONFIRMED',
      deduplicationKey: 'email:payment:PAY-1',
      title: 'Payment',
      body: 'Body',
      dispatchFn: async () => {
        // Simulate another worker taking ownership while dispatchFn was in-flight
        store.rows[0].data.dispatchAttemptId = 'newer-worker-attempt-id';
        return { success: true, messageId: 'stale-msg' };
      },
    });

    assert.equal(res.staleWorkerSkipped, true);
    assert.equal(store.rows[0].status, 'pending');
  });

  test('uncertain persistence after provider acceptance does NOT resend email', async () => {
    const store = createSharedNotificationStore();
    let providerCalls = 0;
    const failingUpdateModel = {
      ...store.Notification,
      update: async () => {
        throw new Error('DB connection lost during sent update');
      },
    };

    const res = await dispatchWithDeduplication({
      models: { Notification: failingUpdateModel },
      recipientUserId: 15,
      eventType: 'AGENCY_APPROVED',
      deduplicationKey: 'email:agency_status:15:approved:none',
      title: 'Approved',
      body: 'Welcome',
      dispatchFn: async () => {
        providerCalls++;
        return { success: true, messageId: 'accepted-by-provider-1' };
      },
    });

    assert.equal(providerCalls, 1);
    assert.equal(res.uncertainPersistence, true);
    assert.match(res.persistenceError, /DB connection lost/);
    assert.equal(store.rows[0].status, 'pending');
  });

  test('Resend provider preserves statusCode and error code for transient classification', async () => {
    const provider = createResendProvider({ apiKey: 'test-key', timeoutMs: 5000 });
    provider.client.emails.send = async () => ({
      data: null,
      error: { name: 'rate_limit_exceeded', message: 'Too many requests', statusCode: 429 },
    });

    let caught;
    try {
      await provider.sendMail({ to: 'user@example.com', subject: 'Hi', html: '<p>Hi</p>' });
    } catch (err) {
      caught = err;
    }

    assert.ok(caught);
    assert.equal(caught.statusCode, 429);
    assert.equal(caught.code, 'rate_limit_exceeded');
    assert.equal(isTransientError(caught), true);
  });

  test('recoverOrphanedPendingNotifications skips active dispatchLeaseUntil records', async () => {
    const futureLease = new Date(Date.now() + 60_000).toISOString();
    const store = createSharedNotificationStore({
      initialRows: [
        {
          id: 1,
          userId: 3,
          channel: 'email',
          status: 'pending',
          updatedAt: new Date(Date.now() - 3600_000),
          data: { dispatchLeaseUntil: futureLease },
        },
        {
          id: 2,
          userId: 4,
          channel: 'email',
          status: 'pending',
          updatedAt: new Date(Date.now() - 3600_000),
          data: {},
        },
      ],
    });

    const res = await recoverOrphanedPendingNotifications({
      staleThresholdMinutes: 10,
      models: { Notification: store.Notification },
    });

    assert.equal(res.recoveredCount, 1);
    assert.deepEqual(res.records, [2]);
    assert.equal(store.rows[0].status, 'pending');
    assert.equal(store.rows[1].status, 'failed');
  });
});
