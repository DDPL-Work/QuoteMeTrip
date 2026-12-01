import { initModels } from '../../db/models/index.js';
import { withTransaction } from '../../db/transaction.js';
import { NotFoundError, ForbiddenError, ValidationError } from '../../utils/errors.js';
import {
  BOOKING_STATUSES,
  BOOKING_TRANSITIONS,
  BOOKING_ERROR_CODES,
} from './booking.constants.js';
import {
  validateBookingStatusTransition,
  validatePartnerRejection,
  validatePaymentPayload,
} from './booking.validation.js';
import { emitNotificationEvent, NOTIFICATION_EVENTS } from '../notifications/notification-events.js';

function generateBookingReference() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `BK-${dateStr}-${rand}`;
}

function generatePaymentReference() {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `PAY-${dateStr}-${rand}`;
}

export async function initiateBookingFromQuotation(quotationId, initiatingUserId, { role = null } = {}) {
  const models = initModels();

  return withTransaction(async (t) => {
    // 1. Fetch quotation with items and associations
    const quotation = await models.Quotation.findByPk(quotationId, {
      include: [
        { model: models.QuotationItem, as: 'items' },
        { model: models.AgencyProfile, as: 'agency' },
      ],
      transaction: t,
      lock: t.LOCK.UPDATE,
    });

    if (!quotation) {
      throw new NotFoundError('Quotation not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
    }

    // Must be accepted
    if (!['accepted', 'accepted_by_customer'].includes(quotation.status)) {
      throw new ValidationError('Only an accepted quotation can initiate booking handoff.', {
        code: BOOKING_ERROR_CODES.INVALID_QUOTATION,
      });
    }

    // 2. Check if a booking already exists for this quotation (Idempotency)
    const existing = await models.Booking.findOne({
      where: { quotationId: quotation.id },
      include: [
        { model: models.BookingPayment, as: 'payments' },
        { model: models.BookingStatusHistory, as: 'statusHistories' },
        { model: models.Commission, as: 'commission' },
      ],
      transaction: t,
    });
    if (existing) {
      return existing;
    }

    // 3. Resolve customer and request details
    let customerId = null;
    let quoteRequest = null;
    let travelRequest = null;
    let servicesSummary = [];
    let destinationsSummary = [];
    let travelStartDate = null;
    let travelEndDate = null;

    if (quotation.quoteRequestId) {
      quoteRequest = await models.QuoteRequest.findByPk(quotation.quoteRequestId, {
        include: [
          { model: models.QuoteRequestService, as: 'services' },
          { model: models.QuoteDestination, as: 'destinations' },
        ],
        transaction: t,
      });
      if (quoteRequest) {
        customerId = quoteRequest.userId;
        servicesSummary = (quoteRequest.services || []).map((s) => s.serviceCode || s.name || s.id);
        destinationsSummary = (quoteRequest.destinations || []).map((d) => d.city || d.cityName || d.country);
        travelStartDate = quoteRequest.startDate || null;
        travelEndDate = quoteRequest.endDate || null;
      }
    } else if (quotation.travelRequestId) {
      travelRequest = await models.TravelRequest.findByPk(quotation.travelRequestId, {
        include: [{ model: models.Route, as: 'route' }],
        transaction: t,
      });
      if (travelRequest) {
        customerId = travelRequest.travellerId;
        servicesSummary = [travelRequest.packageType || 'custom'];
        travelStartDate = travelRequest.startDate || null;
      }
    }

    // Default customerId fallback
    if (!customerId) {
      customerId = initiatingUserId;
    }

    // If non-admin traveller initiating, verify they own the request
    if (role === 'traveller' && customerId !== Number(initiatingUserId)) {
      throw new ForbiddenError('You can only initiate bookings for your own accepted requests.', {
        code: BOOKING_ERROR_CODES.UNAUTHORIZED,
      });
    }

    const totalAmount = parseFloat(quotation.totalAmount || quotation.subtotal || 0.0);
    const currency = quotation.currency || 'USD';

    // 4. Create Booking
    const booking = await models.Booking.create(
      {
        bookingReference: generateBookingReference(),
        quoteRequestId: quotation.quoteRequestId || null,
        travelRequestId: quotation.travelRequestId || null,
        quotationId: quotation.id,
        partnerId: quotation.agencyId,
        customerId,
        status: 'pending_partner_confirmation',
        totalAmount,
        currency,
        quotationVersion: quotation.version || 1,
        packageType: quotation.quotationType || quoteRequest?.packageType || 'custom',
        servicesSummary,
        destinationsSummary,
        travelStartDate,
        travelEndDate,
        agreedConditions: quotation.termsConditions || quotation.notes || null,
        cancellationPolicy: quotation.cancellationPolicy || null,
        initiatedByUserId: initiatingUserId,
      },
      { transaction: t },
    );

    // 5. Initial BookingStatusHistory
    await models.BookingStatusHistory.create(
      {
        bookingId: booking.id,
        fromStatus: null,
        toStatus: 'pending_partner_confirmation',
        changedByUserId: initiatingUserId,
        reason: 'Booking handoff initiated from accepted quotation',
      },
      { transaction: t },
    );

    // 6. Commission Snapshotting & Calculation
    const agency = await models.AgencyProfile.findByPk(quotation.agencyId, { transaction: t });
    const commissionType = agency?.commissionType || 'percentage';
    const commissionRate = agency?.commissionRate ? parseFloat(agency.commissionRate) : 10.0;
    const fixedAmount = agency?.fixedCommissionAmount ? parseFloat(agency.fixedCommissionAmount) : null;

    let commissionAmount = 0.0;
    let calculationBasis = '';

    if (commissionType === 'fixed' && fixedAmount !== null) {
      commissionAmount = Math.max(0, fixedAmount);
      calculationBasis = `Fixed agreement: ${currency} ${commissionAmount.toFixed(2)}`;
    } else {
      commissionAmount = Math.round(totalAmount * (commissionRate / 100) * 100) / 100;
      calculationBasis = `${commissionRate}% of base package amount (${currency} ${totalAmount.toFixed(2)})`;
    }

    const commission = await models.Commission.create(
      {
        bookingId: booking.id,
        agencyId: quotation.agencyId,
        jobId: null,
        quotationId: quotation.id,
        commissionType,
        commissionRate,
        fixedAmount,
        calculationBasis,
        jobAmount: totalAmount,
        commissionAmount,
        expectedAmount: commissionAmount,
        receivedAmount: 0.0,
        outstandingAmount: commissionAmount,
        adjustedAmount: 0.0,
        currency,
        status: 'pending',
      },
      { transaction: t },
    );

    await models.CommissionStatusHistory.create(
      {
        commissionId: commission.id,
        fromStatus: null,
        toStatus: 'pending',
        changedByUserId: initiatingUserId,
        reason: 'Commission snapshot created on booking handoff',
      },
      { transaction: t },
    );

    // 7. Emit events
    emitNotificationEvent(NOTIFICATION_EVENTS.BOOKING_INITIATED, {
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      partnerId: booking.partnerId,
      customerId: booking.customerId,
      totalAmount,
      currency,
    });

    emitNotificationEvent(NOTIFICATION_EVENTS.COMMISSION_RECORDED, {
      commissionId: commission.id,
      bookingId: booking.id,
      partnerId: booking.partnerId,
      commissionAmount,
    });

    return booking;
  });
}

export async function partnerConfirmBooking(bookingId, partnerUserId, { notes = null } = {}) {
  const models = initModels();

  return withTransaction(async (t) => {
    const agency = await models.AgencyProfile.findOne({
      where: { userId: partnerUserId },
      transaction: t,
    });
    if (!agency) {
      throw new ForbiddenError('Partner profile not found for user.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
    }

    const booking = await models.Booking.findByPk(bookingId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!booking) {
      throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
    }

    if (booking.partnerId !== agency.id) {
      throw new ForbiddenError('You can only confirm bookings assigned to your agency.', {
        code: BOOKING_ERROR_CODES.UNAUTHORIZED,
      });
    }

    validateBookingStatusTransition(booking.status, 'confirmed');

    const prevStatus = booking.status;
    await booking.update(
      {
        status: 'confirmed',
        partnerConfirmedAt: new Date(),
      },
      { transaction: t },
    );

    await models.BookingStatusHistory.create(
      {
        bookingId: booking.id,
        fromStatus: prevStatus,
        toStatus: 'confirmed',
        changedByUserId: partnerUserId,
        reason: notes || 'Partner confirmed booking handoff',
      },
      { transaction: t },
    );

    // Commission status transitions to confirmed
    const commission = await models.Commission.findOne({
      where: { bookingId: booking.id },
      transaction: t,
    });
    if (commission && commission.status === 'pending') {
      await commission.update({ status: 'confirmed' }, { transaction: t });
      await models.CommissionStatusHistory.create(
        {
          commissionId: commission.id,
          fromStatus: 'pending',
          toStatus: 'confirmed',
          changedByUserId: partnerUserId,
          reason: 'Booking confirmed by partner',
        },
        { transaction: t },
      );
    }

    emitNotificationEvent(NOTIFICATION_EVENTS.BOOKING_CONFIRMED, {
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      partnerId: booking.partnerId,
      customerId: booking.customerId,
    });

    return booking;
  });
}

export async function partnerRejectBooking(bookingId, partnerUserId, { rejectionReason }) {
  const valid = validatePartnerRejection({ rejectionReason });
  const models = initModels();

  return withTransaction(async (t) => {
    const agency = await models.AgencyProfile.findOne({
      where: { userId: partnerUserId },
      transaction: t,
    });
    if (!agency) {
      throw new ForbiddenError('Partner profile not found for user.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
    }

    const booking = await models.Booking.findByPk(bookingId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!booking) {
      throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
    }

    if (booking.partnerId !== agency.id) {
      throw new ForbiddenError('You can only reject bookings assigned to your agency.', {
        code: BOOKING_ERROR_CODES.UNAUTHORIZED,
      });
    }

    validateBookingStatusTransition(booking.status, 'rejected');

    const prevStatus = booking.status;
    await booking.update(
      {
        status: 'rejected',
        rejectionReason: valid.rejectionReason,
      },
      { transaction: t },
    );

    await models.BookingStatusHistory.create(
      {
        bookingId: booking.id,
        fromStatus: prevStatus,
        toStatus: 'rejected',
        changedByUserId: partnerUserId,
        reason: valid.rejectionReason,
      },
      { transaction: t },
    );

    // Cancel commission if rejected
    const commission = await models.Commission.findOne({
      where: { bookingId: booking.id },
      transaction: t,
    });
    if (commission) {
      const prevCommStatus = commission.status;
      await commission.update({ status: 'cancelled' }, { transaction: t });
      await models.CommissionStatusHistory.create(
        {
          commissionId: commission.id,
          fromStatus: prevCommStatus,
          toStatus: 'cancelled',
          changedByUserId: partnerUserId,
          reason: `Booking rejected by partner: ${valid.rejectionReason}`,
        },
        { transaction: t },
      );
    }

    emitNotificationEvent(NOTIFICATION_EVENTS.BOOKING_REJECTED, {
      bookingId: booking.id,
      bookingReference: booking.bookingReference,
      partnerId: booking.partnerId,
      customerId: booking.customerId,
      rejectionReason: valid.rejectionReason,
    });

    return booking;
  });
}

export async function updateBookingStatus(bookingId, nextStatus, actorUserId, { reason = null, role = null } = {}) {
  const models = initModels();

  return withTransaction(async (t) => {
    const booking = await models.Booking.findByPk(bookingId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!booking) {
      throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
    }

    // Role-based status transition authorization matrix
    if (role === 'traveller') {
      if (Number(booking.customerId) !== Number(actorUserId)) {
        throw new ForbiddenError('Unauthorized access to booking.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
      }
      if (nextStatus !== 'cancelled') {
        throw new ForbiddenError('Travellers are only authorized to cancel bookings.', {
          code: BOOKING_ERROR_CODES.UNAUTHORIZED,
        });
      }
    } else if (role === 'agency') {
      const agency = await models.AgencyProfile.findOne({
        where: { userId: actorUserId },
        transaction: t,
      });
      if (!agency || Number(agency.id) !== Number(booking.partnerId)) {
        throw new ForbiddenError('You can only update status for bookings assigned to your agency.', {
          code: BOOKING_ERROR_CODES.UNAUTHORIZED,
        });
      }
      // Partner allowed transitions: confirmed, rejected, completed, cancelled
      const partnerAllowed = ['confirmed', 'rejected', 'completed', 'cancelled'];
      if (!partnerAllowed.includes(nextStatus)) {
        throw new ForbiddenError(`Partners cannot transition booking to '${nextStatus}'.`, {
          code: BOOKING_ERROR_CODES.UNAUTHORIZED,
        });
      }
      if (nextStatus === 'rejected' && (!reason || !reason.trim())) {
        throw new ValidationError('A mandatory rejection reason must be provided when rejecting a booking.', {
          code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
        });
      }
    } else if (role !== 'admin' && role !== null) {
      throw new ForbiddenError('Unauthorized role for booking status transition.', {
        code: BOOKING_ERROR_CODES.UNAUTHORIZED,
      });
    }

    validateBookingStatusTransition(booking.status, nextStatus);

    const prevStatus = booking.status;
    const updateData = { status: nextStatus };
    if (nextStatus === 'confirmed') {
      updateData.partnerConfirmedAt = new Date();
    } else if (nextStatus === 'rejected') {
      updateData.partnerRejectedAt = new Date();
      if (reason) updateData.rejectionReason = reason.trim();
    } else if (nextStatus === 'completed') {
      updateData.completedAt = new Date();
    } else if (nextStatus === 'cancelled') {
      updateData.cancelledAt = new Date();
    }

    await booking.update(updateData, { transaction: t });

    await models.BookingStatusHistory.create(
      {
        bookingId: booking.id,
        fromStatus: prevStatus,
        toStatus: nextStatus,
        changedByUserId: actorUserId,
        reason: reason || `Booking status updated to ${nextStatus}`,
      },
      { transaction: t },
    );

    if (nextStatus === 'cancelled') {
      const commission = await models.Commission.findOne({
        where: { bookingId: booking.id },
        transaction: t,
      });
      if (commission && !['paid', 'cancelled'].includes(commission.status)) {
        await commission.update({ status: 'cancelled' }, { transaction: t });
      }
    } else if (nextStatus === 'confirmed') {
      const commission = await models.Commission.findOne({
        where: { bookingId: booking.id },
        transaction: t,
      });
      if (commission && commission.status === 'pending') {
        await commission.update({ status: 'confirmed' }, { transaction: t });
      }
    }

    emitNotificationEvent(NOTIFICATION_EVENTS.BOOKING_STATUS_CHANGED, {
      bookingId: booking.id,
      fromStatus: prevStatus,
      toStatus: nextStatus,
    });

    return booking;
  });
}

export async function recordBookingPayment(bookingId, actorUserId, paymentData, { role = null } = {}) {
  const valid = validatePaymentPayload(paymentData);
  const models = initModels();

  return withTransaction(async (t) => {
    const booking = await models.Booking.findByPk(bookingId, {
      transaction: t,
      lock: t.LOCK.UPDATE,
    });
    if (!booking) {
      throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
    }

    // Role security check
    if (role === 'agency') {
      const agency = await models.AgencyProfile.findOne({ where: { userId: actorUserId }, transaction: t });
      if (!agency || agency.id !== booking.partnerId) {
        throw new ForbiddenError('Unauthorized to record payments for this booking.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
      }
    } else if (role !== 'admin') {
      throw new ForbiddenError('Only administrators or assigned partners can record payments.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
    }

    const ref = valid.paymentReference || generatePaymentReference();

    // Check uniqueness of payment reference
    const existingRef = await models.BookingPayment.findOne({
      where: { paymentReference: ref },
      transaction: t,
    });
    if (existingRef) {
      throw new ValidationError(`Payment reference '${ref}' already exists.`, {
        code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
      });
    }

    // If recording a refund, verify that refund does not exceed already paid amount
    if (valid.paymentType === 'refund') {
      const existingPayments = await models.BookingPayment.findAll({
        where: { bookingId: booking.id, status: 'completed' },
        transaction: t,
      });
      let currentNet = 0.0;
      for (const ep of existingPayments) {
        const amt = parseFloat(ep.amount);
        if (ep.paymentType === 'refund') currentNet -= amt;
        else currentNet += amt;
      }
      if (valid.amount > Math.max(0, currentNet)) {
        throw new ValidationError(
          `Refund amount (${valid.amount}) cannot exceed current net paid balance (${currentNet.toFixed(2)}).`,
          { code: BOOKING_ERROR_CODES.PAYMENT_ERROR },
        );
      }
    }

    const payment = await models.BookingPayment.create(
      {
        bookingId: booking.id,
        paymentReference: ref,
        amount: valid.amount,
        currency: valid.currency || booking.currency,
        paymentType: valid.paymentType,
        paymentMethod: valid.paymentMethod,
        paymentDate: valid.paymentDate,
        status: 'completed',
        recordedByUserId: actorUserId,
        reconciled: true,
        reconciledByUserId: actorUserId,
        reconciledAt: new Date(),
        notes: valid.notes,
      },
      { transaction: t },
    );

    // Recompute total paid, refunds and outstanding balance
    const allPayments = await models.BookingPayment.findAll({
      where: { bookingId: booking.id, status: 'completed' },
      transaction: t,
    });

    let totalGrossPaid = 0.0;
    let totalRefunded = 0.0;
    for (const p of allPayments) {
      const amt = parseFloat(p.amount);
      if (p.paymentType === 'refund') {
        totalRefunded += amt;
      } else {
        totalGrossPaid += amt;
      }
    }
    totalGrossPaid = Math.round(totalGrossPaid * 100) / 100;
    totalRefunded = Math.round(totalRefunded * 100) / 100;
    const netPaid = Math.max(0, Math.round((totalGrossPaid - totalRefunded) * 100) / 100);
    const totalAmount = parseFloat(booking.totalAmount);
    const outstandingBalance = Math.max(0, Math.round((totalAmount - netPaid) * 100) / 100);

    let paymentStatus = 'unpaid';
    if (netPaid >= totalAmount) {
      paymentStatus = 'paid';
    } else if (netPaid > 0) {
      paymentStatus = 'partially_paid';
    } else if (totalRefunded > 0) {
      paymentStatus = 'refunded';
    }

    // Persist updated balances to the booking record
    await booking.update(
      {
        totalPaid: netPaid,
        totalRefunded,
        outstandingBalance,
        paymentStatus,
      },
      { transaction: t },
    );

    emitNotificationEvent(NOTIFICATION_EVENTS.PAYMENT_RECORDED, {
      paymentId: payment.id,
      bookingId: booking.id,
      paymentReference: payment.paymentReference,
      amount: payment.amount,
      currency: payment.currency,
    });

    return {
      payment,
      summary: {
        totalAmount,
        totalPaid: netPaid,
        totalRefunded,
        outstandingBalance,
        paymentStatus,
      },
    };
  });
}

export async function getBookingById(bookingId, { userId, role }) {
  const models = initModels();

  const booking = await models.Booking.findByPk(bookingId, {
    include: [
      {
        model: models.Quotation,
        as: 'quotation',
        include: [{ model: models.QuotationItem, as: 'items' }],
      },
      {
        model: models.AgencyProfile,
        as: 'partner',
        attributes: ['id', 'agencyName', 'contactPerson', 'businessEmail', 'phone', 'city', 'country'],
      },
      {
        model: models.User,
        as: 'customer',
        attributes: ['id', 'name', 'email'],
      },
      {
        model: models.BookingStatusHistory,
        as: 'statusHistories',
        include: [{ model: models.User, as: 'changedBy', attributes: ['id', 'name', 'role'] }],
      },
      {
        model: models.BookingPayment,
        as: 'payments',
        include: [{ model: models.User, as: 'recordedBy', attributes: ['id', 'name'] }],
      },
      {
        model: models.Commission,
        as: 'commission',
      },
      ...(models.BookingServiceItem
        ? [{ model: models.BookingServiceItem, as: 'serviceItems' }]
        : []),
    ],
    order: [
      [{ model: models.BookingStatusHistory, as: 'statusHistories' }, 'created_at', 'ASC'],
      [{ model: models.BookingPayment, as: 'payments' }, 'payment_date', 'DESC'],
    ],
  });

  if (!booking) {
    throw new NotFoundError('Booking not found.', { code: BOOKING_ERROR_CODES.NOT_FOUND });
  }

  // Role-based authorization
  if (role === 'traveller') {
    if (booking.customerId !== Number(userId)) {
      throw new ForbiddenError('Unauthorized to view this booking.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
    }
  } else if (role === 'agency') {
    const agency = await models.AgencyProfile.findOne({ where: { userId } });
    if (!agency || agency.id !== booking.partnerId) {
      throw new ForbiddenError('Unauthorized to view this booking.', { code: BOOKING_ERROR_CODES.UNAUTHORIZED });
    }
  }

  // Calculate payment balance
  let totalGross = 0.0;
  let totalRefunded = 0.0;
  for (const p of booking.payments || []) {
    if (p.status === 'completed') {
      const amt = parseFloat(p.amount);
      if (p.paymentType === 'refund') totalRefunded += amt;
      else totalGross += amt;
    }
  }
  totalGross = Math.round(totalGross * 100) / 100;
  totalRefunded = Math.round(totalRefunded * 100) / 100;
  const totalPaid = Math.max(0, Math.round((totalGross - totalRefunded) * 100) / 100);
  const totalAmount = parseFloat(booking.totalAmount);
  const outstandingBalance = Math.max(0, Math.round((totalAmount - totalPaid) * 100) / 100);

  let paymentStatus = 'unpaid';
  if (outstandingBalance <= 0) paymentStatus = 'paid';
  else if (totalPaid > 0) paymentStatus = 'partially_paid';

  const plain = booking.toJSON();
  plain.paymentSummary = {
    totalAmount,
    totalGrossPaid: totalGross,
    totalRefunded,
    totalPaid,
    outstandingBalance,
    paymentStatus,
  };

  // Hide internal commission details from travellers
  if (role === 'traveller') {
    delete plain.commission;
  }

  return plain;
}

export async function listBookings({
  userId,
  role,
  status = null,
  search = null,
  partnerId = null,
  customerId = null,
  page = 1,
  pageSize = 20,
}) {
  const models = initModels();
  const limit = Math.min(100, Math.max(1, parseInt(pageSize, 10) || 20));
  const offset = (Math.max(1, parseInt(page, 10) || 1) - 1) * limit;

  const where = {};
  if (status) {
    where.status = status;
  }

  if (role === 'traveller') {
    where.customerId = userId;
  } else if (role === 'agency') {
    const agency = await models.AgencyProfile.findOne({ where: { userId } });
    if (!agency) {
      return { items: [], pagination: { total: 0, page, pageSize: limit, totalPages: 0 } };
    }
    where.partnerId = agency.id;
  } else if (role === 'admin') {
    if (partnerId) where.partnerId = parseInt(partnerId, 10);
    if (customerId) where.customerId = parseInt(customerId, 10);
  }

  const { Op } = await import('sequelize');
  if (search && typeof search === 'string' && search.trim()) {
    where.bookingReference = { [Op.like]: `%${search.trim()}%` };
  }

  const { count, rows } = await models.Booking.findAndCountAll({
    where,
    include: [
      {
        model: models.AgencyProfile,
        as: 'partner',
        attributes: ['id', 'agencyName', 'contactPerson', 'city'],
      },
      {
        model: models.User,
        as: 'customer',
        attributes: ['id', 'name', 'email'],
      },
      {
        model: models.Commission,
        as: 'commission',
        attributes: ['id', 'commissionAmount', 'status'],
      },
    ],
    order: [['created_at', 'DESC']],
    limit,
    offset,
  });

  return {
    items: rows.map((b) => {
      const plain = b.toJSON();
      if (role === 'traveller') {
        delete plain.commission;
      }
      return plain;
    }),
    pagination: {
      total: count,
      page: parseInt(page, 10),
      pageSize: limit,
      totalPages: Math.ceil(count / limit),
    },
  };
}
