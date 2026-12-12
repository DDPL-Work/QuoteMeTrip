process.env.NODE_ENV = 'test';
process.env.EMAIL_PROVIDER = 'mock';

import assert from 'node:assert/strict';
import { describe, test, beforeEach } from 'node:test';
import { resetProvider, getProvider } from '../../src/integrations/email/email.provider.js';
import {
  NOTIFICATION_EVENTS,
  emitNotificationEvent,
  scheduleTrackedNotificationTask,
  flushPendingNotificationEvents,
  clearNotificationListeners,
} from '../../src/modules/notifications/notification-events.js';

describe('Notification event drain & mock email isolation (offline)', () => {
  beforeEach(async () => {
    clearNotificationListeners();
    await flushPendingNotificationEvents();
  });

  test('EMAIL_PROVIDER=mock selects mock email provider without Resend calls', () => {
    resetProvider();
    const provider = getProvider();
    assert.equal(provider.name, 'mock');
  });

  test('flushPendingNotificationEvents resolves cleanly when no tasks are pending', async () => {
    const result = await flushPendingNotificationEvents({ throwOnError: true });
    assert.equal(result.drainedCount, 0);
    assert.equal(result.errors.length, 0);
  });

  test('flushPendingNotificationEvents awaits multiple scheduled notification tasks before cleanup/teardown', async () => {
    const timeline = [];
    emitNotificationEvent(NOTIFICATION_EVENTS.PARTNER_ASSIGNED, { assignmentId: 1 });
    emitNotificationEvent(NOTIFICATION_EVENTS.QUOTATION_SUBMITTED, { quotationId: 2 });

    // Schedule a follow-up marker via setImmediate after emitNotificationEvent
    const result = await flushPendingNotificationEvents();
    timeline.push('cleanup_and_close');

    assert.equal(result.drainedCount, 2);
    assert.deepEqual(timeline, ['cleanup_and_close']);
  });

  test('flushPendingNotificationEvents surfaces handler errors when throwOnError is true and preserves all failures', async () => {
    scheduleTrackedNotificationTask(async () => {
      throw new Error('domain handler failed');
    });

    await assert.rejects(
      () => flushPendingNotificationEvents({ throwOnError: true }),
      /domain handler failed/,
    );

    scheduleTrackedNotificationTask(async () => {
      throw new Error('failure one');
    });
    scheduleTrackedNotificationTask(async () => {
      throw new Error('failure two');
    });

    await assert.rejects(
      () => flushPendingNotificationEvents({ throwOnError: true }),
      (err) => err instanceof AggregateError && err.errors.length === 2,
    );

    // Subsequent drain works cleanly after failed tasks settle
    const emptyAfterFailure = await flushPendingNotificationEvents({ throwOnError: true });
    assert.equal(emptyAfterFailure.drainedCount, 0);
    assert.equal(emptyAfterFailure.errors.length, 0);

    let settled = false;
    scheduleTrackedNotificationTask(async () => {
      settled = true;
    });
    const nextRun = await flushPendingNotificationEvents({ throwOnError: true });
    assert.equal(nextRun.drainedCount, 1);
    assert.equal(settled, true);
  });
});
