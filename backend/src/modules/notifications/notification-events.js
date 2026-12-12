/**
 * Notification event hooks (Phase 5).
 *
 * Minimal in-process event bus for domain events. Full delivery
 * infrastructure (SMS/email/Firebase) belongs to a later phase: this
 * module only records a structured log line and notifies registered
 * in-process listeners. Listener failures are swallowed — a
 * notification must NEVER corrupt the primary transaction.
 */

export const NOTIFICATION_EVENTS = {
  REQUEST_MATCHED: 'REQUEST_MATCHED',
  PARTNER_ASSIGNED: 'PARTNER_ASSIGNED',
  PARTNER_ACCEPTED: 'PARTNER_ACCEPTED',
  PARTNER_DECLINED: 'PARTNER_DECLINED',
  QUOTATION_SUBMITTED: 'QUOTATION_SUBMITTED',
  QUOTATION_REVISED: 'QUOTATION_REVISED',
  QUOTATION_EXPIRED: 'QUOTATION_EXPIRED',
  QUOTATION_SELECTED: 'QUOTATION_SELECTED',
  MESSAGE_RECEIVED: 'MESSAGE_RECEIVED',
  QUOTATION_ACCEPTED: 'QUOTATION_ACCEPTED',
  JOB_CREATED: 'JOB_CREATED',
  CONTACT_REVEALED: 'CONTACT_REVEALED',
  AGENCY_APPROVED: 'AGENCY_APPROVED',
  AGENCY_REJECTED: 'AGENCY_REJECTED',
  AGENCY_SUSPENDED: 'AGENCY_SUSPENDED',
  AGENCY_REACTIVATED: 'AGENCY_REACTIVATED',
  DOCUMENT_VERIFIED: 'DOCUMENT_VERIFIED',
  DOCUMENT_REJECTED: 'DOCUMENT_REJECTED',
  MEMBERSHIP_ACTIVATED: 'MEMBERSHIP_ACTIVATED',
  MEMBERSHIP_EXPIRING: 'MEMBERSHIP_EXPIRING',
  MEMBERSHIP_SUSPENDED: 'MEMBERSHIP_SUSPENDED',
  PAYMENT_CONFIRMED: 'PAYMENT_CONFIRMED',
  BOOKING_INITIATED: 'BOOKING_INITIATED',
  BOOKING_PARTIALLY_CONFIRMED: 'BOOKING_PARTIALLY_CONFIRMED',
  BOOKING_CONFIRMED: 'BOOKING_CONFIRMED',
  BOOKING_REJECTED: 'BOOKING_REJECTED',
  BOOKING_STATUS_CHANGED: 'BOOKING_STATUS_CHANGED',
  BOOKING_SERVICE_ITEM_CONFIRMED: 'BOOKING_SERVICE_ITEM_CONFIRMED',
  BOOKING_SERVICE_ITEM_REJECTED: 'BOOKING_SERVICE_ITEM_REJECTED',
  BOOKING_SERVICE_ITEM_COMPLETED: 'BOOKING_SERVICE_ITEM_COMPLETED',
  BOOKING_COMPLETED: 'BOOKING_COMPLETED',
  BOOKING_PAYMENT_RECONCILED: 'BOOKING_PAYMENT_RECONCILED',
  BOOKING_MODIFICATION_REQUESTED: 'BOOKING_MODIFICATION_REQUESTED',
  BOOKING_CANCELLATION_REQUESTED: 'BOOKING_CANCELLATION_REQUESTED',
  BOOKING_CHANGE_REQUEST_APPROVED: 'BOOKING_CHANGE_REQUEST_APPROVED',
  BOOKING_CHANGE_REQUEST_DECLINED: 'BOOKING_CHANGE_REQUEST_DECLINED',
  BOOKING_CHANGE_REQUEST_WITHDRAWN: 'BOOKING_CHANGE_REQUEST_WITHDRAWN',
  COMMISSION_RECORDED: 'COMMISSION_RECORDED',
  PAYMENT_RECORDED: 'PAYMENT_RECORDED',
};

const listeners = new Map();

/** Register an in-process listener (used by tests/future delivery). */
export function onNotificationEvent(event, listener) {
  if (!listeners.has(event)) {
    listeners.set(event, new Set());
  }
  listeners.get(event).add(listener);
  return () => listeners.get(event)?.delete(listener);
}

/** Test hook: drop all listeners. */
export function clearNotificationListeners() {
  listeners.clear();
}

import { handleDomainNotificationEvent } from './domain-notification-handler.js';
import { handleEmailNotificationEvent } from './email-notification-handler.js';

const pendingNotificationTasks = new Set();

/** Internal/test helper: schedule an async notification task and track it for draining. */
export function scheduleTrackedNotificationTask(runFn) {
  let taskPromise;
  taskPromise = new Promise((resolve) => {
    setImmediate(async () => {
      const errors = [];
      try {
        await runFn(errors);
      } catch (err) {
        errors.push(err);
      } finally {
        pendingNotificationTasks.delete(taskPromise);
        resolve(errors);
      }
    });
  });
  pendingNotificationTasks.add(taskPromise);
  return taskPromise;
}

export function emitNotificationEvent(event, payload = {}) {
  console.log(
    JSON.stringify({
      type: 'notification',
      event,
      at: new Date().toISOString(),
      ...payload,
    }),
  );

  // Invoke domain in-app/push notification handler asynchronously (failsafe)
  scheduleTrackedNotificationTask(async (errors) => {
    try {
      await handleDomainNotificationEvent(event, payload);
    } catch (err) {
      console.error('[NotificationEventBus] Failed to process domain notification:', err.message);
      errors.push(err);
    }
    try {
      await handleEmailNotificationEvent(event, payload);
    } catch (err) {
      console.error('[NotificationEventBus] Failed to process email notification:', err.message);
      errors.push(err);
    }
  });

  const targets = listeners.get(event);
  if (!targets) {
    return;
  }
  for (const listener of targets) {
    try {
      listener(payload);
    } catch {
      // Notification failures must never break business flows.
    }
  }
}

/** Test helper: wait for all scheduled notification event tasks to settle. */
export async function flushPendingNotificationEvents({ throwOnError = false } = {}) {
  let drainedCount = 0;
  const allErrors = [];

  while (pendingNotificationTasks.size > 0) {
    const batch = [...pendingNotificationTasks];
    const results = await Promise.all(batch);
    drainedCount += batch.length;
    for (const errs of results) {
      if (Array.isArray(errs) && errs.length > 0) {
        allErrors.push(...errs);
      }
    }
  }

  if (throwOnError && allErrors.length > 0) {
    if (allErrors.length === 1) {
      throw allErrors[0];
    }
    throw new AggregateError(allErrors, `${allErrors.length} notification handler(s) failed`);
  }

  return { drainedCount, errors: allErrors };
}
