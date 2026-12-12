/**
 * Booking Payments & Reconciliation Service (Phase B7.5).
 *
 * Provides role-scoped payment visibility, validated pending payment ledger
 * creation, and atomic payment reconciliation against Booking totals.
 *
 * NOTE: Online payment gateway checkout/webhooks are NOT integrated in this phase.
 * All payment records represent verified/pending manual ledger entries.
 */
import crypto from 'node:crypto';
import { initModels } from '../../db/models/index.js';
import { withTransaction } from '../../db/transaction.js';
import {
  PAYMENT_METHODS,
  PAYMENT_STATUSES,
  PAYMENT_STATUS_TRANSITIONS,
  PAYMENT_TYPES,
} from '../../db/models/BookingPayment.js';
import {
  AuthError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../../utils/errors.js';
import { BOOKING_ERROR_CODES } from './booking.constants.js';
import { emitNotificationEvent, NOTIFICATION_EVENTS } from '../notifications/notification-events.js';

function generatePaymentReference() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `PAY-${dateStr}-${rand}`;
}

function assertPositiveInt(value, label) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1) {
    throw new ValidationError(`Invalid ${label}.`, {
      code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
    });
  }
  return num;
}

function assertAuthenticated(userId, role) {
  const numericUserId = Number(userId);
  if (!Number.isInteger(numericUserId) || numericUserId < 1) {
    throw new AuthError('Authentication required.', {
      statusCode: 401,
      code: 'AUTH_UNAUTHORIZED',
    });
  }
  if (!['traveller', 'agency', 'admin'].includes(role)) {
    throw new ForbiddenError('Unauthorized role.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
  }
  return numericUserId;
}

function sanitizePaymentDto(payment) {
  const plain = typeof payment?.toJSON === 'function' ? payment.toJSON() : { ...payment };
  return {
    id: plain.id,
    bookingId: plain.bookingId,
    paymentReference: plain.paymentReference,
    amount: Number(plain.amount ?? 0),
    currency: plain.currency,
    paymentType: plain.paymentType,
    paymentMethod: plain.paymentMethod,
    paymentDate: plain.paymentDate || null,
    status: plain.status,
    reconciled: Boolean(plain.reconciled),
    reconciledAt: plain.reconciledAt || null,
    notes: plain.notes || null,
    createdAt: plain.createdAt || null,
  };
}

function computePaymentSummary(booking, allPayments) {
  let totalGrossPaid = 0.0;
  let totalRefunded = 0.0;
  let totalPending = 0.0;

  for (const p of allPayments) {
    const amt = Number(p.amount ?? 0);
    if (p.status === 'completed') {
      if (p.paymentType === 'refund') totalRefunded += amt;
      else totalGrossPaid += amt;
    } else if (p.status === 'pending' && p.paymentType !== 'refund') {
      totalPending += amt;
    }
  }

  totalGrossPaid = Math.round(totalGrossPaid * 100) / 100;
  totalRefunded = Math.round(totalRefunded * 100) / 100;
  totalPending = Math.round(totalPending * 100) / 100;
  const netPaid = Math.max(0, Math.round((totalGrossPaid - totalRefunded) * 100) / 100);
  const totalAmount = Math.round(Number(booking.totalAmount ?? 0) * 100) / 100;
  const outstandingBalance = Math.max(0, Math.round((totalAmount - netPaid) * 100) / 100);

  let paymentStatus = 'unpaid';
  if (netPaid >= totalAmount && totalAmount > 0) {
    paymentStatus = 'paid';
  } else if (netPaid > 0) {
    paymentStatus = 'partially_paid';
  } else if (totalRefunded > 0) {
    paymentStatus = 'refunded';
  }

  return {
    totalAmount,
    currency: booking.currency || 'USD',
    totalGrossPaid,
    totalPaid: netPaid,
    totalRefunded,
    totalPending,
    outstandingBalance,
    paymentStatus,
    onlineGatewayIntegrated: false,
  };
}

async function authorizeBookingPaymentAccess(models, booking, actorUserId, role, { transaction = null } = {}) {
  if (role === 'admin') return;
  if (role === 'traveller') {
    if (!booking.customerId || Number(booking.customerId) !== actorUserId) {
      throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
    }
    return;
  }
  if (role === 'agency') {
    const agency = await models.AgencyProfile.findOne({
      where: { userId: actorUserId },
      transaction,
    });
    if (!agency) {
      throw new ForbiddenError('Partner profile not found.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
    }
    const items = models.BookingServiceItem
      ? await models.BookingServiceItem.findAll({
          where: { bookingId: booking.id, partnerId: agency.id },
          transaction,
        })
      : [];
    if (Number(booking.partnerId) !== Number(agency.id) && items.length === 0) {
      throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
    }
    return;
  }
  throw new ForbiddenError('Unauthorized.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
}

export async function getBookingPaymentsSummary(
  bookingId,
  actorUserId,
  { role = null, modelsProvider = initModels } = {},
) {
  const userId = assertAuthenticated(actorUserId, role);
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const models = modelsProvider();

  const booking = await models.Booking.findByPk(parsedBookingId);
  if (!booking) {
    throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
  }
  await authorizeBookingPaymentAccess(models, booking, userId, role);

  const payments = await models.BookingPayment.findAll({
    where: { bookingId: parsedBookingId },
    order: [['createdAt', 'DESC']],
  });

  return {
    bookingId: booking.id,
    bookingReference: booking.bookingReference,
    summary: computePaymentSummary(booking, payments),
    payments: payments.map(sanitizePaymentDto),
  };
}

export async function createPendingBookingPayment(
  bookingId,
  actorUserId,
  payload,
  { role = null, idempotencyKey = null, modelsProvider = initModels } = {},
) {
  const userId = assertAuthenticated(actorUserId, role);
  if (!['admin', 'agency'].includes(role)) {
    throw new ForbiddenError('Only administrators or assigned partners can create pending payment records.', {
      code: BOOKING_ERROR_CODES.UNAUTHORIZED,
    });
  }
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  if (!payload || typeof payload !== 'object') {
    throw new ValidationError('Payment payload must be an object.', {
      code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
    });
  }

  const amount = Math.round(Number(payload.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ValidationError('Payment amount must be greater than zero.', {
      code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
    });
  }

  const paymentType = payload.paymentType || 'deposit';
  if (!PAYMENT_TYPES.includes(paymentType) || paymentType === 'refund') {
    throw new ValidationError('Invalid paymentType for pending payment.', {
      code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
    });
  }

  const paymentMethod = payload.paymentMethod || 'bank_transfer';
  if (!PAYMENT_METHODS.includes(paymentMethod)) {
    throw new ValidationError(`Invalid paymentMethod. Allowed: ${PAYMENT_METHODS.join(', ')}`, {
      code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
    });
  }

  const models = modelsProvider();

  const outcome = await withTransaction(
    async (t) => {
      const booking = await models.Booking.findByPk(parsedBookingId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (!booking) {
        throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
      }
      await authorizeBookingPaymentAccess(models, booking, userId, role, { transaction: t });

      if (['rejected', 'cancelled'].includes(booking.status)) {
        throw new ValidationError(`Cannot record payment for booking in status '${booking.status}'.`, {
          code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
        });
      }

      const requestedCurrency = String(payload.currency || booking.currency || 'USD')
        .toUpperCase()
        .trim();
      if (requestedCurrency !== String(booking.currency || 'USD').toUpperCase()) {
        throw new ValidationError(
          `Payment currency '${requestedCurrency}' must match booking currency '${booking.currency}'.`,
          { code: BOOKING_ERROR_CODES.PAYMENT_ERROR },
        );
      }

      const existingPayments = await models.BookingPayment.findAll({
        where: { bookingId: booking.id },
        transaction: t,
      });

      if (idempotencyKey) {
        const dupByIdem = existingPayments.find(
          (p) => p.metadata?.idempotencyKey === idempotencyKey,
        );
        if (dupByIdem) {
          const samePayload =
            Number(dupByIdem.amount) === amount &&
            String(dupByIdem.currency || '').toUpperCase() === requestedCurrency &&
            dupByIdem.paymentType === paymentType &&
            dupByIdem.paymentMethod === paymentMethod;
          if (!samePayload) {
            throw new ConflictError(
              `Idempotency key '${idempotencyKey}' was already used with a different payment payload.`,
              { code: BOOKING_ERROR_CODES.PAYMENT_ERROR },
            );
          }
          return {
            alreadyCreated: true,
            payment: dupByIdem,
            summary: computePaymentSummary(booking, existingPayments),
          };
        }
      }

      const ref = payload.paymentReference ? String(payload.paymentReference).trim() : generatePaymentReference();
      const dupRef = await models.BookingPayment.findOne({
        where: { paymentReference: ref },
        transaction: t,
      });
      if (dupRef) {
        if (
          Number(dupRef.bookingId) === booking.id &&
          Number(dupRef.amount) === amount &&
          dupRef.paymentType === paymentType &&
          dupRef.paymentMethod === paymentMethod &&
          String(dupRef.currency || '').toUpperCase() === requestedCurrency
        ) {
          return {
            alreadyCreated: true,
            payment: dupRef,
            summary: computePaymentSummary(booking, existingPayments),
          };
        }
        throw new ConflictError(`Payment reference '${ref}' already exists.`, {
          code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
        });
      }

      const currentSummary = computePaymentSummary(booking, existingPayments);
      const availableForPending = Math.max(
        0,
        Math.round((currentSummary.outstandingBalance - currentSummary.totalPending) * 100) / 100,
      );
      if (amount > availableForPending) {
        throw new ValidationError(
          `Payment amount (${amount}) exceeds available balance after pending payments (${availableForPending}).`,
          { code: BOOKING_ERROR_CODES.PAYMENT_ERROR },
        );
      }

      // Server always sets status: 'pending' and reconciled: false
      const payment = await models.BookingPayment.create(
        {
          bookingId: booking.id,
          paymentReference: ref,
          amount,
          currency: requestedCurrency,
          paymentType,
          paymentMethod,
          paymentDate: new Date(),
          status: 'pending',
          recordedByUserId: userId,
          reconciled: false,
          notes: typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 2000) : null,
          metadata: idempotencyKey ? { idempotencyKey } : null,
        },
        { transaction: t },
      );

      if (models.BookingStatusHistory) {
        await models.BookingStatusHistory.create(
          {
            bookingId: booking.id,
            bookingServiceItemId: null,
            fromStatus: booking.status,
            toStatus: booking.status,
            changedByUserId: userId,
            actorRole: role,
            action: 'payment_pending_recorded',
            source: 'payment_ledger',
            reason: `Pending ${paymentType} payment recorded (${payment.paymentReference})`,
            metadata: { paymentId: payment.id, amount, currency: requestedCurrency },
          },
          { transaction: t },
        );
      }

      return {
        alreadyCreated: false,
        payment,
        summary: computePaymentSummary(booking, [...existingPayments, payment]),
      };
    },
    { sequelize: models?.sequelize },
  );

  return {
    alreadyCreated: outcome.alreadyCreated,
    payment: sanitizePaymentDto(outcome.payment),
    summary: outcome.summary,
  };
}

export async function reconcileBookingPayment(
  bookingId,
  paymentId,
  actorUserId,
  { role = null, targetStatus, notes = null, modelsProvider = initModels } = {},
) {
  const userId = assertAuthenticated(actorUserId, role);
  if (!['admin', 'agency'].includes(role)) {
    throw new ForbiddenError('Only administrators or assigned partners can reconcile payments.', {
      code: BOOKING_ERROR_CODES.UNAUTHORIZED,
    });
  }
  const parsedBookingId = assertPositiveInt(bookingId, 'bookingId');
  const parsedPaymentId = assertPositiveInt(paymentId, 'paymentId');

  if (!PAYMENT_STATUSES.includes(targetStatus)) {
    throw new ValidationError(`Invalid payment status: ${targetStatus}`, {
      code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
    });
  }

  const models = modelsProvider();

  const outcome = await withTransaction(
    async (t) => {
      const booking = await models.Booking.findByPk(parsedBookingId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (!booking) {
        throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
      }
      await authorizeBookingPaymentAccess(models, booking, userId, role, { transaction: t });

      const payment = await models.BookingPayment.findByPk(parsedPaymentId, {
        transaction: t,
        lock: t?.LOCK?.UPDATE,
      });
      if (!payment || Number(payment.bookingId) !== parsedBookingId) {
        throw new NotFoundError('Booking payment not found.', {
          code: BOOKING_ERROR_CODES.NOT_FOUND,
        });
      }

      if (payment.status === targetStatus) {
        const allPayments = await models.BookingPayment.findAll({
          where: { bookingId: booking.id },
          transaction: t,
        });
        return {
          alreadyReconciled: true,
          payment,
          summary: computePaymentSummary(booking, allPayments),
        };
      }

      const allowed = PAYMENT_STATUS_TRANSITIONS[payment.status] || [];
      if (!allowed.includes(targetStatus)) {
        throw new ValidationError(
          `Cannot transition payment from '${payment.status}' to '${targetStatus}'.`,
          { code: BOOKING_ERROR_CODES.PAYMENT_ERROR },
        );
      }

      if (targetStatus === 'completed') {
        if (['rejected', 'cancelled'].includes(booking.status)) {
          throw new ValidationError(`Cannot complete payment for a ${booking.status} booking.`, {
            code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
          });
        }
        const prePayments = await models.BookingPayment.findAll({
          where: { bookingId: booking.id },
          transaction: t,
        });
        const preSummary = computePaymentSummary(booking, prePayments);
        const projectedPaid = Math.round((preSummary.totalPaid + Number(payment.amount)) * 100) / 100;
        const bookingTotal = Math.round(Number(booking.totalAmount || 0) * 100) / 100;
        if (projectedPaid > bookingTotal) {
          throw new ValidationError(
            `Completing payment (${payment.amount}) would exceed booking total (${bookingTotal}).`,
            { code: BOOKING_ERROR_CODES.PAYMENT_ERROR },
          );
        }
      }

      const now = new Date();
      const prevStatus = payment.status;
      const isCompleted = targetStatus === 'completed';

      const [affected] = await models.BookingPayment.update(
        {
          status: targetStatus,
          reconciled: isCompleted,
          reconciledByUserId: userId,
          reconciledAt: now,
          ...(typeof notes === 'string' && notes.trim()
            ? { notes: notes.trim().slice(0, 2000) }
            : {}),
        },
        { where: { id: payment.id, status: prevStatus }, transaction: t },
      );
      if (affected === 0) {
        const reloaded = await models.BookingPayment.findByPk(payment.id, { transaction: t });
        if (reloaded && reloaded.status === targetStatus) {
          const allPayments = await models.BookingPayment.findAll({
            where: { bookingId: booking.id },
            transaction: t,
          });
          return {
            alreadyReconciled: true,
            payment: reloaded,
            summary: computePaymentSummary(booking, allPayments),
          };
        }
        throw new ConflictError('Payment status changed concurrently.', {
          code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
        });
      }

      const allPayments = await models.BookingPayment.findAll({
        where: { bookingId: booking.id },
        transaction: t,
      });
      const summary = computePaymentSummary(booking, allPayments);

      if (models.BookingStatusHistory) {
        await models.BookingStatusHistory.create(
          {
            bookingId: booking.id,
            bookingServiceItemId: null,
            fromStatus: booking.status,
            toStatus: booking.status,
            changedByUserId: userId,
            actorRole: role,
            action: isCompleted ? 'payment_reconciled' : 'payment_failed',
            source: 'payment_reconciliation',
            reason:
              (typeof notes === 'string' && notes.trim()) ||
              `Payment ${payment.paymentReference} transitioned from ${prevStatus} to ${targetStatus}`,
            metadata: {
              paymentId: payment.id,
              previousPaymentStatus: prevStatus,
              newPaymentStatus: targetStatus,
              amount: Number(payment.amount),
            },
          },
          { transaction: t },
        );
      }

      const updatedPayment = await models.BookingPayment.findByPk(payment.id, { transaction: t });
      return {
        alreadyReconciled: false,
        payment: updatedPayment,
        summary,
        bookingReference: booking.bookingReference,
        customerId: booking.customerId,
      };
    },
    { sequelize: models?.sequelize },
  );

  if (!outcome.alreadyReconciled) {
    try {
      emitNotificationEvent(NOTIFICATION_EVENTS.BOOKING_PAYMENT_RECONCILED, {
        bookingId: parsedBookingId,
        bookingReference: outcome.bookingReference,
        paymentId: outcome.payment.id,
        paymentReference: outcome.payment.paymentReference,
        status: outcome.payment.status,
        amount: Number(outcome.payment.amount),
        currency: outcome.payment.currency,
        customerId: outcome.customerId,
      });
    } catch (err) {
      console.error('[BookingPaymentsService] Post-commit event dispatch failed:', err?.message || err);
    }
  }

  return {
    alreadyReconciled: outcome.alreadyReconciled,
    payment: sanitizePaymentDto(outcome.payment),
    summary: outcome.summary,
  };
}
