/**
 * Quotation service (Phase 5).
 *
 * Totals are always server-calculated: per-line
 * `quantity × unit_price`, subtotal = Σ lines, total = subtotal
 * (no taxes/discounts defined in Phase 5 — none are invented).
 * Creation and submission run inside `withTransaction()`.
 */
import { initModels } from '../../db/models/index.js';
import { withTransaction } from '../../db/transaction.js';
import { NotFoundError, ForbiddenError, ValidationError } from '../../utils/errors.js';
import { QUOTATION_TRANSITIONS, QUOTATION_OFFER_SCOPES } from '../../db/models/Quotation.js';
import * as repository from './quotation.repository.js';
import { toPublicQuotation } from './quotation.mapper.js';
import { QUOTATION_ERROR_CODES, ACTIVE_QUOTATION_STATUSES } from './quotation.constants.js';
import { isContactRevealedForRequest } from '../contact/contact-visibility.js';
import {
  NOTIFICATION_EVENTS,
  emitNotificationEvent,
} from '../notifications/notification-events.js';

function assertAgency(role) {
  if (role && role !== 'agency') {
    throw new ForbiddenError('Only agencies can manage quotations.', {
      code: QUOTATION_ERROR_CODES.FORBIDDEN,
    });
  }
}

function assertTraveller(role) {
  if (role && role !== 'traveller') {
    throw new ForbiddenError('Only travellers can view these quotations.', {
      code: QUOTATION_ERROR_CODES.FORBIDDEN,
    });
  }
}

