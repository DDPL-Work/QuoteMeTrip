/**
 * Booking Handoff Service (Phase B7.2).
 *
 * Implements the controlled, transactional, ownership-safe, and idempotent
 * handoff from a customer-selected quotation on a QuoteRequest to a Booking
 * and its associated BookingServiceItem records.
 */
import crypto from 'node:crypto';
import { initModels } from '../../db/models/index.js';
import { withTransaction } from '../../db/transaction.js';
import {
  AuthError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import { BOOKING_ERROR_CODES } from './booking.constants.js';
import { createCommissionSnapshotForBooking } from './booking.service.js';
import { emitNotificationEvent, NOTIFICATION_EVENTS } from '../notifications/notification-events.js';

function generateBookingReference() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `BK-${dateStr}-${rand}`;
}

function assertAuthenticatedTraveller(userId, role) {
  const numericUserId = Number(userId);
  if (!Number.isInteger(numericUserId) || numericUserId < 1) {
    throw new AuthError('Authenticated traveller account is required.', {
      statusCode: 401,
      code: 'AUTH_UNAUTHORIZED',
    });
  }
  if (role !== 'traveller') {
    throw new ForbiddenError('Only travellers can initiate booking handoff.', {
      code: BOOKING_ERROR_CODES.UNAUTHORIZED,
    });
  }
  return numericUserId;
}

