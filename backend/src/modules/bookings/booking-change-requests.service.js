/**
 * Booking Modification & Cancellation Workflows (Phase B7.4).
 *
 * Implements auditable, transactional, ownership-safe, and idempotent
 * modification and cancellation request lifecycles using BookingChangeRequest,
 * Booking, BookingServiceItem, and BookingStatusHistory.
 */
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
import {
  validateBookingStatusTransition,
  validateChangeRequestDecisionInput,
  validateChangeRequestTransition,
  validateCreateCancellationRequestInput,
  validateCreateModificationRequestInput,
  validateServiceItemTransition,
} from './booking.validation.js';
import { computeAggregateBookingStatus } from './booking-lifecycle.service.js';
import { emitNotificationEvent, NOTIFICATION_EVENTS } from '../notifications/notification-events.js';

const TERMINAL_BOOKING_STATUSES = new Set(['rejected', 'completed', 'cancelled']);
const TERMINAL_ITEM_STATUSES = new Set(['rejected', 'completed', 'cancelled']);

function assertPositiveInt(value, label) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1) {
    throw new ValidationError(`Invalid ${label}.`, {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  return num;
}

function assertRole(userId, role, expectedRole, message) {
  const numericUserId = Number(userId);
  if (!Number.isInteger(numericUserId) || numericUserId < 1) {
    throw new AuthError('Authentication required.', {
      statusCode: 401,
      code: 'AUTH_UNAUTHORIZED',
    });
  }
  if (role !== expectedRole) {
    throw new ForbiddenError(message, { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
  }
  return numericUserId;
}

function emitEventsSafely(events) {
  for (const { event, payload } of events) {
    try {
      emitNotificationEvent(event, payload);
    } catch (err) {
      console.error(
        `[BookingChangeRequestsService] Post-commit event dispatch failed (${event}):`,
        err?.message || err,
      );
    }
  }
}

function sanitizeChangeRequestDto(cr) {
  const plain = typeof cr?.toJSON === 'function' ? cr.toJSON() : { ...cr };
  const rawChanges = plain.requestedChanges && typeof plain.requestedChanges === 'object'
    ? { ...plain.requestedChanges }
    : null;
  if (rawChanges && '_meta' in rawChanges) {
    delete rawChanges._meta;
  }
  return {
    id: plain.id,
    bookingId: plain.bookingId,
    bookingServiceItemId: plain.bookingServiceItemId || null,
    requestType: plain.requestType,
    status: plain.status,
    requestedByUserId: plain.requestedByUserId || null,
    reason: plain.reason || null,
    requestedChanges: rawChanges && Object.keys(rawChanges).length > 0 ? rawChanges : null,
    respondedByUserId: plain.respondedByUserId || null,
    responseNotes: plain.responseNotes || null,
    respondedAt: plain.respondedAt || null,
    createdAt: plain.createdAt || null,
    updatedAt: plain.updatedAt || null,
  };
}

function restoreBookingStatusFromItems(serviceItems, fallbackStatus) {
  if (
    fallbackStatus &&
    !['modification_requested', 'cancellation_requested'].includes(fallbackStatus)
  ) {
    return fallbackStatus;
  }
  if (Array.isArray(serviceItems) && serviceItems.length > 0) {
    try {
      return computeAggregateBookingStatus(serviceItems);
    } catch {
      return 'partially_confirmed';
    }
  }
  return 'partially_confirmed';
}

async function createTravellerChangeRequest(
  bookingId,
  userId,
  validatedInput,
  { role, idempotencyKey = null, modelsProvider = initModels } = {},
) {
  const actorUserId = assertRole(
    userId,
    role,
    'traveller',
    'Only travellers can submit booking change requests.',
  );
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const models = modelsProvider();

  const outcome = await withTransaction(
    async (t) => {
      const booking = await models.Booking.findByPk(parsedBookingId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });

      // Strict ownership & guest fail-closed
      if (!booking || !booking.customerId || Number(booking.customerId) !== actorUserId) {
        throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
      }

      if (TERMINAL_BOOKING_STATUSES.has(booking.status)) {
        throw new ValidationError(
          `Cannot submit ${validatedInput.requestType} request for booking in terminal status '${booking.status}'.`,
          { code: BOOKING_ERROR_CODES.INVALID_STATUS },
        );
      }

      let targetItem = null;
      if (validatedInput.bookingServiceItemId !== null) {
        targetItem = await models.BookingServiceItem.findByPk(validatedInput.bookingServiceItemId, {
          transaction: t,
          lock: t?.LOCK?.UPDATE,
        });
        if (!targetItem || Number(targetItem.bookingId) !== parsedBookingId) {
          throw new NotFoundError('Booking service item not found.', {
            code: BOOKING_ERROR_CODES.NOT_FOUND,
          });
        }
        if (TERMINAL_ITEM_STATUSES.has(targetItem.serviceStatus)) {
          throw new ValidationError(
            `Cannot submit ${validatedInput.requestType} request for service item in status '${targetItem.serviceStatus}'.`,
            { code: BOOKING_ERROR_CODES.INVALID_STATUS },
          );
        }
      }

      const existingRequests = await models.BookingChangeRequest.findAll({
        where: { bookingId: parsedBookingId },
        transaction: t,
      });

      // Idempotency check via idempotencyKey
      if (idempotencyKey) {
        const matched = existingRequests.find(
          (r) =>
            r.requestType === validatedInput.requestType &&
            Number(r.bookingServiceItemId || 0) === Number(validatedInput.bookingServiceItemId || 0) &&
            r.requestedChanges?._meta?.idempotencyKey === idempotencyKey,
        );
        if (matched) {
          return {
            alreadyRequested: true,
            changeRequest: matched,
            bookingStatus: booking.status,
          };
        }
      }

      // Duplicate / conflicting pending request check
      const pendingSameTarget = existingRequests.find(
        (r) =>
          r.status === 'pending' &&
          Number(r.bookingServiceItemId || 0) === Number(validatedInput.bookingServiceItemId || 0),
      );
      if (pendingSameTarget) {
        if (
          pendingSameTarget.requestType === validatedInput.requestType &&
          pendingSameTarget.reason === validatedInput.reason
        ) {
          return {
            alreadyRequested: true,
            changeRequest: pendingSameTarget,
            bookingStatus: booking.status,
          };
        }
        throw new ConflictError(
          `A pending ${pendingSameTarget.requestType} request already exists for this target.`,
          { code: BOOKING_ERROR_CODES.VALIDATION_ERROR },
        );
      }

      // If whole-booking cancellation is requested, block if any pending modification exists
      if (
        validatedInput.requestType === 'cancellation' &&
        validatedInput.bookingServiceItemId === null &&
        existingRequests.some((r) => r.status === 'pending' && r.requestType === 'modification')
      ) {
        throw new ConflictError(
          'Cannot submit a whole-booking cancellation while a modification request is pending.',
          { code: BOOKING_ERROR_CODES.VALIDATION_ERROR },
        );
      }

      const targetBookingStatus =
        validatedInput.requestType === 'modification'
          ? 'modification_requested'
          : 'cancellation_requested';

      const prevBookingStatus = booking.status;
      if (prevBookingStatus !== targetBookingStatus) {
        validateBookingStatusTransition(prevBookingStatus, targetBookingStatus);
      }

      const prevItemStatus = targetItem ? targetItem.serviceStatus : null;
      if (targetItem) {
        validateServiceItemTransition(prevItemStatus, targetBookingStatus);
      }

      const meta = {
        previousBookingStatus: prevBookingStatus,
        ...(prevItemStatus ? { previousServiceItemStatus: prevItemStatus } : {}),
        ...(idempotencyKey ? { idempotencyKey } : {}),
      };

      const storedChanges = {
        ...(validatedInput.requestedChanges || {}),
        _meta: meta,
      };

      const changeRequest = await models.BookingChangeRequest.create(
        {
          bookingId: booking.id,
          bookingServiceItemId: targetItem ? targetItem.id : null,
          requestType: validatedInput.requestType,
          status: 'pending',
          requestedByUserId: actorUserId,
          reason: validatedInput.reason,
          requestedChanges: storedChanges,
        },
        { transaction: t },
      );

      if (targetItem) {
        await models.BookingServiceItem.update(
          { serviceStatus: targetBookingStatus },
          { where: { id: targetItem.id, serviceStatus: prevItemStatus }, transaction: t },
        );
      }

      if (prevBookingStatus !== targetBookingStatus) {
        const [affected] = await models.Booking.update(
          { status: targetBookingStatus },
          { where: { id: booking.id, status: prevBookingStatus }, transaction: t },
        );
        if (affected === 0) {
          throw new ConflictError('Booking status changed concurrently.', {
            code: BOOKING_ERROR_CODES.INVALID_STATUS,
          });
        }
      }

      if (models.BookingStatusHistory) {
        await models.BookingStatusHistory.create(
          {
            bookingId: booking.id,
            bookingServiceItemId: targetItem ? targetItem.id : null,
            fromStatus: prevBookingStatus,
            toStatus: targetBookingStatus,
            changedByUserId: actorUserId,
            actorRole: 'traveller',
            action:
              validatedInput.requestType === 'modification'
                ? 'booking_modification_requested'
                : 'booking_cancellation_requested',
            source: 'traveller_change_request',
            reason: validatedInput.reason,
            metadata: {
              changeRequestId: changeRequest.id,
              requestType: validatedInput.requestType,
              bookingServiceItemId: targetItem ? targetItem.id : null,
            },
          },
          { transaction: t },
        );
      }

      return {
        alreadyRequested: false,
        changeRequest,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        partnerId: targetItem ? targetItem.partnerId : booking.partnerId,
        customerId: booking.customerId,
        bookingStatus: targetBookingStatus,
      };
    },
    { sequelize: models?.sequelize },
  );

  if (!outcome.alreadyRequested) {
    const ev =
      validatedInput.requestType === 'modification'
        ? NOTIFICATION_EVENTS.BOOKING_MODIFICATION_REQUESTED
        : NOTIFICATION_EVENTS.BOOKING_CANCELLATION_REQUESTED;
    emitEventsSafely([
      {
        event: ev,
        payload: {
          changeRequestId: outcome.changeRequest.id,
          bookingId: outcome.bookingId,
          bookingReference: outcome.bookingReference,
          bookingServiceItemId: outcome.changeRequest.bookingServiceItemId || null,
          partnerId: outcome.partnerId,
          customerId: outcome.customerId,
        },
      },
    ]);
  }

  return {
    alreadyRequested: outcome.alreadyRequested,
    bookingStatus: outcome.bookingStatus,
    changeRequest: sanitizeChangeRequestDto(outcome.changeRequest),
  };
}

export async function createBookingModificationRequest(bookingId, userId, payload, opts = {}) {
  const valid = validateCreateModificationRequestInput(payload);
  return createTravellerChangeRequest(bookingId, userId, valid, opts);
}

export async function createBookingCancellationRequest(bookingId, userId, payload, opts = {}) {
  const valid = validateCreateCancellationRequestInput(payload);
  return createTravellerChangeRequest(bookingId, userId, valid, opts);
}

export async function listTravellerBookingChangeRequests(
  bookingId,
  userId,
  { role = null, modelsProvider = initModels } = {},
) {
  const actorUserId = assertRole(userId, role, 'traveller', 'Traveller role required.');
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const models = modelsProvider();

  const booking = await models.Booking.findByPk(parsedBookingId);
  if (!booking || !booking.customerId || Number(booking.customerId) !== actorUserId) {
    throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
  }

  const rows = await models.BookingChangeRequest.findAll({
    where: { bookingId: parsedBookingId },
    order: [['createdAt', 'DESC']],
  });
  return rows.map(sanitizeChangeRequestDto);
}

export async function getTravellerBookingChangeRequest(
  bookingId,
  changeRequestId,
  userId,
  { role = null, modelsProvider = initModels } = {},
) {
  const actorUserId = assertRole(userId, role, 'traveller', 'Traveller role required.');
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const parsedCrId = assertPositiveInt(changeRequestId, 'changeRequestId');
  const models = modelsProvider();

  const booking = await models.Booking.findByPk(parsedBookingId);
  if (!booking || !booking.customerId || Number(booking.customerId) !== actorUserId) {
    throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
  }

  const cr = await models.BookingChangeRequest.findByPk(parsedCrId);
  if (!cr || Number(cr.bookingId) !== parsedBookingId) {
    throw new NotFoundError('Booking change request not found.', {
      code: BOOKING_ERROR_CODES.NOT_FOUND,
    });
  }
  return sanitizeChangeRequestDto(cr);
}

async function applyDecision({
  changeRequestId,
  bookingIdConstraint = null,
  actorUserId,
  actorRole,
  decision,
  responseNotes = null,
  partnerAgencyId = null,
  modelsProvider = initModels,
}) {
  const parsedCrId = assertPositiveInt(changeRequestId, 'changeRequestId');
  const models = modelsProvider();

  const outcome = await withTransaction(
    async (t) => {
      const cr = await models.BookingChangeRequest.findByPk(parsedCrId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (!cr) {
        throw new NotFoundError('Booking change request not found.', {
          code: BOOKING_ERROR_CODES.NOT_FOUND,
        });
      }
      if (bookingIdConstraint !== null && Number(cr.bookingId) !== Number(bookingIdConstraint)) {
        throw new NotFoundError('Booking change request not found.', {
          code: BOOKING_ERROR_CODES.NOT_FOUND,
        });
      }

      const booking = await models.Booking.findByPk(cr.bookingId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (!booking) {
        throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
      }

      let targetItem = null;
      if (cr.bookingServiceItemId) {
        targetItem = await models.BookingServiceItem.findByPk(cr.bookingServiceItemId, {
          transaction: t,
          lock: t?.LOCK?.UPDATE,
        });
      }

      // Role-specific ownership validation
      if (actorRole === 'traveller') {
        if (!booking.customerId || Number(booking.customerId) !== actorUserId) {
          throw new NotFoundError('Booking change request not found.', {
            code: BOOKING_ERROR_CODES.NOT_FOUND,
          });
        }
        if (decision !== 'withdrawn') {
          throw new ForbiddenError('Travellers can only withdraw their own change requests.', {
            code: BOOKING_ERROR_CODES.UNAUTHORIZED,
          });
        }
      } else if (actorRole === 'agency') {
        if (!targetItem) {
          // Whole-booking requests require partner ownership of the booking AND all items
          const allItems = await models.BookingServiceItem.findAll({
            where: { bookingId: booking.id },
            transaction: t,
          });
          const ownsAll =
            Number(booking.partnerId) === Number(partnerAgencyId) &&
            allItems.every((it) => Number(it.partnerId) === Number(partnerAgencyId));
          if (!ownsAll) {
            throw new ForbiddenError(
              'Whole-booking multi-partner change requests require admin decision.',
              { code: BOOKING_ERROR_CODES.UNAUTHORIZED },
            );
          }
        } else if (Number(targetItem.partnerId) !== Number(partnerAgencyId)) {
          throw new NotFoundError('Booking change request not found.', {
            code: BOOKING_ERROR_CODES.NOT_FOUND,
          });
        }
        if (!['approved', 'declined'].includes(decision)) {
          throw new ValidationError('Partner decision must be approved or declined.', {
            code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
          });
        }
      }

      // Idempotent fast-path if already in exact target decision status
      if (cr.status === decision) {
        return {
          alreadyDecided: true,
          changeRequest: cr,
          bookingStatus: booking.status,
        };
      }

      validateChangeRequestTransition(cr.status, decision);

      if (TERMINAL_BOOKING_STATUSES.has(booking.status)) {
        throw new ValidationError(
          `Cannot decide change request while booking is in terminal status '${booking.status}'.`,
          { code: BOOKING_ERROR_CODES.INVALID_STATUS },
        );
      }

      const now = new Date();
      const [affectedCr] = await models.BookingChangeRequest.update(
        {
          status: decision,
          respondedByUserId: actorUserId,
          responseNotes,
          respondedAt: now,
        },
        { where: { id: cr.id, status: 'pending' }, transaction: t },
      );
      if (affectedCr === 0) {
        throw new ConflictError('Change request status changed concurrently.', {
          code: BOOKING_ERROR_CODES.INVALID_STATUS,
        });
      }

      // Update service item and booking statuses consistently
      const meta = cr.requestedChanges?._meta || {};
      const allItems = await models.BookingServiceItem.findAll({
        where: { bookingId: booking.id },
        transaction: t,
      });

      if (targetItem) {
        const nextItemStatus =
          decision === 'approved' && cr.requestType === 'cancellation'
            ? 'cancelled'
            : meta.previousServiceItemStatus || 'confirmed';
        if (targetItem.serviceStatus !== nextItemStatus) {
          validateServiceItemTransition(targetItem.serviceStatus, nextItemStatus);
          await models.BookingServiceItem.update(
            {
              serviceStatus: nextItemStatus,
              ...(nextItemStatus === 'cancelled' ? { cancelledAt: now } : {}),
            },
            { where: { id: targetItem.id, serviceStatus: targetItem.serviceStatus }, transaction: t },
          );
          targetItem.serviceStatus = nextItemStatus;
        }
      } else if (decision === 'approved' && cr.requestType === 'cancellation') {
        for (const item of allItems) {
          if (!TERMINAL_ITEM_STATUSES.has(item.serviceStatus)) {
            await models.BookingServiceItem.update(
              { serviceStatus: 'cancelled', cancelledAt: now },
              { where: { id: item.id, serviceStatus: item.serviceStatus }, transaction: t },
            );
            item.serviceStatus = 'cancelled';
          }
        }
      }

      const remainingPending = (
        await models.BookingChangeRequest.findAll({
          where: { bookingId: booking.id },
          transaction: t,
        })
      ).filter((r) => r.status === 'pending' && Number(r.id) !== cr.id);

      let nextBookingStatus = booking.status;
      if (decision === 'approved' && cr.requestType === 'cancellation' && !targetItem) {
        nextBookingStatus = 'cancelled';
      } else if (decision === 'approved' && cr.requestType === 'cancellation' && targetItem) {
        const allCancelled = allItems.every((it) => it.serviceStatus === 'cancelled');
        nextBookingStatus = allCancelled
          ? 'cancelled'
          : restoreBookingStatusFromItems(allItems, null);
      } else if (remainingPending.length === 0) {
        nextBookingStatus = restoreBookingStatusFromItems(allItems, meta.previousBookingStatus);
      }

      // Apply structured operational changes for approved modification requests (pricing & commission unchanged)
      let appliedAuditDiff = null;
      if (decision === 'approved' && cr.requestType === 'modification') {
        const rawChanges =
          cr.requestedChanges && typeof cr.requestedChanges === 'object'
            ? { ...cr.requestedChanges }
            : {};
        delete rawChanges._meta;

        const beforeValues = {};
        const afterValues = {};

        const validateIsoDate = (val, label) => {
          const d = new Date(val);
          if (!val || Number.isNaN(d.getTime())) {
            throw new ValidationError(`Invalid modification ${label} date.`, {
              code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
            });
          }
          return String(val).slice(0, 10);
        };

        if (rawChanges.startDate !== undefined && rawChanges.endDate !== undefined) {
          const s = validateIsoDate(rawChanges.startDate, 'startDate');
          const e = validateIsoDate(rawChanges.endDate, 'endDate');
          if (s > e) {
            throw new ValidationError('Modification startDate cannot be after endDate.', {
              code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
            });
          }
        }

        if (targetItem) {
          const itemUpdates = {};
          if (rawChanges.startDate !== undefined) {
            const nextStart = validateIsoDate(rawChanges.startDate, 'startDate');
            beforeValues.startDate = targetItem.startDate || null;
            afterValues.startDate = nextStart;
            itemUpdates.startDate = nextStart;
          }
          if (rawChanges.endDate !== undefined) {
            const nextEnd = validateIsoDate(rawChanges.endDate, 'endDate');
            beforeValues.endDate = targetItem.endDate || null;
            afterValues.endDate = nextEnd;
            itemUpdates.endDate = nextEnd;
          }
          if (rawChanges.durationDays !== undefined) {
            const dur = Number(rawChanges.durationDays);
            if (!Number.isInteger(dur) || dur < 1) {
              throw new ValidationError('Modification durationDays must be a positive integer.', {
                code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
              });
            }
            beforeValues.durationDays = targetItem.durationDays ?? null;
            afterValues.durationDays = dur;
            itemUpdates.durationDays = dur;
          }
          if (rawChanges.passengerCount !== undefined) {
            const pax = Number(rawChanges.passengerCount);
            if (!Number.isInteger(pax) || pax < 1) {
              throw new ValidationError('Modification passengerCount must be a positive integer.', {
                code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
              });
            }
            beforeValues.passengerCount = targetItem.passengerCount ?? null;
            afterValues.passengerCount = pax;
            itemUpdates.passengerCount = pax;
          }
          if (rawChanges.destinationCity !== undefined) {
            const city = String(rawChanges.destinationCity || '').trim();
            if (!city) {
              throw new ValidationError('Modification destinationCity cannot be empty.', {
                code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
              });
            }
            beforeValues.destinationCity = targetItem.destinationCity || null;
            afterValues.destinationCity = city;
            itemUpdates.destinationCity = city;
          }
          if (
            rawChanges.notes !== undefined ||
            rawChanges.specialRequests !== undefined ||
            rawChanges.serviceDetails !== undefined
          ) {
            const prevSnap =
              targetItem.serviceSnapshot && typeof targetItem.serviceSnapshot === 'object'
                ? { ...targetItem.serviceSnapshot }
                : {};
            beforeValues.serviceSnapshot = prevSnap;
            const nextSnap = {
              ...prevSnap,
              ...(rawChanges.notes !== undefined ? { operationalNotes: rawChanges.notes } : {}),
              ...(rawChanges.specialRequests !== undefined
                ? { specialRequests: rawChanges.specialRequests }
                : {}),
              ...(rawChanges.serviceDetails !== undefined
                ? { serviceDetails: rawChanges.serviceDetails }
                : {}),
            };
            afterValues.serviceSnapshot = nextSnap;
            itemUpdates.serviceSnapshot = nextSnap;
          }
          if (Object.keys(itemUpdates).length > 0) {
            await models.BookingServiceItem.update(itemUpdates, {
              where: { id: targetItem.id },
              transaction: t,
            });
          }
        } else {
          const bookingFieldUpdates = {};
          if (rawChanges.startDate !== undefined) {
            const nextStart = validateIsoDate(rawChanges.startDate, 'startDate');
            beforeValues.travelStartDate = booking.travelStartDate || null;
            afterValues.travelStartDate = nextStart;
            bookingFieldUpdates.travelStartDate = nextStart;
          }
          if (rawChanges.endDate !== undefined) {
            const nextEnd = validateIsoDate(rawChanges.endDate, 'endDate');
            beforeValues.travelEndDate = booking.travelEndDate || null;
            afterValues.travelEndDate = nextEnd;
            bookingFieldUpdates.travelEndDate = nextEnd;
          }
          if (rawChanges.destinationCity !== undefined) {
            const city = String(rawChanges.destinationCity || '').trim();
            if (!city) {
              throw new ValidationError('Modification destinationCity cannot be empty.', {
                code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
              });
            }
            beforeValues.destinationsSummary = booking.destinationsSummary || [];
            afterValues.destinationsSummary = [city];
            bookingFieldUpdates.destinationsSummary = [city];
          }
          if (Object.keys(bookingFieldUpdates).length > 0) {
            await models.Booking.update(bookingFieldUpdates, {
              where: { id: booking.id },
              transaction: t,
            });
          }
        }

        appliedAuditDiff = {
          beforeValues,
          afterValues,
          pricingUnchanged: true,
          commissionUnchanged: true,
        };
      }

      const prevBookingStatus = booking.status;
      if (nextBookingStatus !== prevBookingStatus) {
        validateBookingStatusTransition(prevBookingStatus, nextBookingStatus);
        const [affectedBooking] = await models.Booking.update(
          {
            status: nextBookingStatus,
            ...(nextBookingStatus === 'cancelled' ? { cancelledAt: now } : {}),
          },
          { where: { id: booking.id, status: prevBookingStatus }, transaction: t },
        );
        if (affectedBooking === 0) {
          throw new ConflictError('Booking status changed concurrently.', {
            code: BOOKING_ERROR_CODES.INVALID_STATUS,
          });
        }
      }

      // Synchronize commission on approved cancellation (never overwrite paid commission)
      if (
        decision === 'approved' &&
        cr.requestType === 'cancellation' &&
        typeof models.Commission?.findOne === 'function'
      ) {
        const commission = await models.Commission.findOne({
          where: { bookingId: booking.id },
          transaction: t,
        });
        if (commission) {
          if (nextBookingStatus === 'cancelled') {
            if (!['paid', 'cancelled'].includes(commission.status)) {
              const prevCommStatus = commission.status;
              await commission.update({ status: 'cancelled' }, { transaction: t });
              if (typeof models.CommissionStatusHistory?.create === 'function') {
                await models.CommissionStatusHistory.create(
                  {
                    commissionId: commission.id,
                    fromStatus: prevCommStatus,
                    toStatus: 'cancelled',
                    changedByUserId: actorUserId,
                    reason: 'Full booking cancellation approved',
                  },
                  { transaction: t },
                );
              }
            }
          } else if (targetItem) {
            // Partial service-item cancellation: preserve commission amount and flag for manual review
            const flagNote = `Manual review required: service item #${targetItem.id} cancelled.`;
            const nextNotes = commission.notes ? `${commission.notes}\n${flagNote}` : flagNote;
            await commission.update({ notes: nextNotes }, { transaction: t });
            if (typeof models.CommissionStatusHistory?.create === 'function') {
              await models.CommissionStatusHistory.create(
                {
                  commissionId: commission.id,
                  fromStatus: commission.status,
                  toStatus: commission.status,
                  changedByUserId: actorUserId,
                  reason: flagNote,
                },
                { transaction: t },
              );
            }
          }
        }
      }

      if (models.BookingStatusHistory) {
        await models.BookingStatusHistory.create(
          {
            bookingId: booking.id,
            bookingServiceItemId: targetItem ? targetItem.id : null,
            fromStatus: prevBookingStatus,
            toStatus: nextBookingStatus,
            changedByUserId: actorUserId,
            actorRole,
            action: `booking_change_request_${decision}`,
            source: `${actorRole}_change_request_decision`,
            reason: responseNotes || `Change request ${decision}`,
            metadata: {
              changeRequestId: cr.id,
              requestType: cr.requestType,
              decision,
              ...(appliedAuditDiff ? { modificationAudit: appliedAuditDiff } : {}),
            },
          },
          { transaction: t },
        );
      }

      const updatedCr = await models.BookingChangeRequest.findByPk(cr.id, { transaction: t });
      return {
        alreadyDecided: false,
        changeRequest: updatedCr,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        partnerId: targetItem ? targetItem.partnerId : booking.partnerId,
        customerId: booking.customerId,
        bookingStatus: nextBookingStatus,
      };
    },
    { sequelize: models?.sequelize },
  );

  if (!outcome.alreadyDecided) {
    let ev = NOTIFICATION_EVENTS.BOOKING_CHANGE_REQUEST_DECLINED;
    if (decision === 'approved') ev = NOTIFICATION_EVENTS.BOOKING_CHANGE_REQUEST_APPROVED;
    if (decision === 'withdrawn') ev = NOTIFICATION_EVENTS.BOOKING_CHANGE_REQUEST_WITHDRAWN;

    emitEventsSafely([
      {
        event: ev,
        payload: {
          changeRequestId: outcome.changeRequest.id,
          bookingId: outcome.bookingId,
          bookingReference: outcome.bookingReference,
          bookingServiceItemId: outcome.changeRequest.bookingServiceItemId || null,
          partnerId: outcome.partnerId,
          customerId: outcome.customerId,
          decision,
        },
      },
    ]);
  }

  return {
    alreadyDecided: outcome.alreadyDecided,
    bookingStatus: outcome.bookingStatus,
    changeRequest: sanitizeChangeRequestDto(outcome.changeRequest),
  };
}

export async function withdrawBookingChangeRequest(
  bookingId,
  changeRequestId,
  userId,
  { role = null, notes = null, modelsProvider = initModels } = {},
) {
  const actorUserId = assertRole(userId, role, 'traveller', 'Traveller role required.');
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const valid = validateChangeRequestDecisionInput({ responseNotes: notes });
  return applyDecision({
    changeRequestId,
    bookingIdConstraint: parsedBookingId,
    actorUserId,
    actorRole: 'traveller',
    decision: 'withdrawn',
    responseNotes: valid.responseNotes,
    modelsProvider,
  });
}

export async function listPartnerBookingChangeRequests(
  bookingId,
  partnerUserId,
  { role = null, modelsProvider = initModels } = {},
) {
  const actorUserId = assertRole(partnerUserId, role, 'agency', 'Agency partner role required.');
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const models = modelsProvider();

  const agency = await models.AgencyProfile.findOne({ where: { userId: actorUserId } });
  if (!agency) {
    throw new ForbiddenError('Partner profile not found.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
  }

  const booking = await models.Booking.findByPk(parsedBookingId);
  const partnerItems = await models.BookingServiceItem.findAll({
    where: { bookingId: parsedBookingId, partnerId: agency.id },
  });
  const isPrimaryPartner = Boolean(booking) && Number(booking.partnerId) === Number(agency.id);
  if (!booking || (!isPrimaryPartner && partnerItems.length === 0)) {
    throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
  }

  const partnerItemIds = new Set(partnerItems.map((it) => Number(it.id)));
  const requests = await models.BookingChangeRequest.findAll({
    where: { bookingId: parsedBookingId },
    order: [['createdAt', 'DESC']],
  });

  // Scope strictly: partner sees requests targeting their own service items,
  // or whole-booking requests when they are the booking's primary partner.
  const scoped = requests.filter(
    (cr) =>
      (cr.bookingServiceItemId && partnerItemIds.has(Number(cr.bookingServiceItemId))) ||
      (!cr.bookingServiceItemId && Number(booking.partnerId) === Number(agency.id)),
  );
  return scoped.map(sanitizeChangeRequestDto);
}

export async function respondToPartnerBookingChangeRequest(
  bookingId,
  changeRequestId,
  partnerUserId,
  { role = null, decision, responseNotes = null, modelsProvider = initModels } = {},
) {
  const actorUserId = assertRole(partnerUserId, role, 'agency', 'Agency partner role required.');
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  if (!['approved', 'declined'].includes(decision)) {
    throw new ValidationError("Partner decision must be 'approved' or 'declined'.", {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  const valid = validateChangeRequestDecisionInput(
    { responseNotes },
    { requireNotes: decision === 'declined' },
  );
  const models = modelsProvider();
  const agency = await models.AgencyProfile.findOne({ where: { userId: actorUserId } });
  if (!agency) {
    throw new ForbiddenError('Partner profile not found.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
  }

  return applyDecision({
    changeRequestId,
    bookingIdConstraint: parsedBookingId,
    actorUserId,
    actorRole: 'agency',
    decision,
    responseNotes: valid.responseNotes,
    partnerAgencyId: agency.id,
    modelsProvider,
  });
}

export async function listAdminBookingChangeRequests({
  role = null,
  status = null,
  requestType = null,
  bookingId = null,
  page = 1,
  pageSize = 20,
  modelsProvider = initModels,
} = {}) {
  if (role !== 'admin') {
    throw new ForbiddenError('Admin privileges required.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
  }
  const models = modelsProvider();
  const limit = Math.min(100, Math.max(1, parseInt(pageSize, 10) || 20));
  const currentPage = Math.max(1, parseInt(page, 10) || 1);
  const offset = (currentPage - 1) * limit;

  const where = {};
  if (status) where.status = status;
  if (requestType) where.requestType = requestType;
  if (bookingId) where.bookingId = assertPositiveInt(bookingId, 'bookingId');

  const { count, rows } = await models.BookingChangeRequest.findAndCountAll({
    where,
    order: [['createdAt', 'DESC']],
    limit,
    offset,
  });

  return {
    items: rows.map(sanitizeChangeRequestDto),
    pagination: {
      total: count,
      page: currentPage,
      pageSize: limit,
      totalPages: Math.ceil(count / limit),
    },
  };
}

export async function getAdminBookingChangeRequest(
  changeRequestId,
  { role = null, modelsProvider = initModels } = {},
) {
  if (role !== 'admin') {
    throw new ForbiddenError('Admin privileges required.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
  }
  const parsedCrId = assertPositiveInt(changeRequestId, 'changeRequestId');
  const models = modelsProvider();
  const cr = await models.BookingChangeRequest.findByPk(parsedCrId);
  if (!cr) {
    throw new NotFoundError('Booking change request not found.', {
      code: BOOKING_ERROR_CODES.NOT_FOUND,
    });
  }
  const booking = await models.Booking.findByPk(cr.bookingId);
  return {
    changeRequest: sanitizeChangeRequestDto(cr),
    booking: booking
      ? {
          id: booking.id,
          bookingReference: booking.bookingReference,
          status: booking.status,
          customerId: booking.customerId,
          partnerId: booking.partnerId,
        }
      : null,
  };
}

export async function approveBookingChangeRequest(
  changeRequestId,
  adminUserId,
  { role = null, responseNotes = null, modelsProvider = initModels } = {},
) {
  const actorUserId = assertRole(adminUserId, role, 'admin', 'Admin privileges required.');
  const valid = validateChangeRequestDecisionInput({ responseNotes });
  return applyDecision({
    changeRequestId,
    actorUserId,
    actorRole: 'admin',
    decision: 'approved',
    responseNotes: valid.responseNotes,
    modelsProvider,
  });
}

export async function declineBookingChangeRequest(
  changeRequestId,
  adminUserId,
  { role = null, responseNotes = null, modelsProvider = initModels } = {},
) {
  const actorUserId = assertRole(adminUserId, role, 'admin', 'Admin privileges required.');
  const valid = validateChangeRequestDecisionInput({ responseNotes }, { requireNotes: true });
  return applyDecision({
    changeRequestId,
    actorUserId,
    actorRole: 'admin',
    decision: 'declined',
    responseNotes: valid.responseNotes,
    modelsProvider,
  });
}