async function resolveAgency(models, userId, { transaction = null } = {}) {
  const agency = await models.AgencyProfile.findOne({ where: { userId }, transaction });
  if (!agency) {
    throw new NotFoundError('Agency profile not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
  }
  return agency;
}

/** Active agency gate: suspended/inactive agencies cannot quote. */
async function assertAgencyCanQuote(models, agency, { transaction = null } = {}) {
  if (agency.status !== 'approved') {
    throw new ForbiddenError('Your agency account is not approved to send quotations.', {
      code: QUOTATION_ERROR_CODES.FORBIDDEN,
    });
  }
  const user = await models.User.findByPk(agency.userId, { transaction });
  if (!user || user.status !== 'active') {
    throw new ForbiddenError('Your account cannot send quotations.', {
      code: QUOTATION_ERROR_CODES.FORBIDDEN,
    });
  }
}

async function findMatchOrThrow(models, travelRequestId, agencyId, { transaction = null } = {}) {
  const match = await models.TravelRequestAgency.findOne({
    where: { travelRequestId, agencyId },
    transaction,
  });
  if (!match) {
    // 404 by design: an unmatched agency must not learn whether the
    // request exists.
    throw new NotFoundError('Travel request not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
  }
  return match;
}

/**
 * Phase 6: quotations can only be created/submitted while the request
 * is still shopping (submitted/matching/quoted). Accepted/cancelled/
 * draft requests reject new quotation work.
 */
async function assertRequestQuotable(models, travelRequestId, { transaction = null } = {}) {
  const request = await models.TravelRequest.findByPk(travelRequestId, { transaction });
  if (!request || !['submitted', 'matching', 'quoted'].includes(request.status)) {
    throw new ValidationError('This request is not accepting quotations.', {
      code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
    });
  }
  return request;
}

/**
 * Derive a valid non-null `offerScope` matching the database enum
 * (`single_service` | `multi_service` | `consolidated`).
 */
export function deriveDefaultOfferScope({
  inputOfferScope = null,
  coveredServiceIds = [],
  items = [],
  quotationType = null,
} = {}) {
  if (inputOfferScope) {
    if (!QUOTATION_OFFER_SCOPES.includes(inputOfferScope)) {
      throw new ValidationError(
        `offerScope must be one of: ${QUOTATION_OFFER_SCOPES.join(', ')}.`,
        {
          code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
        },
      );
    }
    return inputOfferScope;
  }

  if (coveredServiceIds.length > 1) return 'multi_service';
  if (coveredServiceIds.length === 1) return 'single_service';

  if (quotationType === 'full_package') return 'consolidated';
  const distinctTypes = new Set(
    (items || []).map((item) => item?.itemType).filter(Boolean),
  );
  if (distinctTypes.size > 1) return 'multi_service';

  return 'single_service';
}

const QUOTABLE_QUOTE_REQUEST_STATUSES = new Set([
  'submitted',
  'under_review',
  'partner_assigned',
  'waiting_for_offers',
  'offers_ready',
  'matching',
  'quoted',
]);

const NON_QUOTABLE_ASSIGNMENT_STATUSES = new Set(['declined', 'expired']);

async function resolveAndValidateQuoteRequestScope(
  models,
  {
    quoteRequest,
    agency,
    input = {},
    transaction = null,
    requireExistingScopeWhenServicesExist = false,
    existingScopeIds = [],
  } = {},
) {
  if (!quoteRequest || !QUOTABLE_QUOTE_REQUEST_STATUSES.has(quoteRequest.status)) {
    throw new ValidationError('This quote request is not accepting quotations.', {
      code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
    });
  }

  const assignment = await models.QuoteAssignment.findOne({
    where: { quoteRequestId: quoteRequest.id, partnerId: agency.id },
    transaction,
  });
  if (!assignment) {
    throw new NotFoundError('Quote request assignment not found.', {
      code: QUOTATION_ERROR_CODES.NOT_FOUND,
    });
  }
  if (input.quoteAssignmentId && Number(input.quoteAssignmentId) !== Number(assignment.id)) {
    throw new NotFoundError('Quote request assignment not found.', {
      code: QUOTATION_ERROR_CODES.NOT_FOUND,
    });
  }
  if (NON_QUOTABLE_ASSIGNMENT_STATUSES.has(assignment.status)) {
    throw new ValidationError(`Cannot submit quotation for a ${assignment.status} assignment.`, {
      code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
    });
  }

  const requestServices = models.QuoteRequestService
    ? await models.QuoteRequestService.findAll({
        where: { quoteRequestId: quoteRequest.id },
        transaction,
      })
    : [];
  const requestServiceIdSet = new Set(requestServices.map((s) => Number(s.id)));

  const assignmentServiceLinks = models.QuoteAssignmentService
    ? await models.QuoteAssignmentService.findAll({
        where: { quoteAssignmentId: assignment.id },
        transaction,
      })
    : [];
  const assignedServiceIds = Array.from(
    new Set(
      assignmentServiceLinks
        .map((link) => Number(link.quoteRequestServiceId))
        .filter((id) => Number.isInteger(id) && id > 0),
    ),
  );
  const assignedServiceIdSet = new Set(assignedServiceIds);

  let coveredServiceIds = [];
  if (input.coveredServiceIds !== undefined) {
    if (!Array.isArray(input.coveredServiceIds) || input.coveredServiceIds.length === 0) {
      throw new ValidationError('coveredServiceIds must be a non-empty array of service IDs.', {
        code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
      });
    }
    const normalized = input.coveredServiceIds.map((id) => Number(id));
    if (normalized.some((id) => !Number.isInteger(id) || id <= 0)) {
      throw new ValidationError('Every coveredServiceId must be a positive integer.', {
        code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
      });
    }
    if (new Set(normalized).size !== normalized.length) {
      throw new ValidationError('coveredServiceIds must not contain duplicate service IDs.', {
        code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
      });
    }
    for (const sid of normalized) {
      if (!requestServiceIdSet.has(sid)) {
        throw new ValidationError(`Service ${sid} does not belong to this quote request.`, {
          code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
        });
      }
      if (!assignedServiceIdSet.has(sid)) {
        throw new ForbiddenError(`Your agency is not assigned to quote service ${sid}.`, {
          code: QUOTATION_ERROR_CODES.FORBIDDEN,
        });
      }
    }
    coveredServiceIds = normalized;
  } else if (requireExistingScopeWhenServicesExist) {
    if (requestServiceIdSet.size > 0) {
      if (existingScopeIds.length === 0) {
        throw new ValidationError(
          'Quotation must cover at least one assigned service before submitting.',
          {
            code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
          },
        );
      }
      for (const sid of existingScopeIds) {
        if (!requestServiceIdSet.has(sid) || !assignedServiceIdSet.has(sid)) {
          throw new ForbiddenError(`Your agency is not assigned to quote service ${sid}.`, {
            code: QUOTATION_ERROR_CODES.FORBIDDEN,
          });
        }
      }
      coveredServiceIds = [...existingScopeIds];
    }
  } else if (requestServiceIdSet.size > 0) {
    if (assignedServiceIds.length === 0) {
      throw new ForbiddenError(
        'Your assignment does not cover any services on this quote request.',
        {
          code: QUOTATION_ERROR_CODES.FORBIDDEN,
        },
      );
    }
    coveredServiceIds = assignedServiceIds;
  }

  let offerScope = input.offerScope || null;
  if (offerScope && !QUOTATION_OFFER_SCOPES.includes(offerScope)) {
    throw new ValidationError(`offerScope must be one of: ${QUOTATION_OFFER_SCOPES.join(', ')}.`, {
      code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  if (offerScope === 'single_service' && coveredServiceIds.length > 1) {
    throw new ValidationError('A single_service quotation cannot cover more than one service.', {
      code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  offerScope = deriveDefaultOfferScope({
    inputOfferScope: offerScope,
    coveredServiceIds,
    items: input.items,
    quotationType: input.quotationType,
  });

  return { assignment, coveredServiceIds, offerScope };
}

async function loadQuotation(models, quotationId, { transaction = null, lock = undefined } = {}) {
  const quotation = await repository.findQuotationById(quotationId, {
    transaction,
    lock,
    modelsProvider: () => models,
  });
  if (!quotation) {
    throw new NotFoundError('Quotation not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
  }
  return quotation;
}

/** Server-side totals: Σ(quantity × unit_price), taxes, rounded to cents. */
export function calculateTotals(items, { taxRate = 0 } = {}) {
  const lines = items.map((item) => ({
    ...item,
    lineTotal: Math.round(Number(item.quantity) * Number(item.unitPrice) * 100) / 100,
  }));
  const subtotal = Math.round(lines.reduce((sum, line) => sum + line.lineTotal, 0) * 100) / 100;
  const rate = Number(taxRate) || 0;
  const taxAmount = rate > 0 ? Math.round(subtotal * (rate / 100) * 100) / 100 : 0;
  const total = Math.round((subtotal + taxAmount) * 100) / 100;
  return { lines, subtotal, taxRate: rate, taxAmount, total };
}

function assertTransition(from, to) {
  const allowed = QUOTATION_TRANSITIONS[from] || [];
  if (!allowed.includes(to)) {
    const error = new ValidationError(`Cannot move a quotation from "${from}" to "${to}".`, {
      code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
    });
    error.statusCode = 400;
    throw error;
  }
}

async function markMatchQuoted(models, travelRequestId, agencyId, { transaction = null } = {}) {
  const match = await models.TravelRequestAgency.findOne({
    where: { travelRequestId, agencyId },
    transaction,
  });
  if (match && match.matchStatus !== 'quoted') {
    await match.update({ matchStatus: 'quoted', respondedAt: new Date() }, { transaction });
  }
}

/* ------------------------------------------------------------------ */
/* Agency operations                                                   */
/* ------------------------------------------------------------------ */

export async function createQuotation(
  userId,
  travelRequestId,
  input,
  { role = null, isQuoteRequestRoute = false, modelsProvider = initModels } = {},
) {
  assertAgency(role);
  if (input?.status !== undefined && input.status !== 'draft') {
    throw new ValidationError(
      'Quotations must be created as draft and submitted via submitQuotation.',
      { code: QUOTATION_ERROR_CODES.INVALID_TRANSITION },
    );
  }
  const models = modelsProvider();
  const createdId = await withTransaction(
    async (t) => {
      const agency = await resolveAgency(models, userId, { transaction: t });
      await assertAgencyCanQuote(models, agency, { transaction: t });

      let effectiveTravelRequestId = travelRequestId;
      let quoteRequestId = input.quoteRequestId || null;
      let quoteAssignmentId = input.quoteAssignmentId || null;
      let request = null;

      // Check if the target is a multi-service QuoteRequest
      let quoteRequest = null;
      if (quoteRequestId) {
        quoteRequest = await models.QuoteRequest.findByPk(quoteRequestId, { transaction: t });
        if (!quoteRequest) {
          throw new NotFoundError('Quote request not found.', {
            code: QUOTATION_ERROR_CODES.NOT_FOUND,
          });
        }
        effectiveTravelRequestId = quoteRequest.travelRequestId || null;
      } else if (isQuoteRequestRoute && travelRequestId) {
        quoteRequest = await models.QuoteRequest.findByPk(travelRequestId, { transaction: t });
        if (!quoteRequest) {
          throw new NotFoundError('Quote request not found.', {
            code: QUOTATION_ERROR_CODES.NOT_FOUND,
          });
        }
        quoteRequestId = quoteRequest.id;
        effectiveTravelRequestId = quoteRequest.travelRequestId || null;
      } else if (travelRequestId) {
        const legacyMatch = await models.TravelRequestAgency.findOne({
          where: { travelRequestId, agencyId: agency.id },
          transaction: t,
        });
        if (!legacyMatch) {
          const fallbackQuoteRequest = await models.QuoteRequest.findByPk(travelRequestId, {
            transaction: t,
          });
          if (fallbackQuoteRequest) {
            quoteRequest = fallbackQuoteRequest;
            quoteRequestId = fallbackQuoteRequest.id;
            effectiveTravelRequestId = fallbackQuoteRequest.travelRequestId || null;
          }
        }
      }

      let coveredServiceIds = [];
      let offerScope = input.offerScope || null;

      if (quoteRequest) {
        const scope = await resolveAndValidateQuoteRequestScope(models, {
          quoteRequest,
          agency,
          input,
          transaction: t,
        });
        quoteAssignmentId = scope.assignment.id;
        coveredServiceIds = scope.coveredServiceIds;
        offerScope = scope.offerScope;
        if (quoteRequest.travelRequestId) {
          effectiveTravelRequestId = quoteRequest.travelRequestId;
          request = await models.TravelRequest.findByPk(effectiveTravelRequestId, {
            transaction: t,
          });
        } else {
          effectiveTravelRequestId = null;
        }
      } else {
        await findMatchOrThrow(models, travelRequestId, agency.id, { transaction: t });
        request = await assertRequestQuotable(models, travelRequestId, { transaction: t });
        offerScope = deriveDefaultOfferScope({
          inputOfferScope: offerScope,
          coveredServiceIds,
          items: input.items,
          quotationType: input.quotationType,
        });
      }

      // Multi-quotation support: Determine version and parent quotation
      const wherePrev = quoteRequestId
        ? { quoteRequestId, agencyId: agency.id }
        : { travelRequestId: effectiveTravelRequestId, agencyId: agency.id };
      const prevQuotes = await models.Quotation.findAll({
        where: wherePrev,
        order: [
          [models.sequelize.col('Quotation.version'), 'DESC'],
          [models.sequelize.col('Quotation.id'), 'DESC'],
        ],
        transaction: t,
      });
      const version =
        prevQuotes.length > 0 ? (Number(prevQuotes[0].version) || prevQuotes.length) + 1 : 1;
      const parentQuotationId =
        input.parentQuotationId || (prevQuotes.length > 0 ? prevQuotes[0].id : null);

      // Package-aware quotation item validation
      if (request?.packageType === 'hotel_only') {
        const hasHotel = (input.items || []).some((it) => it.itemType === 'hotel');
        if (!hasHotel) {
          throw new ValidationError(
            'A hotel-only request quotation must include at least one hotel accommodation item.',
            {
              code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
            },
          );
        }
      } else if (request?.packageType === 'vehicle_driver') {
        const hasTransport = (input.items || []).some((it) =>
          ['vehicle', 'driver'].includes(it.itemType),
        );
        if (!hasTransport) {
          throw new ValidationError(
            'A vehicle & driver request quotation must include at least one vehicle or driver transport item.',
            {
              code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
            },
          );
        }
      }

      const { subtotal } = calculateTotals(input.items);
      const taxRate = input.taxRate || 0;
      const taxAmount = taxRate > 0 ? Math.round(subtotal * (taxRate / 100) * 100) / 100 : 0;
      const total = Math.round((subtotal + taxAmount) * 100) / 100;

      const branding = input.branding || {
        agencyName: agency.agencyName || null,
        logoUrl: agency.logoPath || null,
        phone: agency.phone || null,
        email: agency.businessEmail || null,
        address: [agency.address, agency.city, agency.country].filter(Boolean).join(', ') || null,
      };

      const quotation = await models.Quotation.create(
        {
          travelRequestId: effectiveTravelRequestId,
          quoteRequestId,
          quoteAssignmentId,
          agencyId: agency.id,
          status: 'draft',
          version,
          parentQuotationId,
          quotationType: input.quotationType || 'full_package',
          offerScope,
          currency: input.currency ?? 'USD',
          subtotal,
          taxRate,
          taxAmount,
          taxLabel: input.taxLabel ?? null,
          totalAmount: total,
          validUntil: input.validUntil ?? null,
          notes: input.notes ?? null,
          cancellationPolicy: input.cancellationPolicy ?? null,
          termsConditions: input.termsConditions ?? null,
          itinerarySummary: input.itinerarySummary ?? null,
          greeting: input.greeting ?? null,
          packageOverview: input.packageOverview ?? null,
          itineraryDays: input.itineraryDays ?? [],
          paymentDetails: input.paymentDetails ?? null,
          inclusions: input.inclusions ?? [],
          exclusions: input.exclusions ?? [],
          termsSections: input.termsSections ?? [],
          branding,
          submittedAt: null,
        },
        { transaction: t },
      );

      // Initial status history log
      await models.QuotationStatusHistory.create(
        {
          quotationId: quotation.id,
          fromStatus: null,
          toStatus: quotation.status,
          changedBy: userId,
          reason: 'Draft created',
        },
        { transaction: t },
      );

      // If attachments were supplied, save them
      if (Array.isArray(input.attachments) && input.attachments.length > 0) {
        await models.Attachment.bulkCreate(
          input.attachments.map((att) => ({
            attachableType: 'quotation',
            attachableId: quotation.id,
            fileName: att.fileName || att.name || 'Attachment',
            fileUrl: att.fileUrl || att.url || '',
            fileSize: att.fileSize || att.size || null,
            mimeType: att.mimeType || att.type || 'application/pdf',
            uploadedBy: userId,
          })),
          { transaction: t },
        );
      }
      await models.QuotationItem.bulkCreate(
        calculateTotals(input.items).lines.map((line) => ({
          quotationId: quotation.id,
          itemType: line.itemType,
          title: line.title,
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          totalPrice: line.lineTotal,
          metadata: line.metadata ?? null,
        })),
        { transaction: t },
      );

      if (coveredServiceIds.length > 0 && models.QuotationServiceScope) {
        await models.QuotationServiceScope.bulkCreate(
          coveredServiceIds.map((quoteRequestServiceId) => ({
            quotationId: quotation.id,
            quoteRequestServiceId,
          })),
          { transaction: t },
        );
      }

      return quotation.id;
    },
    { sequelize: models?.sequelize },
  );

  const quotation = await loadQuotation(models, createdId);
  return toPublicQuotation(quotation);
}

export async function listAgencyQuotations(
  userId,
  { role = null, modelsProvider = initModels } = {},
) {
  assertAgency(role);
  const models = modelsProvider();
  const agency = await resolveAgency(models, userId);
  const include = [{ model: models.QuotationItem, as: 'items' }];
  if (models.QuotationServiceScope) {
    include.push({ model: models.QuotationServiceScope, as: 'serviceScopes' });
  }
  if (models.QuoteRequestService) {
    include.push({ model: models.QuoteRequestService, as: 'coveredServices' });
  }
  const rows = await models.Quotation.findAll({
    where: { agencyId: agency.id },
    include,
    order: [[models.sequelize.col('Quotation.updated_at'), 'DESC']],
  });
  return rows.map((q) => toPublicQuotation(q));
}

export async function getAgencyQuotation(
  userId,
  quotationId,
  { role = null, modelsProvider = initModels } = {},
) {
  assertAgency(role);
  const models = modelsProvider();
  const agency = await resolveAgency(models, userId);
  const quotation = await loadQuotation(models, quotationId);
  if (quotation.agencyId !== agency.id) {
    throw new NotFoundError('Quotation not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
  }
  return toPublicQuotation(quotation);
}

function assertDraft(quotation) {
  if (quotation.status !== 'draft') {
    throw new ValidationError('Only draft quotations can be edited.', {
      code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
    });
  }
}

export async function patchQuotation(
  userId,
  quotationId,
  patch,
  { role = null, modelsProvider = initModels } = {},
) {
  assertAgency(role);
  const models = modelsProvider();

  await withTransaction(
    async (t) => {
      const agency = await resolveAgency(models, userId, { transaction: t });
      const quotation = await loadQuotation(models, quotationId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (quotation.agencyId !== agency.id) {
        throw new NotFoundError('Quotation not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
      }
      assertDraft(quotation);
      const updatable = {};
      if (patch.quotationType !== undefined) {
        updatable.quotationType = patch.quotationType;
      }
      if (patch.currency !== undefined) {
        updatable.currency = patch.currency;
      }
      if (patch.validUntil !== undefined) {
        updatable.validUntil = patch.validUntil;
      }
      if (patch.notes !== undefined) {
        updatable.notes = patch.notes;
      }
      if (patch.cancellationPolicy !== undefined) {
        updatable.cancellationPolicy = patch.cancellationPolicy;
      }
      if (patch.termsConditions !== undefined) {
        updatable.termsConditions = patch.termsConditions;
      }
      if (patch.itinerarySummary !== undefined) {
        updatable.itinerarySummary = patch.itinerarySummary;
      }
      if (patch.taxRate !== undefined) {
        updatable.taxRate = patch.taxRate;
      }
      if (patch.taxLabel !== undefined) {
        updatable.taxLabel = patch.taxLabel;
      }
      if (patch.greeting !== undefined) {
        updatable.greeting = patch.greeting;
      }
      if (patch.packageOverview !== undefined) {
        updatable.packageOverview = patch.packageOverview;
      }
      if (patch.itineraryDays !== undefined) {
        updatable.itineraryDays = patch.itineraryDays;
      }
      if (patch.paymentDetails !== undefined) {
        updatable.paymentDetails = patch.paymentDetails;
      }
      if (patch.inclusions !== undefined) {
        updatable.inclusions = patch.inclusions;
      }
      if (patch.exclusions !== undefined) {
        updatable.exclusions = patch.exclusions;
      }
      if (patch.termsSections !== undefined) {
        updatable.termsSections = patch.termsSections;
      }
      if (patch.branding !== undefined) {
        updatable.branding = patch.branding;
      }

      if (
        quotation.quoteRequestId &&
        (patch.coveredServiceIds !== undefined || patch.offerScope !== undefined)
      ) {
        const quoteRequest = await models.QuoteRequest.findByPk(quotation.quoteRequestId, {
          transaction: t,
        });
        if (!quoteRequest) {
          throw new NotFoundError('Quote request not found.', {
            code: QUOTATION_ERROR_CODES.NOT_FOUND,
          });
        }
        const existingScopeIds = (quotation.serviceScopes || [])
          .map((s) => Number(s.quoteRequestServiceId))
          .filter((id) => Number.isInteger(id) && id > 0);
        const scope = await resolveAndValidateQuoteRequestScope(models, {
          quoteRequest,
          agency,
          input: {
            quoteAssignmentId: quotation.quoteAssignmentId,
            coveredServiceIds:
              patch.coveredServiceIds !== undefined ? patch.coveredServiceIds : existingScopeIds,
            offerScope: patch.offerScope !== undefined ? patch.offerScope : quotation.offerScope,
          },
          transaction: t,
        });
        updatable.offerScope = scope.offerScope;

        if (patch.coveredServiceIds !== undefined && models.QuotationServiceScope) {
          await models.QuotationServiceScope.destroy({
            where: { quotationId: quotation.id },
            transaction: t,
          });
          if (scope.coveredServiceIds.length > 0) {
            await models.QuotationServiceScope.bulkCreate(
              scope.coveredServiceIds.map((quoteRequestServiceId) => ({
                quotationId: quotation.id,
                quoteRequestServiceId,
              })),
              { transaction: t },
            );
          }
        }
      } else if (patch.offerScope !== undefined) {
        updatable.offerScope = deriveDefaultOfferScope({
          inputOfferScope: patch.offerScope || null,
          items: patch.items !== undefined ? patch.items : quotation.items,
          quotationType:
            patch.quotationType !== undefined ? patch.quotationType : quotation.quotationType,
        });
      }

      const currentTaxRate =
        patch.taxRate !== undefined ? patch.taxRate : Number(quotation.taxRate || 0);

      if (patch.items !== undefined) {
        const { subtotal, taxAmount, total, lines } = calculateTotals(patch.items, {
          taxRate: currentTaxRate,
        });
        updatable.subtotal = subtotal;
        updatable.taxAmount = taxAmount;
        updatable.totalAmount = total;
        await models.QuotationItem.destroy({
          where: { quotationId: quotation.id },
          transaction: t,
        });
        await models.QuotationItem.bulkCreate(
          lines.map((line) => ({
            quotationId: quotation.id,
            itemType: line.itemType,
            title: line.title,
            description: line.description,
            quantity: line.quantity,
            unitPrice: line.unitPrice,
            totalPrice: line.lineTotal,
            metadata: line.metadata ?? null,
          })),
          { transaction: t },
        );
      } else if (patch.taxRate !== undefined) {
        const existingItems = await models.QuotationItem.findAll({
          where: { quotationId: quotation.id },
          transaction: t,
        });
        const { subtotal, taxAmount, total } = calculateTotals(existingItems, {
          taxRate: currentTaxRate,
        });
        updatable.subtotal = subtotal;
        updatable.taxAmount = taxAmount;
        updatable.totalAmount = total;
      }

      if (Object.keys(updatable).length > 0) {
        if (typeof models.Quotation.update === 'function') {
          const [affected] = await models.Quotation.update(updatable, {
            where: { id: quotation.id, status: 'draft' },
            transaction: t,
          });
          if (affected === 0) {
            throw new ValidationError('Only draft quotations can be edited.', {
              code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
            });
          }
        } else {
          await quotation.update(updatable, { transaction: t });
        }
      }
    },
    { sequelize: models?.sequelize },
  );

  return toPublicQuotation(await loadQuotation(models, quotationId));
}

export async function submitQuotation(
  userId,
  quotationId,
  { role = null, modelsProvider = initModels } = {},
) {
  assertAgency(role);
  const models = modelsProvider();
  let submittedId = null;
  await withTransaction(
    async (t) => {
      const agency = await resolveAgency(models, userId, { transaction: t });
      await assertAgencyCanQuote(models, agency, { transaction: t });
      const quotation = await loadQuotation(models, quotationId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (quotation.agencyId !== agency.id) {
        throw new NotFoundError('Quotation not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
      }
      assertTransition(quotation.status, 'submitted');
      let resolvedAssignment = null;
      let resolvedQuoteRequest = null;
      if (quotation.quoteRequestId) {
        resolvedQuoteRequest = await models.QuoteRequest.findByPk(quotation.quoteRequestId, {
          transaction: t,
        });
        if (!resolvedQuoteRequest) {
          throw new NotFoundError('Quote request not found.', {
            code: QUOTATION_ERROR_CODES.NOT_FOUND,
          });
        }
        const existingScopeIds = (quotation.serviceScopes || [])
          .map((s) => Number(s.quoteRequestServiceId))
          .filter((id) => Number.isInteger(id) && id > 0);
        const scope = await resolveAndValidateQuoteRequestScope(models, {
          quoteRequest: resolvedQuoteRequest,
          agency,
          input: {
            quoteAssignmentId: quotation.quoteAssignmentId,
            offerScope: quotation.offerScope,
          },
          existingScopeIds,
          requireExistingScopeWhenServicesExist: true,
          transaction: t,
        });
        resolvedAssignment = scope.assignment;
      } else {
        await findMatchOrThrow(models, quotation.travelRequestId, agency.id, { transaction: t });
        await assertRequestQuotable(models, quotation.travelRequestId, { transaction: t });
      }

      // Expiration check: prevent submitting expired quotations
      if (quotation.validUntil) {
        const today = new Date().toISOString().slice(0, 10);
        if (quotation.validUntil < today) {
          throw new ValidationError('Cannot submit an expired quotation.');
        }
      }

      // Recalculate from stored lines — never trust stored totals blindly.
      const lines = await models.QuotationItem.findAll({
        where: { quotationId: quotation.id },
        transaction: t,
      });
      if (lines.length === 0) {
        throw new ValidationError('A quotation needs at least one item before submitting.', {
          code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
        });
      }
      const currentTaxRate = Number(quotation.taxRate || 0);
      const { subtotal, taxAmount, total } = calculateTotals(
        lines.map((l) => ({ quantity: l.quantity, unitPrice: l.unitPrice })),
        { taxRate: currentTaxRate },
      );
      const prevStatus = quotation.status;
      const submitPayload = {
        status: 'submitted',
        subtotal,
        taxAmount,
        totalAmount: total,
        submittedAt: new Date(),
      };
      if (typeof models.Quotation.update === 'function') {
        const [affected] = await models.Quotation.update(submitPayload, {
          where: { id: quotation.id, status: prevStatus },
          transaction: t,
        });
        if (affected === 0) {
          throw new ValidationError('Quotation status changed concurrently.', {
            code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
          });
        }
      } else {
        await quotation.update(submitPayload, { transaction: t });
      }
      if (quotation.travelRequestId) {
        await markMatchQuoted(models, quotation.travelRequestId, agency.id, { transaction: t });

        // Transition request status to 'quoted' if currently 'submitted' or 'matching'
        const request = await models.TravelRequest.findByPk(quotation.travelRequestId, {
          transaction: t,
        });
        if (request && ['submitted', 'matching'].includes(request.status)) {
          await request.update({ status: 'quoted' }, { transaction: t });
        }
      }

      // Phase 3 / B5: QuoteRequest and QuoteAssignment synchronization
      if (resolvedAssignment) {
        await resolvedAssignment.update({ status: 'quotation_submitted' }, { transaction: t });
      } else if (quotation.quoteAssignmentId) {
        const assignment = await models.QuoteAssignment.findByPk(quotation.quoteAssignmentId, {
          transaction: t,
        });
        if (assignment) {
          await assignment.update({ status: 'quotation_submitted' }, { transaction: t });
        }
      }
      if (resolvedQuoteRequest) {
        if (['partner_assigned', 'waiting_for_offers'].includes(resolvedQuoteRequest.status)) {
          await resolvedQuoteRequest.update({ status: 'offers_ready' }, { transaction: t });
        } else if (['submitted', 'matching'].includes(resolvedQuoteRequest.status)) {
          await resolvedQuoteRequest.update({ status: 'quoted' }, { transaction: t });
        }
      }

      // Log status transition
      await models.QuotationStatusHistory.create(
        {
          quotationId: quotation.id,
          fromStatus: prevStatus,
          toStatus: 'submitted',
          changedBy: userId,
          reason: 'Quotation submitted by partner',
        },
        { transaction: t },
      );

      submittedId = quotation.id;
    },
    { sequelize: models?.sequelize },
  );

  const quotation = await loadQuotation(models, submittedId);
  emitNotificationEvent(NOTIFICATION_EVENTS.QUOTATION_SUBMITTED, {
    quotationId: quotation.id,
    travelRequestId: quotation.travelRequestId,
    quoteRequestId: quotation.quoteRequestId,
    agencyId: quotation.agencyId,
  });
  return toPublicQuotation(quotation);
}

export async function reviseQuotation(
  userId,
  quotationId,
  input = {},
  { role = null, modelsProvider = initModels } = {},
) {
  assertAgency(role);
  const models = modelsProvider();
  let newQuotationId = null;

  await withTransaction(
    async (t) => {
      const agency = await resolveAgency(models, userId, { transaction: t });
      await assertAgencyCanQuote(models, agency, { transaction: t });
      const original = await loadQuotation(models, quotationId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });

      if (original.agencyId !== agency.id) {
        throw new NotFoundError('Quotation not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
      }

      if (!['submitted', 'under_review', 'revision_requested'].includes(original.status)) {
        throw new ValidationError(`Cannot revise quotation in status "${original.status}".`, {
          code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
        });
      }

      const effectiveValidUntil =
        input.validUntil !== undefined ? input.validUntil : original.validUntil;
      if (effectiveValidUntil) {
        const validUntilText = String(effectiveValidUntil).trim();
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(validUntilText) ||
          Number.isNaN(Date.parse(validUntilText))
        ) {
          throw new ValidationError('validUntil must be a valid YYYY-MM-DD date.', {
            code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
          });
        }
        const today = new Date().toISOString().slice(0, 10);
        if (validUntilText < today) {
          throw new ValidationError('Cannot revise a quotation with an expired validUntil date.', {
            code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
          });
        }
      }

      let coveredServiceIds = [];
      let offerScope = input.offerScope !== undefined ? input.offerScope : original.offerScope;
      if (original.quoteRequestId) {
        const quoteRequest = await models.QuoteRequest.findByPk(original.quoteRequestId, {
          transaction: t,
        });
        if (!quoteRequest) {
          throw new NotFoundError('Quote request not found.', {
            code: QUOTATION_ERROR_CODES.NOT_FOUND,
          });
        }
        const originalScopeIds = (original.serviceScopes || [])
          .map((s) => Number(s.quoteRequestServiceId))
          .filter((id) => Number.isInteger(id) && id > 0);
        const scope = await resolveAndValidateQuoteRequestScope(models, {
          quoteRequest,
          agency,
          input: {
            quoteAssignmentId: original.quoteAssignmentId,
            coveredServiceIds:
              input.coveredServiceIds !== undefined ? input.coveredServiceIds : undefined,
            offerScope,
          },
          existingScopeIds: originalScopeIds,
          requireExistingScopeWhenServicesExist: input.coveredServiceIds === undefined,
          transaction: t,
        });
        coveredServiceIds = scope.coveredServiceIds;
        offerScope = scope.offerScope;
      } else {
        offerScope = deriveDefaultOfferScope({
          inputOfferScope: offerScope || null,
          coveredServiceIds,
          items: input.items && input.items.length > 0 ? input.items : original.items,
          quotationType: input.quotationType || original.quotationType,
        });
      }

      // Transition original quotation to 'revised'
      const prevStatus = original.status;
      await original.update({ status: 'revised' }, { transaction: t });
      await models.QuotationStatusHistory.create(
        {
          quotationId: original.id,
          fromStatus: prevStatus,
          toStatus: 'revised',
          changedBy: userId,
          reason: input.reason || 'New revision created by partner',
        },
        { transaction: t },
      );

      const newVersion = (Number(original.version) || 1) + 1;
      const itemsInput = input.items && input.items.length > 0 ? input.items : original.items;
      const { subtotal } = calculateTotals(itemsInput);
      const taxRate = input.taxRate !== undefined ? input.taxRate : original.taxRate || 0;
      const taxAmount = taxRate > 0 ? Math.round(subtotal * (taxRate / 100) * 100) / 100 : 0;
      const total = Math.round((subtotal + taxAmount) * 100) / 100;

      const newQuotation = await models.Quotation.create(
        {
          travelRequestId: original.travelRequestId,
          quoteRequestId: original.quoteRequestId,
          quoteAssignmentId: original.quoteAssignmentId,
          agencyId: agency.id,
          status: 'submitted',
          version: newVersion,
          parentQuotationId: original.id,
          quotationType: input.quotationType || original.quotationType,
          offerScope,
          currency: input.currency || original.currency,
          subtotal,
          taxRate,
          taxAmount,
          taxLabel: input.taxLabel || original.taxLabel,
          totalAmount: total,
          validUntil: input.validUntil || original.validUntil,
          notes: input.notes !== undefined ? input.notes : original.notes,
          cancellationPolicy: input.cancellationPolicy || original.cancellationPolicy,
          termsConditions: input.termsConditions || original.termsConditions,
          itinerarySummary: input.itinerarySummary || original.itinerarySummary,
          greeting: input.greeting || original.greeting,
          packageOverview: input.packageOverview || original.packageOverview,
          itineraryDays: input.itineraryDays || original.itineraryDays,
          paymentDetails: input.paymentDetails || original.paymentDetails,
          inclusions: input.inclusions || original.inclusions,
          exclusions: input.exclusions || original.exclusions,
          termsSections: input.termsSections || original.termsSections,
          branding: input.branding || original.branding,
          submittedAt: new Date(),
        },
        { transaction: t },
      );

      await models.QuotationItem.bulkCreate(
        calculateTotals(itemsInput).lines.map((line) => ({
          quotationId: newQuotation.id,
          itemType: line.itemType,
          title: line.title,
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          totalPrice: line.lineTotal,
          metadata: line.metadata ?? null,
        })),
        { transaction: t },
      );

      if (coveredServiceIds.length > 0 && models.QuotationServiceScope) {
        await models.QuotationServiceScope.bulkCreate(
          coveredServiceIds.map((quoteRequestServiceId) => ({
            quotationId: newQuotation.id,
            quoteRequestServiceId,
          })),
          { transaction: t },
        );
      }

      await models.QuotationStatusHistory.create(
        {
          quotationId: newQuotation.id,
          fromStatus: null,
          toStatus: 'submitted',
          changedBy: userId,
          reason: `Quotation revision v${newVersion} created`,
        },
        { transaction: t },
      );

      newQuotationId = newQuotation.id;
    },
    { sequelize: models?.sequelize },
  );

  const created = await loadQuotation(models, newQuotationId);
  emitNotificationEvent(NOTIFICATION_EVENTS.QUOTATION_REVISED || 'QUOTATION_REVISED', {
    quotationId: created.id,
    previousQuotationId: quotationId,
    travelRequestId: created.travelRequestId,
    quoteRequestId: created.quoteRequestId,
    agencyId: created.agencyId,
    version: created.version,
  });
  return toPublicQuotation(created);
}

export async function updateQuotationStatus(
  userId,
  quotationId,
  nextStatus,
  { reason = '', role = null } = {},
) {
  const models = initModels();
  const quotation = await loadQuotation(models, quotationId);

  // If agency, verify ownership; if traveller, verify request ownership; admin allowed
  if (role === 'agency') {
    const agency = await resolveAgency(models, userId);
    if (quotation.agencyId !== agency.id) {
      throw new NotFoundError('Quotation not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
    }
  }

  assertTransition(quotation.status, nextStatus);
  const prevStatus = quotation.status;

  await withTransaction(async (t) => {
    await quotation.update({ status: nextStatus }, { transaction: t });
    await models.QuotationStatusHistory.create(
      {
        quotationId: quotation.id,
        fromStatus: prevStatus,
        toStatus: nextStatus,
        changedBy: userId,
        reason: reason || `Quotation status moved to ${nextStatus}`,
      },
      { transaction: t },
    );
  });

  if (nextStatus === 'expired') {
    emitNotificationEvent(NOTIFICATION_EVENTS.QUOTATION_EXPIRED || 'QUOTATION_EXPIRED', {
      quotationId: quotation.id,
      travelRequestId: quotation.travelRequestId,
      quoteRequestId: quotation.quoteRequestId,
      agencyId: quotation.agencyId,
    });
  }

  return toPublicQuotation(await loadQuotation(models, quotationId));
}

export async function withdrawQuotation(
  userId,
  quotationId,
  { role = null, modelsProvider = initModels } = {},
) {
  assertAgency(role);
  const models = modelsProvider();
  await withTransaction(
    async (t) => {
      const agency = await resolveAgency(models, userId, { transaction: t });
      const quotation = await loadQuotation(models, quotationId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (quotation.agencyId !== agency.id) {
        throw new NotFoundError('Quotation not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
      }
      assertTransition(quotation.status, 'withdrawn');
      const prevStatus = quotation.status;
      if (typeof models.Quotation.update === 'function') {
        const [affected] = await models.Quotation.update(
          { status: 'withdrawn' },
          { where: { id: quotation.id, status: prevStatus }, transaction: t },
        );
        if (affected === 0) {
          throw new ValidationError('Quotation status changed concurrently.', {
            code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
          });
        }
      } else {
        await quotation.update({ status: 'withdrawn' }, { transaction: t });
      }
      if (models.QuotationStatusHistory) {
        await models.QuotationStatusHistory.create(
          {
            quotationId: quotation.id,
            fromStatus: prevStatus,
            toStatus: 'withdrawn',
            changedBy: userId,
            reason: 'Quotation withdrawn by partner',
          },
          { transaction: t },
        );
      }
    },
    { sequelize: models?.sequelize },
  );
  return toPublicQuotation(await loadQuotation(models, quotationId));
}

/* ------------------------------------------------------------------ */
/* Traveller operations                                                */
/* ------------------------------------------------------------------ */

export async function listRequestQuotations(userId, travelRequestId, { role = null } = {}) {
  assertTraveller(role);
  const models = initModels();
  const request = await models.TravelRequest.findByPk(travelRequestId);
  if (!request || request.travellerId !== Number(userId)) {
    throw new NotFoundError('Travel request not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
  }
  const rows = await models.Quotation.findAll({
    where: { travelRequestId, status: ['submitted', 'accepted', 'rejected'] },
    include: [
      { model: models.QuotationItem, as: 'items' },
      { model: models.AgencyProfile, as: 'agency' },
    ],
    order: [[models.sequelize.col('Quotation.created_at'), 'DESC']],
  });
  const revealed = await isContactRevealedForRequest(travelRequestId, { registry: models });

  // Attach rating summaries to agency objects
  const { ratingService } = await import('../ratings/rating.service.js');
  const agencyRatings = {};
  for (const q of rows) {
    if (q.agencyId && agencyRatings[q.agencyId] === undefined) {
      try {
        agencyRatings[q.agencyId] = await ratingService.getAgencyRatingSummary(q.agencyId);
      } catch {
        agencyRatings[q.agencyId] = null;
      }
    }
  }

  return rows.map((q) => {
    const ag = q.agency
      ? {
          ...(q.agency.toJSON ? q.agency.toJSON() : q.agency),
          ratingSummary: agencyRatings[q.agencyId] || null,
        }
      : null;
    return toPublicQuotation(q, { agency: ag, revealed });
  });
}

const SELECTABLE_QUOTE_REQUEST_STATUSES = new Set([
  'submitted',
  'under_review',
  'partner_assigned',
  'waiting_for_offers',
  'offers_ready',
  'matching',
  'quoted',
]);

const SELECTABLE_QUOTATION_STATUSES = new Set(['submitted', 'under_review']);

const REVEALED_QUOTE_REQUEST_STATUSES = new Set([
  'accepted',
  'accepted_by_customer',
  'customer_selected',
  'booking_handoff',
  'completed',
]);

async function resolveQuoteRequestByIdOrRef(
  models,
  quoteRequestIdOrRef,
  { transaction = null, lock = undefined } = {},
) {
  const raw = String(quoteRequestIdOrRef ?? '').trim();
  if (!raw) {
    throw new ValidationError('quoteRequestId is required.', {
      code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  if (/^\d+$/.test(raw)) {
    const id = Number(raw);
    if (!Number.isInteger(id) || id < 1) {
      throw new ValidationError('Invalid quoteRequestId.', {
        code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
      });
    }
    return models.QuoteRequest.findByPk(id, {
      transaction,
      ...(lock ? { lock } : {}),
    });
  }
  if (typeof models.QuoteRequest.findOne === 'function') {
    return models.QuoteRequest.findOne({
      where: { referenceNo: raw },
      transaction,
      ...(lock ? { lock } : {}),
    });
  }
  throw new ValidationError('Invalid quoteRequestId.', {
    code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
  });
}

async function isQuotationContactRevealedForQuoteRequest(models, quoteRequest, quotation) {
  if (!quoteRequest || !quotation) return false;
  if (!['accepted_by_customer', 'accepted'].includes(quotation.status)) {
    return false;
  }
  if (REVEALED_QUOTE_REQUEST_STATUSES.has(quoteRequest.status)) {
    return true;
  }
  if (quoteRequest.travelRequestId) {
    return isContactRevealedForRequest(quoteRequest.travelRequestId, { registry: models });
  }
  return false;
}

export async function getQuotationForTraveller(
  userId,
  quotationId,
  { role = null, modelsProvider = initModels } = {},
) {
  assertTraveller(role);
  const models = modelsProvider();
  const include = [
    { model: models.QuotationItem, as: 'items' },
    { model: models.AgencyProfile, as: 'agency' },
    { model: models.QuotationStatusHistory, as: 'statusHistories' },
    { model: models.Attachment, as: 'attachments' },
  ];
  if (models.QuotationServiceScope) {
    include.push({ model: models.QuotationServiceScope, as: 'serviceScopes' });
  }
  if (models.QuoteRequestService) {
    include.push({ model: models.QuoteRequestService, as: 'coveredServices' });
  }

  const quotation = await models.Quotation.findByPk(quotationId, { include });
  if (!quotation || quotation.status === 'draft') {
    throw new NotFoundError('Quotation not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
  }

  let revealed = false;
  if (quotation.quoteRequestId) {
    const quoteRequest = await models.QuoteRequest.findByPk(quotation.quoteRequestId);
    if (
      !quoteRequest ||
      !quoteRequest.travellerId ||
      Number(quoteRequest.travellerId) !== Number(userId)
    ) {
      throw new NotFoundError('Quotation not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
    }
    revealed = await isQuotationContactRevealedForQuoteRequest(models, quoteRequest, quotation);
  } else {
    const request = await models.TravelRequest.findByPk(quotation.travelRequestId);
    if (!request || request.travellerId !== Number(userId)) {
      throw new NotFoundError('Quotation not found.', { code: QUOTATION_ERROR_CODES.NOT_FOUND });
    }
    revealed = await isContactRevealedForRequest(request.id, { registry: models });
  }

  return toPublicQuotation(quotation, {
    agency: quotation.agency,
    revealed,
    redactContact: !revealed,
  });
}

export async function listQuoteRequestQuotations(
  userId,
  quoteRequestId,
  { role = null, modelsProvider = initModels } = {},
) {
  assertTraveller(role);
  const models = modelsProvider();
  const quoteRequest = await resolveQuoteRequestByIdOrRef(models, quoteRequestId);
  if (!quoteRequest) {
    throw new NotFoundError('Quote request not found.');
  }

  // Strict traveller ownership check (null travellerId must also fail closed)
  if (!quoteRequest.travellerId || Number(quoteRequest.travellerId) !== Number(userId)) {
    throw new ForbiddenError('You can only view quotations for your own quote requests.');
  }

  const include = [
    { model: models.QuotationItem, as: 'items' },
    { model: models.AgencyProfile, as: 'agency' },
    { model: models.QuotationStatusHistory, as: 'statusHistories' },
    { model: models.Attachment, as: 'attachments' },
  ];
  if (models.QuotationServiceScope) {
    include.push({ model: models.QuotationServiceScope, as: 'serviceScopes' });
  }
  if (models.QuoteRequestService) {
    include.push({ model: models.QuoteRequestService, as: 'coveredServices' });
  }

  const rows = await models.Quotation.findAll({
    where: {
      quoteRequestId: quoteRequest.id,
      status: [
        'submitted',
        'revised',
        'under_review',
        'accepted',
        'accepted_by_customer',
        'rejected',
        'expired',
        'withdrawn',
      ],
    },
    include,
    order: [['created_at', 'DESC']],
  });

  // Attach rating summaries
  const { ratingService } = await import('../ratings/rating.service.js');
  const agencyRatings = {};
  for (const q of rows) {
    if (q.agencyId && agencyRatings[q.agencyId] === undefined) {
      try {
        agencyRatings[q.agencyId] = await ratingService.getAgencyRatingSummary(q.agencyId);
      } catch {
        agencyRatings[q.agencyId] = null;
      }
    }
  }

  const results = [];
  for (const q of rows) {
    const qRevealed = await isQuotationContactRevealedForQuoteRequest(models, quoteRequest, q);
    const ag = q.agency
      ? {
          ...(q.agency.toJSON ? q.agency.toJSON() : q.agency),
          ratingSummary: agencyRatings[q.agencyId] || null,
        }
      : null;
    results.push(
      toPublicQuotation(q, {
        agency: ag,
        revealed: qRevealed,
        redactContact: !qRevealed,
      }),
    );
  }
  return results;
}

export async function selectQuoteRequestQuotation(
  userId,
  quoteRequestId,
  quotationId,
  { role = null, modelsProvider = initModels } = {},
) {
  assertTraveller(role);
  const models = modelsProvider();
  const parsedQuotationId = Number(quotationId);
  if (!Number.isInteger(parsedQuotationId) || parsedQuotationId < 1) {
    throw new ValidationError('Invalid quotationId.', {
      code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
    });
  }

  const outcome = await withTransaction(
    async (t) => {
      const quoteRequest = await resolveQuoteRequestByIdOrRef(models, quoteRequestId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (
        !quoteRequest ||
        !quoteRequest.travellerId ||
        Number(quoteRequest.travellerId) !== Number(userId)
      ) {
        throw new NotFoundError('Quote request not found.', {
          code: QUOTATION_ERROR_CODES.NOT_FOUND,
        });
      }

      const quotation = await loadQuotation(models, parsedQuotationId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (Number(quotation.quoteRequestId) !== Number(quoteRequest.id)) {
        throw new NotFoundError('Quotation not found.', {
          code: QUOTATION_ERROR_CODES.NOT_FOUND,
        });
      }

      // Idempotent fast-path for repeated selection of the already-selected quotation
      if (
        quotation.status === 'accepted_by_customer' &&
        quoteRequest.status === 'customer_selected'
      ) {
        const persistedSelectedId = quoteRequest.metadata?.selectedQuotationId;
        if (
          persistedSelectedId === undefined ||
          persistedSelectedId === null ||
          Number(persistedSelectedId) !== Number(quotation.id)
        ) {
          throw new ValidationError('Quote request selection state is inconsistent.', {
            code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
          });
        }
        return {
          alreadySelected: true,
          quoteRequestId: quoteRequest.id,
          quotationId: quotation.id,
          agencyId: quotation.agencyId,
          quoteRequestStatus: quoteRequest.status,
          revealed: await isQuotationContactRevealedForQuoteRequest(
            models,
            quoteRequest,
            quotation,
          ),
        };
      }

      if (!SELECTABLE_QUOTE_REQUEST_STATUSES.has(quoteRequest.status)) {
        throw new ValidationError('This quote request is not eligible for quotation selection.', {
          code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
        });
      }

      if (!SELECTABLE_QUOTATION_STATUSES.has(quotation.status)) {
        throw new ValidationError(`Cannot select quotation in status "${quotation.status}".`, {
          code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
        });
      }

      if (quotation.validUntil) {
        const today = new Date().toISOString().slice(0, 10);
        if (String(quotation.validUntil).slice(0, 10) < today) {
          throw new ValidationError('Cannot select an expired quotation.', {
            code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
          });
        }
      }

      const requestServices = models.QuoteRequestService
        ? await models.QuoteRequestService.findAll({
            where: { quoteRequestId: quoteRequest.id },
            transaction: t,
          })
        : [];
      if (requestServices.length > 0) {
        const reqServiceIdSet = new Set(requestServices.map((s) => Number(s.id)));
        const scopeIds = (quotation.serviceScopes || [])
          .map((s) => Number(s.quoteRequestServiceId))
          .filter((id) => Number.isInteger(id) && id > 0);
        if (scopeIds.length === 0 || scopeIds.some((id) => !reqServiceIdSet.has(id))) {
          throw new ValidationError('Quotation has an invalid or empty service scope.', {
            code: QUOTATION_ERROR_CODES.VALIDATION_ERROR,
          });
        }
      }

      const prevQuotationStatus = quotation.status;
      if (typeof models.Quotation.update === 'function') {
        const [affectedQuotation] = await models.Quotation.update(
          { status: 'accepted_by_customer' },
          { where: { id: quotation.id, status: prevQuotationStatus }, transaction: t },
        );
        if (affectedQuotation === 0) {
          throw new ValidationError('Quotation status changed concurrently.', {
            code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
          });
        }
      } else {
        await quotation.update({ status: 'accepted_by_customer' }, { transaction: t });
      }

      const prevRequestStatus = quoteRequest.status;
      const nextMetadata = {
        ...(quoteRequest.metadata && typeof quoteRequest.metadata === 'object'
          ? quoteRequest.metadata
          : {}),
        selectedQuotationId: quotation.id,
        selectedAt: new Date().toISOString(),
      };
      if (typeof models.QuoteRequest.update === 'function') {
        const [affectedRequest] = await models.QuoteRequest.update(
          { status: 'customer_selected', metadata: nextMetadata },
          { where: { id: quoteRequest.id, status: prevRequestStatus }, transaction: t },
        );
        if (affectedRequest === 0) {
          throw new ValidationError('Quote request status changed concurrently.', {
            code: QUOTATION_ERROR_CODES.INVALID_TRANSITION,
          });
        }
      } else {
        await quoteRequest.update(
          { status: 'customer_selected', metadata: nextMetadata },
          { transaction: t },
        );
      }

      if (models.QuotationStatusHistory) {
        await models.QuotationStatusHistory.create(
          {
            quotationId: quotation.id,
            fromStatus: prevQuotationStatus,
            toStatus: 'accepted_by_customer',
            changedBy: userId,
            reason: 'Quotation selected by customer',
          },
          { transaction: t },
        );
      }

      return {
        alreadySelected: false,
        quoteRequestId: quoteRequest.id,
        quotationId: quotation.id,
        agencyId: quotation.agencyId,
        quoteRequestStatus: 'customer_selected',
        revealed: true,
      };
    },
    { sequelize: models?.sequelize },
  );

  const updated = await loadQuotation(models, outcome.quotationId);
  if (!outcome.alreadySelected) {
    try {
      emitNotificationEvent(NOTIFICATION_EVENTS.QUOTATION_SELECTED, {
        quotationId: outcome.quotationId,
        quoteRequestId: outcome.quoteRequestId,
        agencyId: outcome.agencyId,
      });
    } catch (err) {
      // Non-blocking notification failure must never corrupt selection
      console.error(
        '[QuotationService] Failed to emit QUOTATION_SELECTED event:',
        err?.message || err,
      );
    }
  }

  return {
    alreadySelected: outcome.alreadySelected,
    quoteRequestId: outcome.quoteRequestId,
    quoteRequestStatus: outcome.quoteRequestStatus,
    quotation: toPublicQuotation(updated, {
      agency: updated.agency || null,
      revealed: outcome.revealed,
      redactContact: !outcome.revealed,
    }),
  };
}

export { ACTIVE_QUOTATION_STATUSES };
