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

/**
 * Determines if an error is transient (network timeout, rate limit, server 5xx)
 * and eligible for retry. Permanent errors (e.g. 400 Bad Request, invalid email) are not retried.
 */
export function isTransientError(err) {
  if (!err) return false;
  const msg = (err.message || String(err)).toLowerCase();
  const code = err.code || err.statusCode || err.status;

  if (code === 429 || code === 500 || code === 502 || code === 503 || code === 504) return true;
  if (['ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN'].includes(err.code)) return true;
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

  const lockKey = `${recipientUserId}:email:${deduplicationKey}`;

  // In-process concurrency gate: immediately suppress identical in-flight dispatch
  if (activeDispatchLocks.has(lockKey)) {
    console.log(`[EmailNotificationHandler] Concurrent dispatch lock active for: ${deduplicationKey}`);
    return { skipped: true, reason: 'concurrent_lock_active', deduplicationKey };
  }

  activeDispatchLocks.add(lockKey);

  try {
    let record = null;

    if (models.Notification) {
      // Query for existing notifications matching recipient, channel, and eventType
      const existingRows = await models.Notification.findAll({
        where: {
          userId: recipientUserId,
          channel: 'email',
          eventType,
        },
        attributes: [
          'id',
          'status',
          'data',
          ...(models.Notification.rawAttributes?.deduplicationKey ? ['deduplicationKey'] : []),
        ],
        limit: 25,
        order: [['id', 'DESC']],
      });

      const matched = existingRows.find((row) => {
        const storedKey =
          models.Notification.rawAttributes?.deduplicationKey && row.deduplicationKey
            ? row.deduplicationKey
            : row.data?.deduplicationKey;
        return storedKey === deduplicationKey;
      });

      if (matched) {
        if (matched.status === 'sent') {
          console.log(`[EmailNotificationHandler] Duplicate email suppressed (already sent) for key: ${deduplicationKey}`);
          return { skipped: true, reason: 'duplicate', deduplicationKey };
        }

        if (matched.status === 'pending') {
          console.log(`[EmailNotificationHandler] Duplicate email suppressed (already pending) for key: ${deduplicationKey}`);
          return { skipped: true, reason: 'already_pending', deduplicationKey };
        }

        if (matched.status === 'failed') {
          console.log(`[EmailNotificationHandler] Reusing failed notification #${matched.id} for retry of key: ${deduplicationKey}`);

          // Atomic conditional update: only claim if status is still 'failed'
          // This safely coordinates multiple instances racing to retry the same failed record
          const updatePayload = {
            status: 'pending',
            failureReason: null,
            failedAt: null,
            title,
            body,
            data: {
              ...(matched.data || {}),
              deduplicationKey,
              ...metadata,
              retriedAt: new Date().toISOString(),
              retryCount: (matched.data?.retryCount || 0) + 1,
            },
          };

          const [rowsClaimed] = await models.Notification.update(updatePayload, {
            where: {
              id: matched.id,
              status: 'failed',
            },
          });

          if (rowsClaimed === 0) {
            console.log(`[EmailNotificationHandler] Concurrent retry already claimed for key: ${deduplicationKey}`);
            return { skipped: true, reason: 'concurrent_retry_claimed', deduplicationKey };
          }

          record = matched;
          record.status = 'pending';
          record.failureReason = null;
          record.failedAt = null;
          record.data = updatePayload.data;
        }
      }
    }

    // If no existing record was found or reused, create a new record
    if (!record && models.Notification) {
      try {
        record = await models.Notification.create({
          userId: recipientUserId,
          eventType,
          channel: 'email',
          title,
          body,
          data: { deduplicationKey, ...metadata },
          status: 'pending',
          ...(models.Notification.rawAttributes?.deduplicationKey ? { deduplicationKey } : {}),
        });
      } catch (createErr) {
        if (createErr.name === 'SequelizeUniqueConstraintError') {
          console.log(`[EmailNotificationHandler] Database unique constraint caught duplicate for key: ${deduplicationKey}`);

          // Re-fetch conflicting record to see if it is failed (eligible for reuse) or sent/pending
          const conflicting = await models.Notification.findOne({
            where: {
              userId: recipientUserId,
              channel: 'email',
              eventType,
            },
            order: [['id', 'DESC']],
          });

          if (conflicting && conflicting.status === 'failed') {
            const [claimed] = await models.Notification.update(
              {
                status: 'pending',
                failureReason: null,
                failedAt: null,
                data: { ...(conflicting.data || {}), deduplicationKey, ...metadata },
              },
              { where: { id: conflicting.id, status: 'failed' } },
            );
            if (claimed > 0) {
              record = conflicting;
              record.status = 'pending';
            } else {
              return { skipped: true, reason: 'concurrent_retry_claimed', deduplicationKey };
            }
          } else {
            return { skipped: true, reason: 'duplicate_constraint', deduplicationKey };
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
      if (dispatchResult && dispatchResult.success) {
        await record.update({
          status: 'sent',
          sentAt: new Date(),
          failureReason: null,
          failedAt: null,
          data: { ...(record.data || {}), attempts: attemptsUsed },
        });
      } else {
        await record.update({
          status: 'failed',
          failedAt: new Date(),
          failureReason: lastError?.message || dispatchResult?.error || 'Dispatch failed after retries',
          data: { ...(record.data || {}), attempts: attemptsUsed },
        });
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
          ],
        });
        if (!quotation || !quotation.travelRequest) return;

        const traveller = await models.User.findByPk(quotation.travelRequest.travellerId);
        if (!traveller || !traveller.email) return;

        const agencyProfile = quotation.agency || (await models.AgencyProfile.findByPk(quotation.agencyId));
        const agencyName = agencyProfile?.agencyName || 'Partner Agency';
        const destination =
          quotation.travelRequest.route?.finalDestination ||
          quotation.travelRequest.title ||
          'Your Trip';

        // Check if revision (version > 1 or previous quotes exist for request + agency)
        const isRevision = Boolean(
          (quotation.version && quotation.version > 1) ||
            quotation.isRevision ||
            (await models.Quotation.count({
              where: {
                travelRequestId: quotation.travelRequestId,
                agencyId: quotation.agencyId,
              },
            })) > 1,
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
          metadata: { quotationId: quotation.id, travelRequestId: quotation.travelRequestId, isRevision },
          dispatchFn: () =>
            sendQuotationNotificationEmail({
              to: traveller.email,
              travellerName: traveller.name || 'Traveller',
              agencyName,
              quotationId: quotation.id,
              requestId: quotation.travelRequestId,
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
          ],
        });
        if (!quotation || !quotation.travelRequest) return;

        // Resolve Job ID canonically
        let resolvedJobId = jobId;
        if (!resolvedJobId && models.Job) {
          const job = await models.Job.findOne({ where: { quotationId: quotation.id } });
          if (job) resolvedJobId = job.id;
        }

        const traveller = await models.User.findByPk(quotation.travelRequest.travellerId);
        const agencyProfile = quotation.agency || (await models.AgencyProfile.findByPk(quotation.agencyId));
        const agencyUser = agencyProfile?.user || (agencyProfile ? await models.User.findByPk(agencyProfile.userId) : null);
        const destination =
          quotation.travelRequest.route?.finalDestination ||
          quotation.travelRequest.title ||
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
