/**
 * Booking Lifecycle & Partner Service Operations (Phase B7.3).
 *
 * Implements:
 * - Strict partner ownership resolution via AgencyProfile (userId -> agency.id)
 * - Partner-scoped booking & service-item retrieval APIs
 * - Controlled BookingServiceItem confirmation & rejection transitions
 * - Centralized, deterministic Booking-level status aggregation
 * - Immutable BookingStatusHistory & post-commit lifecycle event dispatch
 */
import { initModels } from '../../db/models/index.js';
import { withTransaction } from '../../db/transaction.js';
import {
  AuthError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import { BOOKING_ERROR_CODES } from './booking.constants.js';
import {
  validateBookingStatusTransition,
  validateServiceItemConfirmationInput,
  validateServiceItemRejectionInput,
  validateServiceItemTransition,
} from './booking.validation.js';
import { emitNotificationEvent, NOTIFICATION_EVENTS } from '../notifications/notification-events.js';

export const EXCLUDED_BOOKING_AGGREGATE_STATUSES = new Set([
  'cancelled',
  'completed',
  'modification_requested',
  'cancellation_requested',
]);

const B73_ITEM_OPERATIONAL_STATUSES = new Set([
  'pending_confirmation',
  'confirmed',
  'rejected',
  'cancelled',
  'completed',
]);

function assertPositiveInt(value, label) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1) {
    throw new ValidationError(`Invalid ${label}.`, {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  return num;
}

function assertPartnerRole(userId, role) {
  const numericUserId = Number(userId);
  if (!Number.isInteger(numericUserId) || numericUserId < 1) {
    throw new AuthError('Authentication required.', {
      statusCode: 401,
      code: 'AUTH_UNAUTHORIZED',
    });
  }
  if (role !== 'agency') {
    throw new ForbiddenError('Only assigned agency partners can perform this operation.', {
      code: BOOKING_ERROR_CODES.UNAUTHORIZED,
    });
  }
  return numericUserId;
}

async function resolvePartnerAgency(models, partnerUserId, { transaction = null } = {}) {
  const agency = await models.AgencyProfile.findOne({
    where: { userId: partnerUserId },
    transaction,
  });
  if (!agency) {
    throw new ForbiddenError('Partner profile not found for authenticated user.', {
      code: BOOKING_ERROR_CODES.UNAUTHORIZED,
    });
  }
  return agency;
}

/**
 * Deterministic Booking-level status aggregation from its BookingServiceItems.
 */
export function computeAggregateBookingStatus(serviceItems) {
  if (!Array.isArray(serviceItems) || serviceItems.length === 0) {
    throw new ValidationError('Booking has no service items for status aggregation.', {
      code: BOOKING_ERROR_CODES.INVALID_STATUS,
    });
  }

  const statuses = serviceItems.map((item) => item?.serviceStatus);
  if (statuses.some((st) => !B73_ITEM_OPERATIONAL_STATUSES.has(st))) {
    throw new ValidationError(
      'Booking contains service items outside the B7.3 operational confirmation lifecycle.',
      { code: BOOKING_ERROR_CODES.INVALID_STATUS },
    );
  }

  const unique = new Set(statuses);
  if (unique.size === 1) {
    const only = statuses[0];
    if (only === 'pending_confirmation') return 'pending_partner_confirmation';
    if (only === 'confirmed') return 'confirmed';
    if (only === 'rejected') return 'rejected';
    if (only === 'cancelled') return 'cancelled';
    if (only === 'completed') return 'completed';
  }

  if (statuses.every((st) => st === 'confirmed' || st === 'completed')) {
    return 'confirmed';
  }

  return 'partially_confirmed';
}

function sanitizeCommercialSnapshotForPartner(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  return {
    snapshotVersion: snapshot.snapshotVersion ?? 1,
    capturedAt: snapshot.capturedAt || null,
    quoteRequest: snapshot.quoteRequest
      ? {
          id: snapshot.quoteRequest.id,
          referenceNo: snapshot.quoteRequest.referenceNo || null,
          title: snapshot.quoteRequest.title || null,
          overallStartDate: snapshot.quoteRequest.overallStartDate || null,
          overallEndDate: snapshot.quoteRequest.overallEndDate || null,
          totalDays: snapshot.quoteRequest.totalDays ?? null,
          adultsCount: snapshot.quoteRequest.adultsCount ?? 1,
          childrenCount: snapshot.quoteRequest.childrenCount ?? 0,
          preferredCurrency: snapshot.quoteRequest.preferredCurrency || null,
        }
      : null,
    quotation: snapshot.quotation
      ? {
          id: snapshot.quotation.id,
          version: snapshot.quotation.version || 1,
          quotationType: snapshot.quotation.quotationType || null,
          offerScope: snapshot.quotation.offerScope || null,
          currency: snapshot.quotation.currency || null,
          totalAmount: snapshot.quotation.totalAmount ?? null,
          termsConditions: snapshot.quotation.termsConditions || null,
          cancellationPolicy: snapshot.quotation.cancellationPolicy || null,
          itinerarySummary: snapshot.quotation.itinerarySummary || null,
        }
      : null,
    items: Array.isArray(snapshot.items) ? snapshot.items : [],
  };
}

function toPartnerServiceItemDto(item) {
  const plain = typeof item?.toJSON === 'function' ? item.toJSON() : { ...item };
  return {
    id: plain.id,
    bookingId: plain.bookingId,
    quoteRequestId: plain.quoteRequestId || null,
    quotationId: plain.quotationId || null,
    partnerId: plain.partnerId,
    quoteRequestServiceId: plain.quoteRequestServiceId,
    serviceType: plain.serviceType,
    serviceStatus: plain.serviceStatus,
    destinationCity: plain.destinationCity || null,
    startDate: plain.startDate || null,
    endDate: plain.endDate || null,
    durationDays: plain.durationDays ?? null,
    passengerCount: plain.passengerCount ?? null,
    allocatedAmount:
      plain.allocatedAmount !== null && plain.allocatedAmount !== undefined
        ? Number(plain.allocatedAmount)
        : null,
    currency: plain.currency,
    serviceSnapshot: plain.serviceSnapshot || null,
    partnerNotes: plain.partnerNotes || null,
    rejectionReason: plain.rejectionReason || null,
    confirmedAt: plain.confirmedAt || null,
    completedAt: plain.completedAt || null,
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null,
  };
}

export function toPartnerBookingDto(booking, partnerId) {
  const plain = typeof booking?.toJSON === 'function' ? booking.toJSON() : { ...booking };
  const ownServiceItems = (plain.serviceItems || [])
    .filter((item) => Number(item.partnerId) === Number(partnerId))
    .map(toPartnerServiceItemDto);

  return {
    id: plain.id,
    bookingReference: plain.bookingReference,
    quoteRequestId: plain.quoteRequestId || null,
    quotationId: plain.quotationId,
    status: plain.status,
    currency: plain.currency,
    quotationVersion: plain.quotationVersion,
    packageType: plain.packageType || null,
    servicesSummary: plain.servicesSummary || [],
    destinationsSummary: plain.destinationsSummary || [],
    travelStartDate: plain.travelStartDate || null,
    travelEndDate: plain.travelEndDate || null,
    agreedConditions: plain.agreedConditions || null,
    cancellationPolicy: plain.cancellationPolicy || null,
    partnerConfirmedAt: plain.partnerConfirmedAt || null,
    rejectionReason: plain.rejectionReason || null,
    commercialSnapshot: sanitizeCommercialSnapshotForPartner(plain.commercialSnapshot),
    serviceItems: ownServiceItems,
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null,
  };
}

function emitLifecycleEventsSafely(events) {
  for (const { event, payload } of events) {
    try {
      emitNotificationEvent(event, payload);
    } catch (err) {
      console.error(
        `[BookingLifecycleService] Post-commit event dispatch failed (${event}):`,
        err?.message || err,
      );
    }
  }
}

async function applyAggregateStatusUpdate({
  models,
  booking,
  allServiceItems,
  actorUserId,
  rejectionReason = null,
  transaction,
}) {
  const prevStatus = booking.status;
  const nextStatus = computeAggregateBookingStatus(allServiceItems);

  if (nextStatus === prevStatus) {
    return { changed: false, prevStatus, nextStatus };
  }

  validateBookingStatusTransition(prevStatus, nextStatus);

  const now = new Date();
  const patch = { status: nextStatus };
  if (nextStatus === 'confirmed' && !booking.partnerConfirmedAt) {
    patch.partnerConfirmedAt = now;
  }
  if (nextStatus === 'completed' && !booking.completedAt) {
    patch.completedAt = now;
  }
  if (nextStatus === 'rejected' && rejectionReason && !booking.rejectionReason) {
    patch.rejectionReason = rejectionReason;
  }

  if (typeof models.Booking.update === 'function') {
    const [affected] = await models.Booking.update(patch, {
      where: { id: booking.id, status: prevStatus },
      transaction,
    });
    if (affected === 0) {
      throw new ValidationError('Booking status changed concurrently during aggregation.', {
        code: BOOKING_ERROR_CODES.INVALID_STATUS,
      });
    }
  } else {
    await booking.update(patch, { transaction });
  }

  if (models.BookingStatusHistory) {
    await models.BookingStatusHistory.create(
      {
        bookingId: booking.id,
        bookingServiceItemId: null,
        fromStatus: prevStatus,
        toStatus: nextStatus,
        changedByUserId: actorUserId,
        actorRole: 'agency',
        action: 'booking_aggregate_status_changed',
        source: 'partner_service_operation',
        reason: `Booking aggregate status updated from ${prevStatus} to ${nextStatus}`,
        metadata: {
          serviceItemStatuses: allServiceItems.map((it) => ({
            id: it.id,
            serviceStatus: it.serviceStatus,
          })),
        },
      },
      { transaction },
    );
  }

  return { changed: true, prevStatus, nextStatus };
}

export async function listPartnerBookings(
  partnerUserId,
  { role = null, status = null, page = 1, pageSize = 20, modelsProvider = initModels } = {},
) {
  const actorUserId = assertPartnerRole(partnerUserId, role);
  const models = modelsProvider();
  const agency = await resolvePartnerAgency(models, actorUserId);

  const limit = Math.min(100, Math.max(1, parseInt(pageSize, 10) || 20));
  const currentPage = Math.max(1, parseInt(page, 10) || 1);
  const offset = (currentPage - 1) * limit;

  const where = {};
  if (status) {
    where.status = status;
  }

  const { count, rows } = await models.Booking.findAndCountAll({
    where,
    include: [
      {
        model: models.BookingServiceItem,
        as: 'serviceItems',
        where: { partnerId: agency.id },
        required: true,
      },
    ],
    distinct: true,
    order: [['createdAt', 'DESC']],
    limit,
    offset,
  });

  return {
    items: rows.map((b) => toPartnerBookingDto(b, agency.id)),
    pagination: {
      total: count,
      page: currentPage,
      pageSize: limit,
      totalPages: Math.ceil(count / limit),
    },
  };
}

export async function getPartnerBookingDetail(
  bookingId,
  partnerUserId,
  { role = null, modelsProvider = initModels } = {},
) {
  const actorUserId = assertPartnerRole(partnerUserId, role);
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const models = modelsProvider();
  const agency = await resolvePartnerAgency(models, actorUserId);

  const booking = await models.Booking.findByPk(parsedBookingId, {
    include: [{ model: models.BookingServiceItem, as: 'serviceItems' }],
  });

  if (!booking) {
    throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
  }

  const ownItems = (booking.serviceItems || []).filter(
    (item) => Number(item.partnerId) === Number(agency.id),
  );
  if (ownItems.length === 0) {
    throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
  }

  return toPartnerBookingDto(booking, agency.id);
}

export async function getPartnerServiceItemDetail(
  bookingId,
  serviceItemId,
  partnerUserId,
  { role = null, modelsProvider = initModels } = {},
) {
  const actorUserId = assertPartnerRole(partnerUserId, role);
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const parsedItemId = assertPositiveInt(serviceItemId, 'serviceItemId');
  const models = modelsProvider();
  const agency = await resolvePartnerAgency(models, actorUserId);

  const serviceItem = await models.BookingServiceItem.findByPk(parsedItemId);
  if (
    !serviceItem ||
    Number(serviceItem.bookingId) !== parsedBookingId ||
    Number(serviceItem.partnerId) !== Number(agency.id)
  ) {
    throw new NotFoundError('Booking service item not found.', {
      code: BOOKING_ERROR_CODES.NOT_FOUND,
    });
  }

  return toPartnerServiceItemDto(serviceItem);
}

export async function confirmBookingServiceItem(
  bookingId,
  serviceItemId,
  partnerUserId,
  { role = null, notes = null, modelsProvider = initModels } = {},
) {
  const actorUserId = assertPartnerRole(partnerUserId, role);
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const parsedItemId = assertPositiveInt(serviceItemId, 'serviceItemId');
  const validInput = validateServiceItemConfirmationInput({ notes });
  const models = modelsProvider();

  const outcome = await withTransaction(
    async (t) => {
      const agency = await resolvePartnerAgency(models, actorUserId, { transaction: t });

      const booking = await models.Booking.findByPk(parsedBookingId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (!booking) {
        throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
      }

      const serviceItem = await models.BookingServiceItem.findByPk(parsedItemId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (
        !serviceItem ||
        Number(serviceItem.bookingId) !== parsedBookingId ||
        Number(serviceItem.partnerId) !== Number(agency.id)
      ) {
        throw new NotFoundError('Booking service item not found.', {
          code: BOOKING_ERROR_CODES.NOT_FOUND,
        });
      }

      // Idempotent fast-path for repeated confirmation
      if (serviceItem.serviceStatus === 'confirmed') {
        return {
          alreadyConfirmed: true,
          bookingId: booking.id,
          serviceItemId: serviceItem.id,
          partnerId: agency.id,
          bookingStatus: booking.status,
        };
      }

      if (EXCLUDED_BOOKING_AGGREGATE_STATUSES.has(booking.status)) {
        throw new ValidationError(
          `Cannot confirm service item while booking is in status '${booking.status}'.`,
          { code: BOOKING_ERROR_CODES.INVALID_STATUS },
        );
      }

      validateServiceItemTransition(serviceItem.serviceStatus, 'confirmed');

      const now = new Date();
      const prevItemStatus = serviceItem.serviceStatus;
      const itemPatch = {
        serviceStatus: 'confirmed',
        confirmedAt: now,
      };
      if (validInput.notes !== null) {
        itemPatch.partnerNotes = validInput.notes;
      }

      if (typeof models.BookingServiceItem.update === 'function') {
        const [affected] = await models.BookingServiceItem.update(itemPatch, {
          where: { id: serviceItem.id, serviceStatus: prevItemStatus },
          transaction: t,
        });
        if (affected === 0) {
          throw new ValidationError('Service item status changed concurrently.', {
            code: BOOKING_ERROR_CODES.INVALID_STATUS,
          });
        }
      } else {
        await serviceItem.update(itemPatch, { transaction: t });
      }

      if (models.BookingStatusHistory) {
        await models.BookingStatusHistory.create(
          {
            bookingId: booking.id,
            bookingServiceItemId: serviceItem.id,
            fromStatus: prevItemStatus,
            toStatus: 'confirmed',
            changedByUserId: actorUserId,
            actorRole: 'agency',
            action: 'service_item_confirmed',
            source: 'partner_service_operation',
            reason: validInput.notes || 'Partner confirmed assigned service item',
            metadata: { partnerId: agency.id, serviceType: serviceItem.serviceType },
          },
          { transaction: t },
        );
      }

      const allServiceItems = await models.BookingServiceItem.findAll({
        where: { bookingId: booking.id },
        transaction: t,
      });

      const aggregate = await applyAggregateStatusUpdate({
        models,
        booking,
        allServiceItems,
        actorUserId,
        transaction: t,
      });

      return {
        alreadyConfirmed: false,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        serviceItemId: serviceItem.id,
        serviceType: serviceItem.serviceType,
        partnerId: agency.id,
        customerId: booking.customerId,
        bookingStatus: aggregate.nextStatus,
        bookingStatusChanged: aggregate.changed,
        prevBookingStatus: aggregate.prevStatus,
      };
    },
    { sequelize: models?.sequelize },
  );

  if (!outcome.alreadyConfirmed) {
    const eventsToEmit = [
      {
        event: NOTIFICATION_EVENTS.BOOKING_SERVICE_ITEM_CONFIRMED,
        payload: {
          bookingId: outcome.bookingId,
          bookingReference: outcome.bookingReference,
          serviceItemId: outcome.serviceItemId,
          serviceType: outcome.serviceType,
          partnerId: outcome.partnerId,
          customerId: outcome.customerId,
        },
      },
    ];
    if (outcome.bookingStatusChanged) {
      eventsToEmit.push({
        event: NOTIFICATION_EVENTS.BOOKING_STATUS_CHANGED,
        payload: {
          bookingId: outcome.bookingId,
          bookingReference: outcome.bookingReference,
          fromStatus: outcome.prevBookingStatus,
          toStatus: outcome.bookingStatus,
          partnerId: outcome.partnerId,
          customerId: outcome.customerId,
        },
      });
      if (outcome.bookingStatus === 'partially_confirmed') {
        eventsToEmit.push({
          event: NOTIFICATION_EVENTS.BOOKING_PARTIALLY_CONFIRMED,
          payload: {
            bookingId: outcome.bookingId,
            bookingReference: outcome.bookingReference,
            partnerId: outcome.partnerId,
            customerId: outcome.customerId,
          },
        });
      } else if (outcome.bookingStatus === 'confirmed') {
        eventsToEmit.push({
          event: NOTIFICATION_EVENTS.BOOKING_CONFIRMED,
          payload: {
            bookingId: outcome.bookingId,
            bookingReference: outcome.bookingReference,
            partnerId: outcome.partnerId,
            customerId: outcome.customerId,
          },
        });
      }
    }
    emitLifecycleEventsSafely(eventsToEmit);
  }

  const refreshedBooking = await getPartnerBookingDetail(
    outcome.bookingId,
    partnerUserId,
    { role, modelsProvider },
  );
  const serviceItem = refreshedBooking.serviceItems.find(
    (item) => Number(item.id) === outcome.serviceItemId,
  );

  return {
    alreadyConfirmed: outcome.alreadyConfirmed,
    booking: refreshedBooking,
    serviceItem,
  };
}

export async function rejectBookingServiceItem(
  bookingId,
  serviceItemId,
  partnerUserId,
  { role = null, rejectionReason, modelsProvider = initModels } = {},
) {
  const actorUserId = assertPartnerRole(partnerUserId, role);
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const parsedItemId = assertPositiveInt(serviceItemId, 'serviceItemId');
  const validInput = validateServiceItemRejectionInput({ rejectionReason });
  const models = modelsProvider();

  const outcome = await withTransaction(
    async (t) => {
      const agency = await resolvePartnerAgency(models, actorUserId, { transaction: t });

      const booking = await models.Booking.findByPk(parsedBookingId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (!booking) {
        throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
      }

      const serviceItem = await models.BookingServiceItem.findByPk(parsedItemId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (
        !serviceItem ||
        Number(serviceItem.bookingId) !== parsedBookingId ||
        Number(serviceItem.partnerId) !== Number(agency.id)
      ) {
        throw new NotFoundError('Booking service item not found.', {
          code: BOOKING_ERROR_CODES.NOT_FOUND,
        });
      }

      // Idempotent fast-path for repeated rejection
      if (serviceItem.serviceStatus === 'rejected') {
        return {
          alreadyRejected: true,
          bookingId: booking.id,
          serviceItemId: serviceItem.id,
          partnerId: agency.id,
          bookingStatus: booking.status,
        };
      }

      if (EXCLUDED_BOOKING_AGGREGATE_STATUSES.has(booking.status)) {
        throw new ValidationError(
          `Cannot reject service item while booking is in status '${booking.status}'.`,
          { code: BOOKING_ERROR_CODES.INVALID_STATUS },
        );
      }

      validateServiceItemTransition(serviceItem.serviceStatus, 'rejected');

      const prevItemStatus = serviceItem.serviceStatus;
      const itemPatch = {
        serviceStatus: 'rejected',
        rejectionReason: validInput.rejectionReason,
      };

      if (typeof models.BookingServiceItem.update === 'function') {
        const [affected] = await models.BookingServiceItem.update(itemPatch, {
          where: { id: serviceItem.id, serviceStatus: prevItemStatus },
          transaction: t,
        });
        if (affected === 0) {
          throw new ValidationError('Service item status changed concurrently.', {
            code: BOOKING_ERROR_CODES.INVALID_STATUS,
          });
        }
      } else {
        await serviceItem.update(itemPatch, { transaction: t });
      }

      if (models.BookingStatusHistory) {
        await models.BookingStatusHistory.create(
          {
            bookingId: booking.id,
            bookingServiceItemId: serviceItem.id,
            fromStatus: prevItemStatus,
            toStatus: 'rejected',
            changedByUserId: actorUserId,
            actorRole: 'agency',
            action: 'service_item_rejected',
            source: 'partner_service_operation',
            reason: validInput.rejectionReason,
            metadata: { partnerId: agency.id, serviceType: serviceItem.serviceType },
          },
          { transaction: t },
        );
      }

      const allServiceItems = await models.BookingServiceItem.findAll({
        where: { bookingId: booking.id },
        transaction: t,
      });

      const aggregate = await applyAggregateStatusUpdate({
        models,
        booking,
        allServiceItems,
        actorUserId,
        rejectionReason: validInput.rejectionReason,
        transaction: t,
      });

      return {
        alreadyRejected: false,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        serviceItemId: serviceItem.id,
        serviceType: serviceItem.serviceType,
        partnerId: agency.id,
        customerId: booking.customerId,
        rejectionReason: validInput.rejectionReason,
        bookingStatus: aggregate.nextStatus,
        bookingStatusChanged: aggregate.changed,
        prevBookingStatus: aggregate.prevStatus,
      };
    },
    { sequelize: models?.sequelize },
  );

  if (!outcome.alreadyRejected) {
    const eventsToEmit = [
      {
        event: NOTIFICATION_EVENTS.BOOKING_SERVICE_ITEM_REJECTED,
        payload: {
          bookingId: outcome.bookingId,
          bookingReference: outcome.bookingReference,
          serviceItemId: outcome.serviceItemId,
          serviceType: outcome.serviceType,
          partnerId: outcome.partnerId,
          customerId: outcome.customerId,
          rejectionReason: outcome.rejectionReason,
        },
      },
    ];
    if (outcome.bookingStatusChanged) {
      eventsToEmit.push({
        event: NOTIFICATION_EVENTS.BOOKING_STATUS_CHANGED,
        payload: {
          bookingId: outcome.bookingId,
          bookingReference: outcome.bookingReference,
          fromStatus: outcome.prevBookingStatus,
          toStatus: outcome.bookingStatus,
          partnerId: outcome.partnerId,
          customerId: outcome.customerId,
        },
      });
      if (outcome.bookingStatus === 'partially_confirmed') {
        eventsToEmit.push({
          event: NOTIFICATION_EVENTS.BOOKING_PARTIALLY_CONFIRMED,
          payload: {
            bookingId: outcome.bookingId,
            bookingReference: outcome.bookingReference,
            partnerId: outcome.partnerId,
            customerId: outcome.customerId,
          },
        });
      } else if (outcome.bookingStatus === 'rejected') {
        eventsToEmit.push({
          event: NOTIFICATION_EVENTS.BOOKING_REJECTED,
          payload: {
            bookingId: outcome.bookingId,
            bookingReference: outcome.bookingReference,
            partnerId: outcome.partnerId,
            customerId: outcome.customerId,
            rejectionReason: outcome.rejectionReason,
          },
        });
      }
    }
    emitLifecycleEventsSafely(eventsToEmit);
  }

  const refreshedBooking = await getPartnerBookingDetail(
    outcome.bookingId,
    partnerUserId,
    { role, modelsProvider },
  );
  const serviceItem = refreshedBooking.serviceItems.find(
    (item) => Number(item.id) === outcome.serviceItemId,
  );

  return {
    alreadyRejected: outcome.alreadyRejected,
    booking: refreshedBooking,
    serviceItem,
  };
}

export async function completeBookingServiceItem(
  bookingId,
  serviceItemId,
  actorUserId,
  { role = null, notes = null, modelsProvider = initModels } = {},
) {
  const numericUserId = Number(actorUserId);
  if (!Number.isInteger(numericUserId) || numericUserId < 1) {
    throw new AuthError('Authentication required.', {
      statusCode: 401,
      code: 'AUTH_UNAUTHORIZED',
    });
  }
  if (!['agency', 'admin'].includes(role)) {
    throw new ForbiddenError('Only assigned agency partners or admins can complete service items.', {
      code: BOOKING_ERROR_CODES.UNAUTHORIZED,
    });
  }
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const parsedItemId = assertPositiveInt(serviceItemId, 'serviceItemId');
  const validInput = validateServiceItemConfirmationInput({ notes });
  const models = modelsProvider();

  const outcome = await withTransaction(
    async (t) => {
      let agency = null;
      if (role === 'agency') {
        agency = await resolvePartnerAgency(models, numericUserId, { transaction: t });
      }

      const booking = await models.Booking.findByPk(parsedBookingId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (!booking) {
        throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
      }

      const serviceItem = await models.BookingServiceItem.findByPk(parsedItemId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (
        !serviceItem ||
        Number(serviceItem.bookingId) !== parsedBookingId ||
        (agency && Number(serviceItem.partnerId) !== Number(agency.id))
      ) {
        throw new NotFoundError('Booking service item not found.', {
          code: BOOKING_ERROR_CODES.NOT_FOUND,
        });
      }

      if (serviceItem.serviceStatus === 'completed') {
        return {
          alreadyCompleted: true,
          bookingId: booking.id,
          serviceItemId: serviceItem.id,
          partnerId: serviceItem.partnerId,
          bookingStatus: booking.status,
        };
      }

      if (['cancelled', 'rejected', 'modification_requested', 'cancellation_requested', 'completed'].includes(booking.status)) {
        throw new ValidationError(
          `Cannot complete service item while booking is in status '${booking.status}'.`,
          { code: BOOKING_ERROR_CODES.INVALID_STATUS },
        );
      }

      validateServiceItemTransition(serviceItem.serviceStatus, 'completed');

      const now = new Date();
      const prevItemStatus = serviceItem.serviceStatus;
      const itemPatch = {
        serviceStatus: 'completed',
        completedAt: now,
      };
      if (validInput.notes !== null) {
        itemPatch.partnerNotes = validInput.notes;
      }

      if (typeof models.BookingServiceItem.update === 'function') {
        const [affected] = await models.BookingServiceItem.update(itemPatch, {
          where: { id: serviceItem.id, serviceStatus: prevItemStatus },
          transaction: t,
        });
        if (affected === 0) {
          throw new ValidationError('Service item status changed concurrently.', {
            code: BOOKING_ERROR_CODES.INVALID_STATUS,
          });
        }
      } else {
        await serviceItem.update(itemPatch, { transaction: t });
      }

      if (models.BookingStatusHistory) {
        await models.BookingStatusHistory.create(
          {
            bookingId: booking.id,
            bookingServiceItemId: serviceItem.id,
            fromStatus: prevItemStatus,
            toStatus: 'completed',
            changedByUserId: numericUserId,
            actorRole: role,
            action: 'service_item_completed',
            source: 'service_completion',
            reason: validInput.notes || 'Service item marked completed',
            metadata: { partnerId: serviceItem.partnerId, serviceType: serviceItem.serviceType },
          },
          { transaction: t },
        );
      }

      const allServiceItems = await models.BookingServiceItem.findAll({
        where: { bookingId: booking.id },
        transaction: t,
      });

      const aggregate = await applyAggregateStatusUpdate({
        models,
        booking,
        allServiceItems,
        actorUserId: numericUserId,
        transaction: t,
      });

      return {
        alreadyCompleted: false,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        serviceItemId: serviceItem.id,
        serviceType: serviceItem.serviceType,
        partnerId: serviceItem.partnerId,
        customerId: booking.customerId,
        bookingStatus: aggregate.nextStatus,
        bookingStatusChanged: aggregate.changed,
        prevBookingStatus: aggregate.prevStatus,
      };
    },
    { sequelize: models?.sequelize },
  );

  if (!outcome.alreadyCompleted) {
    const eventsToEmit = [
      {
        event: NOTIFICATION_EVENTS.BOOKING_SERVICE_ITEM_COMPLETED,
        payload: {
          bookingId: outcome.bookingId,
          bookingReference: outcome.bookingReference,
          serviceItemId: outcome.serviceItemId,
          serviceType: outcome.serviceType,
          partnerId: outcome.partnerId,
          customerId: outcome.customerId,
        },
      },
    ];
    if (outcome.bookingStatusChanged && outcome.bookingStatus === 'completed') {
      eventsToEmit.push({
        event: NOTIFICATION_EVENTS.BOOKING_COMPLETED,
        payload: {
          bookingId: outcome.bookingId,
          bookingReference: outcome.bookingReference,
          customerId: outcome.customerId,
        },
      });
    }
    emitLifecycleEventsSafely(eventsToEmit);
  }

  const refreshedBooking = await models.Booking.findByPk(outcome.bookingId, {
    include: [{ model: models.BookingServiceItem, as: 'serviceItems' }],
  });
  const plainBooking =
    role === 'agency'
      ? toPartnerBookingDto(refreshedBooking, outcome.partnerId)
      : typeof refreshedBooking?.toJSON === 'function'
        ? refreshedBooking.toJSON()
        : refreshedBooking;
  const serviceItem = (plainBooking?.serviceItems || []).find(
    (item) => Number(item.id) === outcome.serviceItemId,
  );

  return {
    alreadyCompleted: outcome.alreadyCompleted,
    booking: plainBooking,
    serviceItem,
  };
}
