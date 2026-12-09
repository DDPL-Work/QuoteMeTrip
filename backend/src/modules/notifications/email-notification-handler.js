/**
 * Email Notification Handler (Phase 2 Transactional Emails).
 *
 * Listens to domain events on the in-process event bus and dispatches
 * corresponding high-priority transactional emails.
 *
 * Features:
 * - 5 Event categories:
 *   1. Travel request notifications (Agency lead + Traveller submission confirmation)
 *   2. Quotation notifications (New quotation + Revised quotation)
 *   3. Booking confirmations (Canonical trigger: QUOTATION_ACCEPTED only; JOB_CREATED does not send duplicates)
 *   4. Payment and membership notifications (Genuine PAYMENT_CONFIRMED receipt vs MEMBERSHIP_ACTIVATED)
 *   5. Agency lifecycle notices (Approved, Rejected with reason, Suspended with reason)
 * - Authoritative model lookups (User, AgencyProfile, TravelRequest, Quotation, Job, Membership)
 * - Concurrency protection: In-process mutex locks + DB deduplication
 * - Failed notification record reuse: Failed records are safely claimed and reused rather than creating duplicates
 * - Controlled retry loop with exponential backoff for transient provider failures (429, 5xx, timeouts)
 * - Fail-safe execution: errors are logged and tracked without bubbling or corrupting caller transactions
 */

import crypto from 'node:crypto';
import { initModels } from '../../db/models/index.js';
import { NOTIFICATION_EVENTS } from './notification-events.js';
import {
  sendTravelRequestLeadEmail,
  sendTravelRequestConfirmationEmail,
  sendQuotationNotificationEmail,
  sendBookingConfirmationTravellerEmail,
  sendBookingNotificationAgencyEmail,
  sendPaymentConfirmationEmail,
  sendMembershipActivatedEmail,
  sendAgencyStatusEmail,
} from '../../integrations/email/email.service.js';

// In-process lock to serialize concurrent async events within the same process
const activeDispatchLocks = new Set();
const dedupColumnSupportCache = new WeakMap();

/**
 * Enforce the 191-byte UTF-8 column limit deterministically without silent truncation.
 */
export function normalizeDeduplicationKey(rawKey) {
  if (rawKey === null || rawKey === undefined) return rawKey;
  const str = String(rawKey);
  if (Buffer.byteLength(str, 'utf8') <= 191) {
    return str;
  }
  const hash = crypto.createHash('sha256').update(str, 'utf8').digest('hex');
  const maxPrefixBytes = 191 - 1 - hash.length; // 126 bytes
  let prefix = '';
  for (const ch of str) {
    if (Buffer.byteLength(prefix + ch, 'utf8') > maxPrefixBytes) {
      break;
    }
    prefix += ch;
  }
  return `${prefix}:${hash}`;
}

async function hasDeduplicationKeyColumn(models) {
  if (models?.Notification?.rawAttributes?.deduplicationKey) {
    return true;
  }
  const sequelize = models?.Notification?.sequelize;
  if (!sequelize || typeof sequelize.getQueryInterface !== 'function') {
    return false;
  }
  if (dedupColumnSupportCache.has(sequelize)) {
    return dedupColumnSupportCache.get(sequelize);
  }
  let supported = false;
  try {
    const cols = await sequelize.getQueryInterface().describeTable('notifications');
    supported = Boolean(cols && Object.prototype.hasOwnProperty.call(cols, 'deduplication_key'));
  } catch {
    supported = false;
  }
  dedupColumnSupportCache.set(sequelize, supported);
  return supported;
}

function extractStoredDedupKey(row) {
  if (!row) return undefined;
  if (row.deduplicationKey) {
    return row.deduplicationKey;
  }
  if (typeof row.get === 'function' && row.get('deduplicationKey')) {
    return row.get('deduplicationKey');
  }
  return row.deduplication_key || row.data?.deduplicationKey;
}