async function resolveQuoteRequestByIdOrRef(
  models,
  quoteRequestIdOrRef,
  { transaction = null, lock = undefined } = {},
) {
  const raw = String(quoteRequestIdOrRef ?? '').trim();
  if (!raw) {
    throw new ValidationError('quoteRequestId is required.', {
      code: BOOKING_ERROR_CODES.INVALID_QUOTATION,
    });
  }
  if (/^\d+$/.test(raw)) {
    const id = Number(raw);
    if (!Number.isInteger(id) || id < 1) {
      throw new ValidationError('Invalid quoteRequestId.', {
        code: BOOKING_ERROR_CODES.INVALID_QUOTATION,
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
    code: BOOKING_ERROR_CODES.INVALID_QUOTATION,
  });
}

async function loadSelectedQuotation(models, quotationId, { transaction = null, lock = undefined } = {}) {
  return models.Quotation.findByPk(quotationId, {
    include: [
      ...(models.QuotationItem ? [{ model: models.QuotationItem, as: 'items' }] : []),
      ...(models.AgencyProfile ? [{ model: models.AgencyProfile, as: 'agency' }] : []),
      ...(models.QuotationServiceScope
        ? [{ model: models.QuotationServiceScope, as: 'serviceScopes' }]
        : []),
      ...(models.QuoteRequestService
        ? [{ model: models.QuoteRequestService, as: 'coveredServices' }]
        : []),
    ],
    transaction,
    ...(lock ? { lock } : {}),
  });
}

async function loadHydratedBooking(models, bookingId, { transaction = null } = {}) {
  return models.Booking.findByPk(bookingId, {
    include: [
      ...(models.BookingServiceItem
        ? [{ model: models.BookingServiceItem, as: 'serviceItems' }]
        : []),
      ...(models.BookingStatusHistory
        ? [{ model: models.BookingStatusHistory, as: 'statusHistories' }]
        : []),
      ...(models.Commission ? [{ model: models.Commission, as: 'commission' }] : []),
      ...(models.BookingPayment ? [{ model: models.BookingPayment, as: 'payments' }] : []),
    ],
    transaction,
  });
}

function resolveServiceAllocatedAmount(quotation, service, coveredCount) {
  const totalAmount = Number(quotation.totalAmount ?? quotation.subtotal ?? 0);
  if (quotation.offerScope === 'single_service' && coveredCount === 1) {
    return Math.round(totalAmount * 100) / 100;
  }

  // Only assign per-service allocatedAmount when quotation items explicitly carry
  // a verified quoteRequestServiceId reference; never fabricate splits for
  // consolidated or multi-service quotations.
  if (quotation.offerScope !== 'consolidated' && Array.isArray(quotation.items)) {
    const matchedItems = quotation.items.filter(
      (item) => Number(item?.metadata?.quoteRequestServiceId) === Number(service.id),
    );
    if (matchedItems.length > 0) {
      const sum = matchedItems.reduce(
        (acc, item) => acc + Number(item.totalPrice ?? Number(item.quantity || 0) * Number(item.unitPrice || 0)),
        0,
      );
      return Math.round(sum * 100) / 100;
    }
  }

  return null;
}

function buildCommercialSnapshot({ quoteRequest, quotation, coveredServices, nowIso }) {
  return {
    snapshotVersion: 1,
    capturedAt: nowIso,
    quoteRequest: {
      id: quoteRequest.id,
      referenceNo: quoteRequest.referenceNo || null,
      title: quoteRequest.title || null,
      overallStartDate: quoteRequest.overallStartDate || null,
      overallEndDate: quoteRequest.overallEndDate || null,
      totalDays: quoteRequest.totalDays ?? null,
      adultsCount: quoteRequest.adultsCount ?? 1,
      childrenCount: quoteRequest.childrenCount ?? 0,
      preferredCurrency: quoteRequest.preferredCurrency || null,
    },
    quotation: {
      id: quotation.id,
      version: quotation.version || 1,
      quotationType: quotation.quotationType || null,
      offerScope: quotation.offerScope || 'single_service',
      currency: quotation.currency || 'USD',
      subtotal: Number(quotation.subtotal ?? 0),
      taxRate: Number(quotation.taxRate ?? 0),
      taxAmount: Number(quotation.taxAmount ?? 0),
      totalAmount: Number(quotation.totalAmount ?? quotation.subtotal ?? 0),
      validUntil: quotation.validUntil || null,
      termsConditions: quotation.termsConditions || null,
      cancellationPolicy: quotation.cancellationPolicy || null,
      itinerarySummary: quotation.itinerarySummary || null,
      inclusions: quotation.inclusions || null,
      exclusions: quotation.exclusions || null,
    },
    items: (quotation.items || []).map((item) => ({
      id: item.id,
      itemType: item.itemType,
      title: item.title,
      description: item.description || null,
      quantity: Number(item.quantity ?? 1),
      unitPrice: Number(item.unitPrice ?? 0),
      totalPrice: Number(item.totalPrice ?? 0),
    })),
    partner: quotation.agency
      ? {
          agencyId: quotation.agency.id,
          companyName: quotation.agency.companyName || quotation.agency.agencyName || null,
        }
      : { agencyId: quotation.agencyId, companyName: null },
    coveredServiceIds: coveredServices.map((s) => s.id),
  };
}

function buildServiceSnapshot({ service, quotation, quoteRequest, nowIso }) {
  const defaultPassengers =
    Number(quoteRequest.adultsCount ?? 1) + Number(quoteRequest.childrenCount ?? 0);
  return {
    snapshotVersion: 1,
    capturedAt: nowIso,
    quoteRequestServiceId: service.id,
    serviceType: service.serviceType,
    destinationCity: service.destinationCity || null,
    startDate: service.startDate || null,
    endDate: service.endDate || null,
    durationDays: service.durationDays ?? null,
    passengerCount: service.passengerCount ?? defaultPassengers,
    serviceData: service.serviceData || null,
    specialRequests: service.specialRequests || null,
    quotationId: quotation.id,
    quotationOfferScope: quotation.offerScope || 'single_service',
  };
}

function sanitizeBookingForHandoffResponse(booking, quoteRequestStatus) {
  const plain = typeof booking?.toJSON === 'function' ? booking.toJSON() : { ...booking };
  return {
    id: plain.id,
    bookingReference: plain.bookingReference,
    quoteRequestId: plain.quoteRequestId,
    travelRequestId: plain.travelRequestId || null,
    quotationId: plain.quotationId,
    partnerId: plain.partnerId,
    customerId: plain.customerId,
    status: plain.status,
    totalAmount: Number(plain.totalAmount ?? 0),
    currency: plain.currency,
    quotationVersion: plain.quotationVersion,
    packageType: plain.packageType || null,
    servicesSummary: plain.servicesSummary || [],
    destinationsSummary: plain.destinationsSummary || [],
    travelStartDate: plain.travelStartDate || null,
    travelEndDate: plain.travelEndDate || null,
    agreedConditions: plain.agreedConditions || null,
    cancellationPolicy: plain.cancellationPolicy || null,
    commercialSnapshot: plain.commercialSnapshot || null,
    quoteRequestStatus,
    serviceItems: (plain.serviceItems || []).map((item) => ({
      id: item.id,
      bookingId: item.bookingId,
      quoteRequestId: item.quoteRequestId,
      quotationId: item.quotationId,
      partnerId: item.partnerId,
      quoteRequestServiceId: item.quoteRequestServiceId,
      serviceType: item.serviceType,
      serviceStatus: item.serviceStatus,
      destinationCity: item.destinationCity || null,
      startDate: item.startDate || null,
      endDate: item.endDate || null,
      durationDays: item.durationDays ?? null,
      passengerCount: item.passengerCount ?? null,
      allocatedAmount:
        item.allocatedAmount !== null && item.allocatedAmount !== undefined
          ? Number(item.allocatedAmount)
          : null,
      currency: item.currency,
      serviceSnapshot: item.serviceSnapshot || null,
    })),
    statusHistories: plain.statusHistories || [],
    createdAt: plain.createdAt || null,
  };
}

export async function handoffQuoteRequestToBooking(
  userId,
  quoteRequestIdOrRef,
  { role = null, modelsProvider = initModels } = {},
) {
  const authenticatedUserId = assertAuthenticatedTraveller(userId, role);
  const models = modelsProvider();

  let outcome;
  try {
    outcome = await withTransaction(
      async (t) => {
      // 1. Lock and resolve QuoteRequest
      const quoteRequest = await resolveQuoteRequestByIdOrRef(models, quoteRequestIdOrRef, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });

      // 2. Strict authenticated ownership & guest fail-closed
      if (
        !quoteRequest ||
        !quoteRequest.travellerId ||
        Number(quoteRequest.travellerId) !== authenticatedUserId
      ) {
        throw new NotFoundError('Quote request not found.', {
          code: BOOKING_ERROR_CODES.NOT_FOUND,
        });
      }

      const selectedQuotationIdRaw = quoteRequest.metadata?.selectedQuotationId;
      const selectedQuotationId = Number(selectedQuotationIdRaw);

      // 3. Idempotent fast-path if already handed off
      if (quoteRequest.status === 'booking_handoff') {
        if (!Number.isInteger(selectedQuotationId) || selectedQuotationId < 1) {
          throw new ValidationError('Quote request handoff state is inconsistent.', {
            code: BOOKING_ERROR_CODES.INVALID_STATUS,
          });
        }
        const existingBooking = await models.Booking.findOne({
          where: { quoteRequestId: quoteRequest.id },
          transaction: t,
        });
        if (!existingBooking || Number(existingBooking.quotationId) !== selectedQuotationId) {
          throw new ValidationError('Quote request handoff booking record is missing or inconsistent.', {
            code: BOOKING_ERROR_CODES.INVALID_STATUS,
          });
        }
        return {
          alreadyHandedOff: true,
          bookingId: existingBooking.id,
          quoteRequestId: quoteRequest.id,
          quotationId: existingBooking.quotationId,
          partnerId: existingBooking.partnerId,
          customerId: existingBooking.customerId,
          quoteRequestStatus: 'booking_handoff',
        };
      }

      // 4. Validate QuoteRequest eligibility status
      if (quoteRequest.status !== 'customer_selected') {
        throw new ValidationError(
          `Quote request in status "${quoteRequest.status}" is not eligible for booking handoff.`,
          { code: BOOKING_ERROR_CODES.INVALID_STATUS },
        );
      }

      // 5. Validate selectedQuotationId metadata
      if (!Number.isInteger(selectedQuotationId) || selectedQuotationId < 1) {
        throw new ValidationError('No valid selectedQuotationId found for this quote request.', {
          code: BOOKING_ERROR_CODES.INVALID_QUOTATION,
        });
      }

      // 6. Lock and validate selected quotation
      const quotation = await loadSelectedQuotation(models, selectedQuotationId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });

      if (!quotation || Number(quotation.quoteRequestId) !== Number(quoteRequest.id)) {
        throw new ValidationError('Selected quotation does not belong to this quote request.', {
          code: BOOKING_ERROR_CODES.INVALID_QUOTATION,
        });
      }

      if (quotation.status !== 'accepted_by_customer') {
        throw new ValidationError(
          `Selected quotation in status "${quotation.status}" is not eligible for booking handoff.`,
          { code: BOOKING_ERROR_CODES.INVALID_QUOTATION },
        );
      }

      if (quotation.validUntil) {
        const today = new Date().toISOString().slice(0, 10);
        if (String(quotation.validUntil).slice(0, 10) < today) {
          throw new ValidationError('Selected quotation has expired and cannot be handed off.', {
            code: BOOKING_ERROR_CODES.INVALID_QUOTATION,
          });
        }
      }

      // 7. Check existing Booking by quotationId (duplicate/race guard)
      const existingByQuotation = await models.Booking.findOne({
        where: { quotationId: quotation.id },
        transaction: t,
      });
      if (existingByQuotation) {
        if (Number(existingByQuotation.quoteRequestId) !== Number(quoteRequest.id)) {
          throw new ConflictError('Selected quotation is already linked to another booking.', {
            code: 'BOOKING_QUOTATION_CONFLICT',
          });
        }
        return {
          alreadyHandedOff: true,
          bookingId: existingByQuotation.id,
          quoteRequestId: quoteRequest.id,
          quotationId: existingByQuotation.quotationId,
          partnerId: existingByQuotation.partnerId,
          customerId: existingByQuotation.customerId,
          quoteRequestStatus: quoteRequest.status,
        };
      }

      // 8. Validate quotation scope against QuoteRequestService records
      const requestServices = models.QuoteRequestService
        ? await models.QuoteRequestService.findAll({
            where: { quoteRequestId: quoteRequest.id },
            transaction: t,
          })
        : [];
      const serviceById = new Map(requestServices.map((s) => [Number(s.id), s]));

      const rawScopeIds = (quotation.serviceScopes || [])
        .map((s) => Number(s.quoteRequestServiceId))
        .filter((id) => Number.isInteger(id) && id > 0);
      const uniqueScopeIds = [...new Set(rawScopeIds)];

      if (
        requestServices.length === 0 ||
        uniqueScopeIds.length === 0 ||
        uniqueScopeIds.some((id) => !serviceById.has(id))
      ) {
        throw new ValidationError('Selected quotation has an invalid or inconsistent service scope.', {
          code: BOOKING_ERROR_CODES.INVALID_QUOTATION,
        });
      }

      const coveredServices = uniqueScopeIds.map((id) => serviceById.get(id));
      const nowIso = new Date().toISOString();
      const totalAmount = Math.round(Number(quotation.totalAmount ?? quotation.subtotal ?? 0) * 100) / 100;
      const currency = quotation.currency || quoteRequest.preferredCurrency || 'USD';
      const defaultPassengers =
        Number(quoteRequest.adultsCount ?? 1) + Number(quoteRequest.childrenCount ?? 0);

      const servicesSummary = coveredServices.map((s) => s.serviceType);
      const destinationsSummary = [
        ...new Set(coveredServices.map((s) => s.destinationCity).filter(Boolean)),
      ];

      const startDates = coveredServices
        .map((s) => s.startDate)
        .filter(Boolean)
        .sort();
      const endDates = coveredServices
        .map((s) => s.endDate)
        .filter(Boolean)
        .sort();

      const commercialSnapshot = buildCommercialSnapshot({
        quoteRequest,
        quotation,
        coveredServices,
        nowIso,
      });

      // 9. Create Booking (bounded retry on booking_reference collision only)
      let booking = null;
      for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
          booking = await models.Booking.create(
            {
              bookingReference: generateBookingReference(),
              quoteRequestId: quoteRequest.id,
              travelRequestId: quoteRequest.travelRequestId || null,
              quotationId: quotation.id,
              partnerId: quotation.agencyId,
              customerId: Number(quoteRequest.travellerId),
              status: 'pending_partner_confirmation',
              totalAmount,
              currency,
              quotationVersion: quotation.version || 1,
              packageType: quotation.quotationType || 'custom',
              servicesSummary,
              destinationsSummary,
              travelStartDate: quoteRequest.overallStartDate || startDates[0] || null,
              travelEndDate: quoteRequest.overallEndDate || endDates[endDates.length - 1] || null,
              agreedConditions: quotation.termsConditions || quotation.notes || null,
              cancellationPolicy: quotation.cancellationPolicy || null,
              commercialSnapshot,
              initiatedByUserId: authenticatedUserId,
            },
            { transaction: t },
          );
          break;
        } catch (err) {
          const isUnique =
            err?.name === 'SequelizeUniqueConstraintError' ||
            err?.original?.code === 'ER_DUP_ENTRY' ||
            err?.parent?.code === 'ER_DUP_ENTRY';
          const fields = Object.keys(err?.fields || {});
          const detail = String(err?.original?.sqlMessage || err?.message || '');
          const isRefCollision =
            isUnique &&
            (fields.includes('booking_reference') ||
              fields.includes('bookingReference') ||
              detail.includes('booking_reference'));
          if (!isRefCollision || attempt === 4) {
            throw err;
          }
        }
      }

      // 10. Create BookingServiceItem records
      const createdServiceItems = [];
      for (const service of coveredServices) {
        const item = await models.BookingServiceItem.create(
          {
            bookingId: booking.id,
            quoteRequestId: quoteRequest.id,
            quotationId: quotation.id,
            partnerId: quotation.agencyId,
            quoteRequestServiceId: service.id,
            serviceType: service.serviceType,
            serviceStatus: 'pending_confirmation',
            destinationCity: service.destinationCity || null,
            startDate: service.startDate || null,
            endDate: service.endDate || null,
            durationDays: service.durationDays ?? null,
            passengerCount: service.passengerCount ?? defaultPassengers,
            allocatedAmount: resolveServiceAllocatedAmount(
              quotation,
              service,
              coveredServices.length,
            ),
            currency,
            serviceSnapshot: buildServiceSnapshot({
              service,
              quotation,
              quoteRequest,
              nowIso,
            }),
          },
          { transaction: t },
        );
        createdServiceItems.push(item);
      }

      // 11. Transition QuoteRequest customer_selected -> booking_handoff (optimistic guard)
      const nextMetadata = {
        ...(quoteRequest.metadata && typeof quoteRequest.metadata === 'object'
          ? quoteRequest.metadata
          : {}),
        selectedQuotationId: quotation.id,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        bookingHandoffAt: nowIso,
      };

      if (typeof models.QuoteRequest.update === 'function') {
        const [affected] = await models.QuoteRequest.update(
          { status: 'booking_handoff', metadata: nextMetadata },
          { where: { id: quoteRequest.id, status: 'customer_selected' }, transaction: t },
        );
        if (affected === 0) {
          throw new ConflictError('Quote request status changed concurrently during booking handoff.', {
            code: BOOKING_ERROR_CODES.INVALID_STATUS,
          });
        }
      } else {
        await quoteRequest.update(
          { status: 'booking_handoff', metadata: nextMetadata },
          { transaction: t },
        );
      }

      if (models.QuoteStatusHistory) {
        await models.QuoteStatusHistory.create(
          {
            quoteRequestId: quoteRequest.id,
            previousStatus: 'customer_selected',
            newStatus: 'booking_handoff',
            changedByUserId: authenticatedUserId,
            reason: 'Booking handoff completed from selected quotation',
            metadata: { bookingId: booking.id, quotationId: quotation.id },
          },
          { transaction: t },
        );
      }

      // 12. Create BookingStatusHistory records (booking-level + service-item-level)
      if (models.BookingStatusHistory) {
        await models.BookingStatusHistory.create(
          {
            bookingId: booking.id,
            bookingServiceItemId: null,
            fromStatus: null,
            toStatus: 'pending_partner_confirmation',
            changedByUserId: authenticatedUserId,
            actorRole: 'traveller',
            action: 'booking_handoff_initiated',
            source: 'quote_request_handoff',
            reason: 'Booking handoff initiated from selected quotation',
            metadata: { quoteRequestId: quoteRequest.id, quotationId: quotation.id },
          },
          { transaction: t },
        );

        for (const item of createdServiceItems) {
          await models.BookingStatusHistory.create(
            {
              bookingId: booking.id,
              bookingServiceItemId: item.id,
              fromStatus: null,
              toStatus: 'pending_confirmation',
              changedByUserId: authenticatedUserId,
              actorRole: 'traveller',
              action: 'service_item_created',
              source: 'quote_request_handoff',
              reason: `Booking service item created for ${item.serviceType}`,
              metadata: {
                quoteRequestId: quoteRequest.id,
                quoteRequestServiceId: item.quoteRequestServiceId,
              },
            },
            { transaction: t },
          );
        }
      }

      // 12b. Create Commission snapshot consistently when Commission/AgencyProfile models are available
      if (
        typeof models?.Commission?.findOne === 'function' &&
        typeof models?.Commission?.create === 'function' &&
        typeof models?.AgencyProfile?.findByPk === 'function'
      ) {
        await createCommissionSnapshotForBooking({
          models,
          booking,
          quotation,
          actorUserId: authenticatedUserId,
          transaction: t,
          reason: 'Commission snapshot created on quote-request booking handoff',
        });
      }

      return {
        alreadyHandedOff: false,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        quoteRequestId: quoteRequest.id,
        quotationId: quotation.id,
        partnerId: booking.partnerId,
        customerId: booking.customerId,
        totalAmount,
        currency,
        quoteRequestStatus: 'booking_handoff',
      };
    },
    { sequelize: models?.sequelize },
  );
  } catch (err) {
    const isUniqueRace =
      err?.name === 'SequelizeUniqueConstraintError' || err?.original?.code === 'ER_DUP_ENTRY';
    if (!isUniqueRace) {
      throw err;
    }
    const quoteRequest = await resolveQuoteRequestByIdOrRef(models, quoteRequestIdOrRef);
    if (
      !quoteRequest ||
      !quoteRequest.travellerId ||
      Number(quoteRequest.travellerId) !== authenticatedUserId
    ) {
      throw err;
    }
    const existingBooking = await models.Booking.findOne({
      where: { quoteRequestId: quoteRequest.id },
    });
    if (!existingBooking) {
      throw err;
    }
    outcome = {
      alreadyHandedOff: true,
      bookingId: existingBooking.id,
      quoteRequestId: quoteRequest.id,
      quotationId: existingBooking.quotationId,
      partnerId: existingBooking.partnerId,
      customerId: existingBooking.customerId,
      quoteRequestStatus: quoteRequest.status,
    };
  }

  // 13. Post-commit notification event dispatch (only for newly created handoffs)
  if (!outcome.alreadyHandedOff) {
    try {
      emitNotificationEvent(NOTIFICATION_EVENTS.BOOKING_INITIATED, {
        bookingId: outcome.bookingId,
        bookingReference: outcome.bookingReference,
        quoteRequestId: outcome.quoteRequestId,
        quotationId: outcome.quotationId,
        partnerId: outcome.partnerId,
        customerId: outcome.customerId,
        totalAmount: outcome.totalAmount,
        currency: outcome.currency,
      });
    } catch (err) {
      console.error('[BookingHandoffService] Failed to emit BOOKING_INITIATED event:', err?.message || err);
    }
  }

  const hydratedBooking = await loadHydratedBooking(models, outcome.bookingId);
  return {
    alreadyHandedOff: outcome.alreadyHandedOff,
    quoteRequestId: outcome.quoteRequestId,
    quoteRequestStatus: outcome.quoteRequestStatus,
    booking: sanitizeBookingForHandoffResponse(hydratedBooking, outcome.quoteRequestStatus),
  };
}
