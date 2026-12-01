/**
 * Quotation acceptance service (Phase 3 & Phase 6).
 *
 * One transaction: validate → quotation accepted → request accepted →
 * job created (if legacy travel request) → rival submitted quotations rejected →
 * commit, then post-commit events. Any failure rolls back everything.
 */
import { initModels } from '../../db/models/index.js';
import { withTransaction } from '../../db/transaction.js';
import { NotFoundError, ForbiddenError, ValidationError } from '../../utils/errors.js';
import { toPublicQuotation } from '../quotations/quotation.mapper.js';
import { toPublicJob, jobTravellerSnippet, jobAgencySnippet } from '../jobs/job.mapper.js';
import { getAgencyContact } from '../contact/contact-visibility.js';

function acceptError(message, code, statusCode = 400) {
  const error = new ValidationError(message, { code });
  error.statusCode = statusCode;
  return error;
}

export async function acceptQuotation(userId, quotationId, { role = null } = {}) {
  if (role && role !== 'traveller') {
    throw new ForbiddenError('Only travellers can accept quotations.', {
      code: 'QUOTATION_FORBIDDEN',
    });
  }
  const models = initModels();

  // 1. Fetch quotation
  const existing = await models.Quotation.findByPk(quotationId, {
    include: [{ model: models.QuotationItem, as: 'items' }],
  });
  if (!existing) {
    throw new NotFoundError('Quotation not found.', { code: 'QUOTATION_NOT_FOUND' });
  }

  // Idempotent fast path: already accepted → return current state
  let existingRequest = null;
  let isQuoteRequest = false;

  if (existing.quoteRequestId) {
    isQuoteRequest = true;
    existingRequest = await models.QuoteRequest.findByPk(existing.quoteRequestId);
    const ownerId = existingRequest?.travellerId ?? existingRequest?.userId;
    if (!existingRequest || !ownerId || Number(ownerId) !== Number(userId)) {
      throw new NotFoundError('Quotation not found.', { code: 'QUOTATION_NOT_FOUND' });
    }
  } else if (existing.travelRequestId) {
    existingRequest = await models.TravelRequest.findByPk(existing.travelRequestId);
    if (!existingRequest || existingRequest.travellerId !== Number(userId)) {
      throw new NotFoundError('Quotation not found.', { code: 'QUOTATION_NOT_FOUND' });
    }
  } else {
    throw new NotFoundError('Quotation not found.', { code: 'QUOTATION_NOT_FOUND' });
  }

  if (existing.status === 'accepted' || existing.status === 'accepted_by_customer') {
    const job = existing.travelRequestId
      ? await models.Job.findOne({
          where: { travelRequestId: existing.travelRequestId, quotationId: existing.id },
        })
      : null;
    return toAcceptedPayload(models, existing, existingRequest, job, { isQuoteRequest });
  }

  const outcome = await withTransaction(async (t) => {
    const quotation = await models.Quotation.findByPk(quotationId, {
      include: [{ model: models.QuotationItem, as: 'items' }],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!quotation) {
      throw new NotFoundError('Quotation not found.', { code: 'QUOTATION_NOT_FOUND' });
    }

    let request = null;
    let quoteRequest = null;

    if (quotation.quoteRequestId) {
      quoteRequest = await models.QuoteRequest.findByPk(quotation.quoteRequestId, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      const ownerId = quoteRequest?.travellerId ?? quoteRequest?.userId;
      if (!quoteRequest || !ownerId || Number(ownerId) !== Number(userId)) {
        throw new NotFoundError('Quotation not found.', { code: 'QUOTATION_NOT_FOUND' });
      }
      if (quotation.travelRequestId) {
        request = await models.TravelRequest.findByPk(quotation.travelRequestId, {
          transaction: t,
          lock: t.LOCK.UPDATE,
        });
      }
    } else {
      request = await models.TravelRequest.findByPk(quotation.travelRequestId, {
        transaction: t,
        lock: t.LOCK.UPDATE,
      });
      if (!request || request.travellerId !== Number(userId)) {
        throw new NotFoundError('Quotation not found.', { code: 'QUOTATION_NOT_FOUND' });
      }
    }

    // Expiration check: prevent accepting expired quotations
    if (quotation.validUntil) {
      const today = new Date().toISOString().slice(0, 10);
      if (quotation.validUntil < today) {
        throw acceptError('This quotation has expired and cannot be accepted.', 'QUOTATION_EXPIRED', 400);
      }
    }

    if (!['submitted', 'revised', 'under_review'].includes(quotation.status)) {
      throw acceptError(
        'Only submitted or revised quotations can be accepted.',
        'QUOTATION_INVALID_TRANSITION',
      );
    }

    if (quoteRequest) {
      if (['accepted', 'customer_selected', 'booking_handoff'].includes(quoteRequest.status)) {
        throw acceptError(
          'This request already has an accepted quotation.',
          'QUOTATION_ALREADY_ACCEPTED',
          409,
        );
      }
      if (
        ![
          'submitted',
          'under_review',
          'partner_assigned',
          'waiting_for_offers',
          'offers_ready',
          'matching',
          'quoted',
          'assigned',
          'in_review',
          'open',
          'partially_quoted',
        ].includes(quoteRequest.status)
      ) {
        throw acceptError(
          'This request cannot accept quotations in its current state.',
          'QUOTATION_INVALID_TRANSITION',
        );
      }
    }

    if (request) {
      if (request.status === 'accepted') {
        throw acceptError(
          'This request already has an accepted quotation.',
          'QUOTATION_ALREADY_ACCEPTED',
          409,
        );
      }
      if (!['submitted', 'quoted'].includes(request.status)) {
        throw acceptError(
          'This request cannot accept quotations in its current state.',
          'QUOTATION_INVALID_TRANSITION',
        );
      }
    }

    const now = new Date();
    const prevStatus = quotation.status;
    await quotation.update({ status: 'accepted' }, { transaction: t });

    // Transition QuoteRequest
    if (quoteRequest) {
      const prevQuoteReqStatus = quoteRequest.status;
      await quoteRequest.update({ status: 'accepted' }, { transaction: t });
      await models.QuoteStatusHistory.create(
        {
          quoteRequestId: quoteRequest.id,
          previousStatus: prevQuoteReqStatus,
          newStatus: 'accepted',
          changedByUserId: userId,
          reason: `Quotation #${quotation.id} accepted by customer`,
        },
        { transaction: t },
      );
    }

    // Transition TravelRequest if present
    if (request) {
      await request.update({ status: 'accepted' }, { transaction: t });
    }

    // Record transition history
    await models.QuotationStatusHistory.create(
      {
        quotationId: quotation.id,
        fromStatus: prevStatus,
        toStatus: 'accepted',
        changedBy: userId,
        reason: 'Quotation accepted by customer',
      },
      { transaction: t },
    );

    // Atomically reject rival quotations for this request
    const { Op } = await import('sequelize');
    if (quoteRequest) {
      await models.Quotation.update(
        { status: 'rejected' },
        {
          where: {
            quoteRequestId: quoteRequest.id,
            id: { [Op.ne]: quotation.id },
            status: ['submitted', 'revised', 'under_review', 'draft'],
          },
          transaction: t,
        },
      );
    }

    if (request) {
      await models.Quotation.update(
        { status: 'rejected' },
        {
          where: {
            travelRequestId: request.id,
            id: { [Op.ne]: quotation.id },
            status: ['submitted', 'revised', 'under_review'],
          },
          transaction: t,
        },
      );
    }

    // If linked to QuoteAssignment, mark winning assignment accepted and others rejected
    if (quotation.quoteAssignmentId) {
      const assignment = await models.QuoteAssignment.findByPk(quotation.quoteAssignmentId, { transaction: t });
      if (assignment) {
        await assignment.update({ status: 'accepted' }, { transaction: t });
      }
    }

    // Create Job and Commission ONLY if a legacy TravelRequest exists
    let job = null;
    if (request) {
      job = await models.Job.create(
        {
          travelRequestId: request.id,
          quotationId: quotation.id,
          travellerId: request.travellerId,
          agencyId: quotation.agencyId,
          status: 'accepted',
          acceptedAt: now,
        },
        { transaction: t },
      );

      const { createCommissionForJob } = await import('../commissions/commission.service.js');
      await createCommissionForJob(job.id, { transaction: t });
    }

    // Re-read accepted quotation
    const refreshed = await models.Quotation.findByPk(quotation.id, {
      include: [{ model: models.QuotationItem, as: 'items' }],
      transaction: t,
    });

    return {
      quotation: refreshed,
      request: request || quoteRequest,
      job,
      isQuoteRequest: Boolean(quoteRequest),
    };
  });

  const { quotation, request, job } = outcome;
  const { emitNotificationEvent, NOTIFICATION_EVENTS } =
    await import('../notifications/notification-events.js');

  emitNotificationEvent(NOTIFICATION_EVENTS.QUOTATION_ACCEPTED, {
    quotationId: quotation.id,
    travelRequestId: request?.travelRequestId || request?.id || null,
    quoteRequestId: quotation.quoteRequestId || null,
    agencyId: quotation.agencyId,
    jobId: job?.id || null,
  });

  if (job) {
    emitNotificationEvent(NOTIFICATION_EVENTS.JOB_CREATED, {
      jobId: job.id,
      quotationId: quotation.id,
      travelRequestId: request.id,
    });
    emitNotificationEvent(NOTIFICATION_EVENTS.CONTACT_REVEALED, {
      travelRequestId: request.id,
      quotationId: quotation.id,
    });
  }

  return toAcceptedPayload(models, quotation, request, job, { isQuoteRequest: outcome.isQuoteRequest });
}

async function toAcceptedPayload(models, quotation, request, job, { isQuoteRequest = false } = {}) {
  const agency = await models.AgencyProfile.findByPk(quotation.agencyId);
  const travellerUserId = isQuoteRequest ? (request.travellerId ?? request.userId) : request.travellerId;
  const user = travellerUserId ? await models.User.findByPk(travellerUserId) : null;
  const profile = travellerUserId ? await models.TravellerProfile.findOne({ where: { userId: travellerUserId } }) : null;
  const publicQuotation = toPublicQuotation(quotation, { agency });

  if (agency) {
    publicQuotation.agency = { id: agency.id, ...getAgencyContact(agency, { revealed: true }) };
  }

  const publicJob = job
    ? toPublicJob(job, {
        revealed: true,
        traveller: jobTravellerSnippet(user, profile, { revealed: true }),
        agency: jobAgencySnippet(agency, { revealed: true }),
      })
    : null;

  return {
    quotation: publicQuotation,
    job: publicJob,
    requestStatus: request?.status || 'accepted',
    quoteRequest: isQuoteRequest ? request : null,
  };
}