async function claimFailedNotification(
  models,
  existingRecord,
  { deduplicationKey, title, body, metadata, dispatchAttemptId },
) {
  const nextRetryCount = Number(existingRecord.data?.retryCount || 0) + 1;
  const updatePayload = {
    status: 'pending',
    failureReason: null,
    failedAt: null,
    title,
    body,
    data: {
      ...(existingRecord.data || {}),
      deduplicationKey,
      ...metadata,
      dispatchAttemptId,
      retriedAt: new Date().toISOString(),
      retryCount: nextRetryCount,
    },
  };

  const [rowsClaimed] = await models.Notification.update(updatePayload, {
    where: {
      id: existingRecord.id,
      status: 'failed',
    },
  });

  if (rowsClaimed === 0) {
    return { claimed: false, record: null };
  }

  existingRecord.status = 'pending';
  existingRecord.failureReason = null;
  existingRecord.failedAt = null;
  existingRecord.data = updatePayload.data;
  return { claimed: true, record: existingRecord };
}

/**
 * Determines if an error is transient (network timeout, rate limit, server 5xx)
 * and eligible for retry. Permanent errors (e.g. 400 Bad Request, invalid email) are not retried.
 */
export function isTransientError(err) {
  if (!err) return false;
  const msg = (err.message || String(err)).toLowerCase();
  const statusCode = Number(err.statusCode ?? err.status);
  const code = err.code;

  if ([429, 500, 502, 503, 504].includes(statusCode) || [429, 500, 502, 503, 504].includes(code)) {
    return true;
  }
  if (['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(code)) return true;
  if (
    msg.includes('rate limit') ||
    msg.includes('timeout') ||
    msg.includes('network') ||
    msg.includes('temporar') ||
    msg.includes('socket hang up') ||
    msg.includes('econnreset')
  ) {
    return true;
  }

  return false;
}

/**
 * Idempotent dispatch helper with in-process locking, DB deduplication, failed record reuse, and controlled retry:
 * 1. Acquires in-process lock to serialize concurrent calls within the same process
 * 2. Checks for existing notification record with matching deduplicationKey across all statuses
 *    - If 'sent': cleanly suppresses duplicate
 *    - If 'pending': suppresses concurrent dispatch
 *    - If 'failed': claims and reuses the existing record (atomic update failed -> pending)
 * 3. If no record exists, creates a new 'pending' notification row
 * 4. Executes dispatch with exponential backoff on transient errors (max 3 attempts)
 * 5. Updates notification row to 'sent' (with sentAt) or 'failed' (with failedAt and failureReason)
 */
export async function dispatchWithDeduplication({
  models,
  recipientUserId,
  eventType,
  deduplicationKey,
  title,
  body,
  metadata = {},
  dispatchFn,
  options = {},
}) {
  if (!recipientUserId) {
    return { skipped: true, reason: 'missing_recipient_user_id' };
  }

  const normalizedKey = normalizeDeduplicationKey(deduplicationKey);
  const dispatchAttemptId = crypto.randomUUID();
  const lockKey = `${recipientUserId}:email:${normalizedKey}`;

  // In-process concurrency gate: immediately suppress identical in-flight dispatch
  if (activeDispatchLocks.has(lockKey)) {
    console.log(`[EmailNotificationHandler] Concurrent dispatch lock active for: ${normalizedKey}`);
    return { skipped: true, reason: 'concurrent_lock_active', deduplicationKey: normalizedKey };
  }

  activeDispatchLocks.add(lockKey);

  try {
    let record = null;
    const hasRawAttr = Boolean(models.Notification?.rawAttributes?.deduplicationKey);
    const hasDedupCol = models.Notification ? await hasDeduplicationKeyColumn(models) : false;

    if (models.Notification) {
      // Align lookup with the actual unique index identity: (user_id, channel, deduplication_key)
      const existingRows = await models.Notification.findAll({
        where: {
          userId: recipientUserId,
          channel: 'email',
        },
        attributes: [
          'id',
          'status',
          'data',
          ...(hasRawAttr ? ['deduplicationKey'] : []),
        ],
        order: [['id', 'DESC']],
      });

      const matched = existingRows.find((row) => extractStoredDedupKey(row, hasRawAttr) === normalizedKey);

      if (matched) {
        if (matched.status === 'sent') {
          console.log(`[EmailNotificationHandler] Duplicate email suppressed (already sent) for key: ${normalizedKey}`);
          return { skipped: true, reason: 'duplicate', deduplicationKey: normalizedKey };
        }

        if (matched.status === 'pending') {
          console.log(`[EmailNotificationHandler] Duplicate email suppressed (already pending) for key: ${normalizedKey}`);
          return { skipped: true, reason: 'already_pending', deduplicationKey: normalizedKey };
        }

        if (matched.status === 'failed') {
          console.log(`[EmailNotificationHandler] Reusing failed notification #${matched.id} for retry of key: ${normalizedKey}`);
          const claimResult = await claimFailedNotification(models, matched, {
            deduplicationKey: normalizedKey,
            title,
            body,
            metadata,
            dispatchAttemptId,
          });

          if (!claimResult.claimed) {
            console.log(`[EmailNotificationHandler] Concurrent retry already claimed for key: ${normalizedKey}`);
            return { skipped: true, reason: 'concurrent_retry_claimed', deduplicationKey: normalizedKey };
          }
          record = claimResult.record;
        }
      }
    }

    // If no existing record was found or reused, create a new record
    if (!record && models.Notification) {
      const initialData = { deduplicationKey: normalizedKey, ...metadata, dispatchAttemptId };
      try {
        record = await models.Notification.create({
          userId: recipientUserId,
          eventType,
          channel: 'email',
          title,
          body,
          data: initialData,
          status: 'pending',
          ...(hasRawAttr ? { deduplicationKey: normalizedKey } : {}),
        });

        if (hasDedupCol && !hasRawAttr && record?.id && models.Notification.sequelize) {
          try {
            await models.Notification.sequelize.query(
              'UPDATE `notifications` SET `deduplication_key` = ? WHERE `id` = ?',
              { replacements: [normalizedKey, record.id] },
            );
          } catch (colErr) {
            if (colErr.name === 'SequelizeUniqueConstraintError' || colErr?.original?.code === 'ER_DUP_ENTRY') {
              await models.Notification.destroy({ where: { id: record.id } }).catch(() => {});
              record = null;
              throw Object.assign(new Error(colErr.message), { name: 'SequelizeUniqueConstraintError' });
            }
            throw colErr;
          }
        }
      } catch (createErr) {
        if (createErr.name === 'SequelizeUniqueConstraintError' || createErr?.original?.code === 'ER_DUP_ENTRY') {
          console.log(`[EmailNotificationHandler] Database unique constraint caught duplicate for key: ${normalizedKey}`);

          // Re-fetch conflicting record by actual unique index identity: (user_id, channel, deduplication_key)
          const conflictCandidates = await models.Notification.findAll({
            where: {
              userId: recipientUserId,
              channel: 'email',
            },
            attributes: [
              'id',
              'status',
              'data',
              ...(hasRawAttr ? ['deduplicationKey'] : []),
            ],
            order: [['id', 'DESC']],
          });
          let conflicting = conflictCandidates.find(
            (row) => extractStoredDedupKey(row, hasRawAttr) === normalizedKey,
          );
          if (!conflicting && typeof models.Notification.findOne === 'function') {
            const fallbackRow = await models.Notification.findOne({
              where: {
                userId: recipientUserId,
                channel: 'email',
              },
              order: [['id', 'DESC']],
            });
            if (fallbackRow && extractStoredDedupKey(fallbackRow, hasRawAttr) === normalizedKey) {
              conflicting = fallbackRow;
            }
          }

          if (conflicting && conflicting.status === 'failed') {
            const claimResult = await claimFailedNotification(models, conflicting, {
              deduplicationKey: normalizedKey,
              title,
              body,
              metadata,
              dispatchAttemptId,
            });
            if (claimResult.claimed) {
              record = claimResult.record;
            } else {
              return { skipped: true, reason: 'concurrent_retry_claimed', deduplicationKey: normalizedKey };
            }
          } else {
            return { skipped: true, reason: 'duplicate_constraint', deduplicationKey: normalizedKey };
          }
        } else {
          throw createErr;
        }
      }
    }

    // Controlled retry loop with exponential backoff for transient provider failures
    const maxAttempts = options.maxAttempts || 3;
    const baseDelayMs = options.baseDelayMs || (process.env.NODE_ENV === 'test' ? 10 : 1000);

    let dispatchResult = null;
    let lastError = null;
    let attemptsUsed = 0;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      attemptsUsed = attempt;
      try {
        dispatchResult = await dispatchFn();
        if (dispatchResult && dispatchResult.success) {
          lastError = null;
          break;
        }
        lastError = new Error(dispatchResult?.error || 'Dispatch returned failure');
      } catch (sendErr) {
        lastError = sendErr;
        dispatchResult = { success: false, error: sendErr.message };
      }

      if (attempt < maxAttempts && isTransientError(lastError)) {
        const delay = baseDelayMs * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
        continue;
      }
      break;
    }

    if (record) {
      const currentRow =
        typeof models.Notification.findByPk === 'function'
          ? await models.Notification.findByPk(record.id).catch(() => null)
          : null;
      const currentAttemptId = currentRow?.data?.dispatchAttemptId;
      if (currentAttemptId && currentAttemptId !== dispatchAttemptId) {
        console.warn(
          `[EmailNotificationHandler] Stale dispatch attempt ${dispatchAttemptId} skipped completion for notification #${record.id} (owned by ${currentAttemptId})`,
        );
        return {
          ...(dispatchResult || {}),
          attempts: attemptsUsed,
          recordId: record.id,
          staleWorkerSkipped: true,
        };
      }

      const useRecordInstanceUpdate =
        typeof record.update === 'function' && !models.Notification.sequelize;

      if (dispatchResult && dispatchResult.success) {
        const sentPayload = {
          status: 'sent',
          sentAt: new Date(),
          failureReason: null,
          failedAt: null,
          data: { ...(record.data || {}), dispatchAttemptId, attempts: attemptsUsed },
        };
        try {
          if (useRecordInstanceUpdate) {
            await record.update(sentPayload);
          } else {
            const [updated] = await models.Notification.update(sentPayload, {
              where: {
                id: record.id,
                status: 'pending',
              },
            });
            if (updated === 0) {
              return {
                ...dispatchResult,
                attempts: attemptsUsed,
                recordId: record.id,
                staleWorkerSkipped: true,
              };
            }
          }
        } catch (persistErr) {
          console.error(
            `[EmailNotificationHandler] CRITICAL: Provider accepted email (messageId=${dispatchResult.messageId || 'unknown'}) for notification #${record.id} but DB sent-state persistence failed (uncertain delivery; will NOT resend): ${persistErr.message}`,
          );
          return {
            ...dispatchResult,
            attempts: attemptsUsed,
            recordId: record.id,
            uncertainPersistence: true,
            persistenceError: persistErr.message,
          };
        }
      } else {
        const failedPayload = {
          status: 'failed',
          failedAt: new Date(),
          failureReason: lastError?.message || dispatchResult?.error || 'Dispatch failed after retries',
          data: { ...(record.data || {}), dispatchAttemptId, attempts: attemptsUsed },
        };
        if (useRecordInstanceUpdate) {
          await record.update(failedPayload);
        } else {
          await models.Notification.update(failedPayload, {
            where: {
              id: record.id,
              status: 'pending',
            },
          });
        }
      }
    }

    return {
      ...(dispatchResult || {}),
      attempts: attemptsUsed,
      recordId: record?.id,
      ...(lastError ? { error: lastError.message } : {}),
    };
  } catch (err) {
    console.error(`[EmailNotificationHandler] Error in dispatchWithDeduplication:`, err.message);
    return { success: false, error: err.message };
  } finally {
    activeDispatchLocks.delete(lockKey);
  }
}

/**
 * Main email notification event router.
 */
export async function handleEmailNotificationEvent(event, payload = {}) {
  try {
    const models = initModels();
    if (!models) return;

    switch (event) {
      /* ============================================================ */
      /* Category 1: Travel Request Notifications                      */
      /* ============================================================ */
      case NOTIFICATION_EVENTS.REQUEST_MATCHED: {
        const { travelRequestId, agencyId } = payload;
        if (!travelRequestId) return;

        const request = await models.TravelRequest.findByPk(travelRequestId, {
          include: models.Route ? [{ model: models.Route, as: 'route' }] : [],
        });
        if (!request) return;

        // 1A. Agency Lead Notification
        if (agencyId) {
          const agencyProfile = await models.AgencyProfile.findByPk(agencyId, {
            include: [{ model: models.User, as: 'user' }],
          });

          if (agencyProfile) {
            const agencyUser = agencyProfile.user || (await models.User.findByPk(agencyProfile.userId));
            const agencyEmail = agencyUser?.email || agencyProfile.businessEmail;

            // Only notify active users with valid email
            if (agencyUser && agencyEmail && agencyUser.status !== 'suspended') {
              const destination = request.route?.finalDestination || request.title || 'Turkey Tour';
              const deduplicationKey = `email:lead:${travelRequestId}:${agencyProfile.id}`;

              await dispatchWithDeduplication({
                models,
                recipientUserId: agencyUser.id,
                eventType: NOTIFICATION_EVENTS.REQUEST_MATCHED,
                deduplicationKey,
                title: `New Travel Lead #${request.id}`,
                body: `New travel lead #${request.id} matching your agency service area.`,
                metadata: { travelRequestId: request.id, agencyId: agencyProfile.id },
                dispatchFn: () =>
                  sendTravelRequestLeadEmail({
                    to: agencyEmail,
                    agencyName: agencyProfile.agencyName,
                    contactPerson: agencyProfile.contactPerson,
                    requestId: request.id,
                    destination,
                    travelStartDate: request.travelStartDate,
                    travelEndDate: request.travelEndDate,
                    numberOfTravellers: request.numberOfTravellers,
                    budgetEstimate: request.budgetEstimate || null,
                    tripType: request.tripType || 'Custom Tour',
                  }),
              });
            }
          }
        }

        // 1B. Traveller Request Submission Confirmation (Once per request)
        if (request.travellerId) {
          const traveller = await models.User.findByPk(request.travellerId);
          if (traveller && traveller.email) {
            const destination = request.route?.finalDestination || request.title || 'Custom Tour';
            const deduplicationKey = `email:request_submitted:${request.id}`;

            await dispatchWithDeduplication({
              models,
              recipientUserId: traveller.id,
              eventType: NOTIFICATION_EVENTS.REQUEST_MATCHED,
              deduplicationKey,
              title: `Travel Request Received #${request.id}`,
              body: `Your request #${request.id} has been submitted and shared with verified agencies.`,
              metadata: { travelRequestId: request.id },
              dispatchFn: () =>
                sendTravelRequestConfirmationEmail({
                  to: traveller.email,
                  travellerName: traveller.name || 'Traveller',
                  requestId: request.id,
                  destination,
                  tripType: request.tripType || 'Custom Tour',
                  travelStartDate: request.travelStartDate,
                  travelEndDate: request.travelEndDate,
                  numberOfTravellers: request.numberOfTravellers,
                }),
            });
          }
        }
        break;
      }

      /* ============================================================ */
      /* Category 2: Quotation Notifications (New & Revised)           */
      /* ============================================================ */
      case NOTIFICATION_EVENTS.QUOTATION_SUBMITTED: {
        const { quotationId } = payload;
        if (!quotationId) return;

        const quotation = await models.Quotation.findByPk(quotationId, {
          include: [
            { model: models.AgencyProfile, as: 'agency' },
            {
              model: models.TravelRequest,
              as: 'travelRequest',
              include: models.Route ? [{ model: models.Route, as: 'route' }] : [],
            },
            ...(models.QuoteRequest ? [{ model: models.QuoteRequest, as: 'quoteRequest' }] : []),
          ],
        });
        const requestObj = quotation?.travelRequest || quotation?.quoteRequest;
        if (!quotation || !requestObj || !requestObj.travellerId) return;

        const traveller = await models.User.findByPk(requestObj.travellerId);
        if (!traveller || !traveller.email) return;

        const agencyProfile = quotation.agency || (await models.AgencyProfile.findByPk(quotation.agencyId));
        const agencyName = agencyProfile?.agencyName || 'Partner Agency';
        const destination =
          quotation.travelRequest?.route?.finalDestination ||
          requestObj.title ||
          'Your Trip';
        const requestId = quotation.travelRequestId || quotation.quoteRequestId;
        const countWhere = quotation.travelRequestId
          ? { travelRequestId: quotation.travelRequestId, agencyId: quotation.agencyId }
          : { quoteRequestId: quotation.quoteRequestId, agencyId: quotation.agencyId };

        // Check if revision (version > 1 or previous quotes exist for request + agency)
        const isRevision = Boolean(
          (quotation.version && quotation.version > 1) ||
            quotation.isRevision ||
            (await models.Quotation.count({ where: countWhere })) > 1,
        );

        const deduplicationKey = `email:quotation:${quotation.id}:${isRevision ? 'revised' : 'new'}`;

        await dispatchWithDeduplication({
          models,
          recipientUserId: traveller.id,
          eventType: NOTIFICATION_EVENTS.QUOTATION_SUBMITTED,
          deduplicationKey,
          title: isRevision
            ? `Revised Quotation #${quotation.id} from ${agencyName}`
            : `New Quotation #${quotation.id} from ${agencyName}`,
          body: `${agencyName} has submitted a ${isRevision ? 'revised ' : ''}quotation for ${destination}.`,
          metadata: { quotationId: quotation.id, travelRequestId: quotation.travelRequestId, quoteRequestId: quotation.quoteRequestId, isRevision },
          dispatchFn: () =>
            sendQuotationNotificationEmail({
              to: traveller.email,
              travellerName: traveller.name || 'Traveller',
              agencyName,
              quotationId: quotation.id,
              requestId,
              destination,
              price: quotation.totalAmount,
              currency: quotation.currency || 'USD',
              isRevision,
            }),
        });
        break;
      }

      /* ============================================================ */
      /* Category 3: Booking Confirmations (Canonical: QUOTATION_ACCEPTED) */
      /* ============================================================ */
      case NOTIFICATION_EVENTS.QUOTATION_ACCEPTED: {
        const { quotationId, jobId } = payload;
        if (!quotationId) return;

        const quotation = await models.Quotation.findByPk(quotationId, {
          include: [
            {
              model: models.AgencyProfile,
              as: 'agency',
              include: [{ model: models.User, as: 'user' }],
            },
            {
              model: models.TravelRequest,
              as: 'travelRequest',
              include: models.Route ? [{ model: models.Route, as: 'route' }] : [],
            },
            ...(models.QuoteRequest ? [{ model: models.QuoteRequest, as: 'quoteRequest' }] : []),
          ],
        });
        const requestObj = quotation?.travelRequest || quotation?.quoteRequest;
        if (!quotation || !requestObj || !requestObj.travellerId) return;

        // Resolve Job ID canonically
        let resolvedJobId = jobId;
        if (!resolvedJobId && models.Job) {
          const job = await models.Job.findOne({ where: { quotationId: quotation.id } });
          if (job) resolvedJobId = job.id;
        }

        const traveller = await models.User.findByPk(requestObj.travellerId);
        const agencyProfile = quotation.agency || (await models.AgencyProfile.findByPk(quotation.agencyId));
        const agencyUser = agencyProfile?.user || (agencyProfile ? await models.User.findByPk(agencyProfile.userId) : null);
        const destination =
          quotation.travelRequest?.route?.finalDestination ||
          requestObj.title ||
          'Custom Tour';

        // 3A. Traveller Booking Confirmation
        if (traveller && traveller.email) {
          const deduplicationKey = `email:booking:traveller:${quotation.id}`;

          // Authorized revealed contact post-acceptance
          const agencyContact = {
            phone: agencyProfile?.contactPhone || null,
            email: agencyProfile?.businessEmail || agencyUser?.email || null,
          };

          await dispatchWithDeduplication({
            models,
            recipientUserId: traveller.id,
            eventType: NOTIFICATION_EVENTS.QUOTATION_ACCEPTED,
            deduplicationKey,
            title: `Booking Confirmed #${resolvedJobId || quotation.id}`,
            body: `Your booking with ${agencyProfile?.agencyName || 'Agency'} has been confirmed.`,
            metadata: { quotationId: quotation.id, jobId: resolvedJobId },
            dispatchFn: () =>
              sendBookingConfirmationTravellerEmail({
                to: traveller.email,
                travellerName: traveller.name || 'Traveller',
                agencyName: agencyProfile?.agencyName || 'Partner Agency',
                jobId: resolvedJobId || quotation.id,
                quotationId: quotation.id,
                destination,
                travelStartDate: quotation.travelRequest.travelStartDate,
                travelEndDate: quotation.travelRequest.travelEndDate,
                totalAmount: quotation.totalAmount,
                currency: quotation.currency || 'USD',
                agencyContact,
              }),
          });
        }

        // 3B. Agency Booking Notification with Authorized Revealed Traveller Contact
        if (agencyUser && (agencyUser.email || agencyProfile?.businessEmail)) {
          const agencyEmail = agencyUser.email || agencyProfile.businessEmail;
          const deduplicationKey = `email:booking:agency:${quotation.id}`;

          // Authorized revealed traveller contact post-acceptance
          const travellerContact = {
            name: traveller?.name || 'Traveller',
            email: traveller?.email || null,
            phone: traveller?.phone || quotation.travelRequest?.contactPhone || null,
          };

          await dispatchWithDeduplication({
            models,
            recipientUserId: agencyUser.id,
            eventType: NOTIFICATION_EVENTS.QUOTATION_ACCEPTED,
            deduplicationKey,
            title: `Quotation Accepted! Booking #${resolvedJobId || quotation.id}`,
            body: `Your quotation #${quotation.id} was accepted by the traveller.`,
            metadata: { quotationId: quotation.id, jobId: resolvedJobId },
            dispatchFn: () =>
              sendBookingNotificationAgencyEmail({
                to: agencyEmail,
                agencyName: agencyProfile.agencyName,
                contactPerson: agencyProfile.contactPerson,
                jobId: resolvedJobId || quotation.id,
                quotationId: quotation.id,
                destination,
                totalAmount: quotation.totalAmount,
                currency: quotation.currency || 'USD',
                travellerContact,
              }),
          });
        }
        break;
      }

      /* Note: JOB_CREATED is handled by domain in-app notifications only.
       * Booking confirmation emails are canonically triggered by QUOTATION_ACCEPTED to prevent duplicate dispatch. */
      case NOTIFICATION_EVENTS.JOB_CREATED:
        break;

      /* ============================================================ */
      /* Category 4: Payment & Membership Notifications               */
      /* ============================================================ */
      case NOTIFICATION_EVENTS.PAYMENT_CONFIRMED: {
        const { membershipId } = payload;
        if (!membershipId) return;

        const membership = await models.AgencyMembership.findByPk(membershipId, {
          include: [
            { model: models.MembershipPlan, as: 'plan' },
            {
              model: models.AgencyProfile,
              as: 'agency',
              include: [{ model: models.User, as: 'user' }],
            },
          ],
        });
        if (!membership || !membership.agency) return;

        const agencyUser = membership.agency.user || (await models.User.findByPk(membership.agency.userId));
        const agencyEmail = agencyUser?.email || membership.agency.businessEmail;
        if (!agencyUser || !agencyEmail) return;

        const paymentRef = membership.paymentReference || `PMT-${membership.id}`;
        const deduplicationKey = `email:payment:${paymentRef}`;

        await dispatchWithDeduplication({
          models,
          recipientUserId: agencyUser.id,
          eventType: NOTIFICATION_EVENTS.PAYMENT_CONFIRMED,
          deduplicationKey,
          title: `Payment Receipt: ${paymentRef}`,
          body: `Payment for plan ${membership.plan?.name || 'Membership'} confirmed.`,
          metadata: { membershipId: membership.id, paymentReference: paymentRef },
          dispatchFn: () =>
            sendPaymentConfirmationEmail({
              to: agencyEmail,
              agencyName: membership.agency.agencyName,
              paymentReference: paymentRef,
              amount: membership.plan?.price || null,
              currency: membership.plan?.currency || 'USD',
              planName: membership.plan?.name || 'Partner Membership',
              paymentDate: membership.confirmedAt ? String(membership.confirmedAt).slice(0, 10) : null,
            }),
        });
        break;
      }

      case NOTIFICATION_EVENTS.MEMBERSHIP_ACTIVATED: {
        const { membershipId } = payload;
        if (!membershipId) return;

        const membership = await models.AgencyMembership.findByPk(membershipId, {
          include: [
            { model: models.MembershipPlan, as: 'plan' },
            {
              model: models.AgencyProfile,
              as: 'agency',
              include: [{ model: models.User, as: 'user' }],
            },
          ],
        });
        if (!membership || !membership.agency) return;

        const agencyUser = membership.agency.user || (await models.User.findByPk(membership.agency.userId));
        const agencyEmail = agencyUser?.email || membership.agency.businessEmail;
        if (!agencyUser || !agencyEmail) return;

        const deduplicationKey = `email:membership_activated:${membership.id}`;

        await dispatchWithDeduplication({
          models,
          recipientUserId: agencyUser.id,
          eventType: NOTIFICATION_EVENTS.MEMBERSHIP_ACTIVATED,
          deduplicationKey,
          title: `Membership Plan Activated: ${membership.plan?.name || 'Partner Plan'}`,
          body: `Your agency membership ${membership.plan?.name || ''} has been activated.`,
          metadata: { membershipId: membership.id },
          dispatchFn: () =>
            sendMembershipActivatedEmail({
              to: agencyEmail,
              agencyName: membership.agency.agencyName,
              planName: membership.plan?.name || 'Partner Plan',
              quotaLimit: membership.plan?.durationDays ? `${membership.plan.durationDays} Days Active` : 'Standard',
              expiresAt: membership.endsAt ? String(membership.endsAt).slice(0, 10) : null,
            }),
        });
        break;
      }

      /* ============================================================ */
      /* Category 5: Agency Lifecycle (Approved, Rejected, Suspended) */
      /* ============================================================ */
      case NOTIFICATION_EVENTS.AGENCY_APPROVED:
      case NOTIFICATION_EVENTS.AGENCY_REJECTED:
      case NOTIFICATION_EVENTS.AGENCY_SUSPENDED: {
        const { agencyId, reason } = payload;
        if (!agencyId) return;

        const agencyProfile = await models.AgencyProfile.findByPk(agencyId, {
          include: [{ model: models.User, as: 'user' }],
        });
        if (!agencyProfile) return;

        const agencyUser = agencyProfile.user || (await models.User.findByPk(agencyProfile.userId));
        const agencyEmail = agencyUser?.email || agencyProfile.businessEmail;
        if (!agencyUser || !agencyEmail) return;

        let statusStr = 'approved';
        if (event === NOTIFICATION_EVENTS.AGENCY_REJECTED) statusStr = 'rejected';
        if (event === NOTIFICATION_EVENTS.AGENCY_SUSPENDED) statusStr = 'suspended';

        const deduplicationKey = `email:agency_status:${agencyId}:${statusStr}:${reason || 'none'}`;

        await dispatchWithDeduplication({
          models,
          recipientUserId: agencyUser.id,
          eventType: event,
          deduplicationKey,
          title: `Agency Account Status: ${statusStr.toUpperCase()}`,
          body: `Your agency account status has been updated to ${statusStr}.`,
          metadata: { agencyId, status: statusStr, reason },
          dispatchFn: () =>
            sendAgencyStatusEmail({
              to: agencyEmail,
              agencyName: agencyProfile.agencyName,
              contactPerson: agencyProfile.contactPerson,
              status: statusStr,
              reason: reason || null,
            }),
        });
        break;
      }

      default:
        // Other events do not trigger transactional emails
        break;
    }
  } catch (err) {
    console.error(`[EmailNotificationHandler] Global event handler error for ${event}:`, err.message);
  }
}
