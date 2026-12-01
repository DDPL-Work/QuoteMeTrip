import * as bookingService from './booking.service.js';
import * as bookingLifecycleService from './booking-lifecycle.service.js';
import * as bookingChangeRequestsService from './booking-change-requests.service.js';
import * as bookingPaymentsService from './booking-payments.service.js';
import { validateInitiateBooking } from './booking.validation.js';

export async function initiateBooking(req, res, next) {
  try {
    const { quotationId } = validateInitiateBooking(req.body);
    const booking = await bookingService.initiateBookingFromQuotation(
      quotationId,
      req.user.id,
      { role: req.user.role },
    );
    return res.status(201).json({
      success: true,
      message: 'Booking handoff initiated successfully.',
      data: booking,
    });
  } catch (err) {
    next(err);
  }
}

export async function listBookings(req, res, next) {
  try {
    const { status, search, partnerId, customerId, page, pageSize } = req.query;
    const result = await bookingService.listBookings({
      userId: req.user.id,
      role: req.user.role,
      status,
      search,
      partnerId,
      customerId,
      page,
      pageSize,
    });
    return res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
    });
  } catch (err) {
    next(err);
  }
}

export async function getBooking(req, res, next) {
  try {
    const booking = await bookingService.getBookingById(req.params.id, {
      userId: req.user.id,
      role: req.user.role,
    });
    return res.status(200).json({
      success: true,
      data: booking,
    });
  } catch (err) {
    next(err);
  }
}

export async function confirmBooking(req, res, next) {
  try {
    const booking = await bookingService.partnerConfirmBooking(
      req.params.id,
      req.user.id,
      { notes: req.body?.notes },
    );
    return res.status(200).json({
      success: true,
      message: 'Booking successfully confirmed by partner.',
      data: booking,
    });
  } catch (err) {
    next(err);
  }
}

export async function rejectBooking(req, res, next) {
  try {
    const booking = await bookingService.partnerRejectBooking(
      req.params.id,
      req.user.id,
      { rejectionReason: req.body?.rejectionReason },
    );
    return res.status(200).json({
      success: true,
      message: 'Booking rejected by partner.',
      data: booking,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateStatus(req, res, next) {
  try {
    const { status, reason } = req.body;
    const booking = await bookingService.updateBookingStatus(
      req.params.id,
      status,
      req.user.id,
      { reason, role: req.user.role },
    );
    return res.status(200).json({
      success: true,
      message: `Booking status updated to ${status}.`,
      data: booking,
    });
  } catch (err) {
    next(err);
  }
}

export async function recordPayment(req, res, next) {
  try {
    const result = await bookingService.recordBookingPayment(
      req.params.id,
      req.user.id,
      req.body,
      { role: req.user.role },
    );
    return res.status(201).json({
      success: true,
      message: 'Payment recorded and reconciled successfully.',
      data: result.payment,
      summary: result.summary,
    });
  } catch (err) {
    next(err);
  }
}

export async function listPartnerAssignedBookings(req, res, next) {
  try {
    const { status, page, pageSize } = req.query;
    const result = await bookingLifecycleService.listPartnerBookings(req.user.id, {
      role: req.user.role,
      status,
      page,
      pageSize,
    });
    return res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
    });
  } catch (err) {
    next(err);
  }
}

export async function getPartnerAssignedBooking(req, res, next) {
  try {
    const booking = await bookingLifecycleService.getPartnerBookingDetail(
      req.params.bookingId,
      req.user.id,
      { role: req.user.role },
    );
    return res.status(200).json({
      success: true,
      data: booking,
    });
  } catch (err) {
    next(err);
  }
}

export async function getPartnerServiceItem(req, res, next) {
  try {
    const item = await bookingLifecycleService.getPartnerServiceItemDetail(
      req.params.bookingId,
      req.params.serviceItemId,
      req.user.id,
      { role: req.user.role },
    );
    return res.status(200).json({
      success: true,
      data: item,
    });
  } catch (err) {
    next(err);
  }
}

export async function confirmServiceItem(req, res, next) {
  try {
    const result = await bookingLifecycleService.confirmBookingServiceItem(
      req.params.bookingId,
      req.params.serviceItemId,
      req.user.id,
      { role: req.user.role, notes: req.body?.notes },
    );
    return res.status(200).json({
      success: true,
      message: result.alreadyConfirmed
        ? 'Booking service item was already confirmed.'
        : 'Booking service item confirmed successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function rejectServiceItem(req, res, next) {
  try {
    const result = await bookingLifecycleService.rejectBookingServiceItem(
      req.params.bookingId,
      req.params.serviceItemId,
      req.user.id,
      { role: req.user.role, rejectionReason: req.body?.rejectionReason },
    );
    return res.status(200).json({
      success: true,
      message: result.alreadyRejected
        ? 'Booking service item was already rejected.'
        : 'Booking service item rejected successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function createModificationRequest(req, res, next) {
  try {
    const idempotencyKey =
      req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || null;
    const result = await bookingChangeRequestsService.createBookingModificationRequest(
      req.params.bookingId,
      req.user.id,
      req.body,
      { role: req.user.role, idempotencyKey: idempotencyKey ? String(idempotencyKey).trim() : null },
    );
    return res.status(result.alreadyRequested ? 200 : 201).json({
      success: true,
      message: result.alreadyRequested
        ? 'Modification request already recorded.'
        : 'Booking modification request submitted.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function createCancellationRequest(req, res, next) {
  try {
    const idempotencyKey =
      req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || null;
    const result = await bookingChangeRequestsService.createBookingCancellationRequest(
      req.params.bookingId,
      req.user.id,
      req.body,
      { role: req.user.role, idempotencyKey: idempotencyKey ? String(idempotencyKey).trim() : null },
    );
    return res.status(result.alreadyRequested ? 200 : 201).json({
      success: true,
      message: result.alreadyRequested
        ? 'Cancellation request already recorded.'
        : 'Booking cancellation request submitted.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function listTravellerChangeRequests(req, res, next) {
  try {
    const items = await bookingChangeRequestsService.listTravellerBookingChangeRequests(
      req.params.bookingId,
      req.user.id,
      { role: req.user.role },
    );
    return res.status(200).json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
}

export async function getTravellerChangeRequest(req, res, next) {
  try {
    const item = await bookingChangeRequestsService.getTravellerBookingChangeRequest(
      req.params.bookingId,
      req.params.changeRequestId,
      req.user.id,
      { role: req.user.role },
    );
    return res.status(200).json({ success: true, data: item });
  } catch (err) {
    next(err);
  }
}

export async function withdrawTravellerChangeRequest(req, res, next) {
  try {
    const result = await bookingChangeRequestsService.withdrawBookingChangeRequest(
      req.params.bookingId,
      req.params.changeRequestId,
      req.user.id,
      { role: req.user.role, notes: req.body?.responseNotes },
    );
    return res.status(200).json({
      success: true,
      message: result.alreadyDecided
        ? 'Change request was already withdrawn.'
        : 'Change request withdrawn successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function listPartnerChangeRequests(req, res, next) {
  try {
    const items = await bookingChangeRequestsService.listPartnerBookingChangeRequests(
      req.params.bookingId,
      req.user.id,
      { role: req.user.role },
    );
    return res.status(200).json({ success: true, data: items });
  } catch (err) {
    next(err);
  }
}

export async function respondToPartnerChangeRequest(req, res, next) {
  try {
    const result = await bookingChangeRequestsService.respondToPartnerBookingChangeRequest(
      req.params.bookingId,
      req.params.changeRequestId,
      req.user.id,
      {
        role: req.user.role,
        decision: req.body?.decision,
        responseNotes: req.body?.responseNotes,
      },
    );
    return res.status(200).json({
      success: true,
      message: result.alreadyDecided
        ? 'Change request decision was already recorded.'
        : 'Change request decision recorded.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function listAdminChangeRequests(req, res, next) {
  try {
    const result = await bookingChangeRequestsService.listAdminBookingChangeRequests({
      role: req.user.role,
      status: req.query.status,
      requestType: req.query.requestType,
      bookingId: req.query.bookingId,
      page: req.query.page,
      pageSize: req.query.pageSize,
    });
    return res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
    });
  } catch (err) {
    next(err);
  }
}

export async function getAdminChangeRequest(req, res, next) {
  try {
    const result = await bookingChangeRequestsService.getAdminBookingChangeRequest(
      req.params.changeRequestId,
      { role: req.user.role },
    );
    return res.status(200).json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function approveAdminChangeRequest(req, res, next) {
  try {
    const result = await bookingChangeRequestsService.approveBookingChangeRequest(
      req.params.changeRequestId,
      req.user.id,
      { role: req.user.role, responseNotes: req.body?.responseNotes },
    );
    return res.status(200).json({
      success: true,
      message: result.alreadyDecided
        ? 'Change request was already approved.'
        : 'Booking change request approved.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function declineAdminChangeRequest(req, res, next) {
  try {
    const result = await bookingChangeRequestsService.declineBookingChangeRequest(
      req.params.changeRequestId,
      req.user.id,
      { role: req.user.role, responseNotes: req.body?.responseNotes },
    );
    return res.status(200).json({
      success: true,
      message: result.alreadyDecided
        ? 'Change request was already declined.'
        : 'Booking change request declined.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function completeServiceItem(req, res, next) {
  try {
    const result = await bookingLifecycleService.completeBookingServiceItem(
      req.params.bookingId,
      req.params.serviceItemId,
      req.user.id,
      { role: req.user.role, notes: req.body?.notes },
    );
    return res.status(200).json({
      success: true,
      message: result.alreadyCompleted
        ? 'Booking service item was already completed.'
        : 'Booking service item marked completed.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function getBookingPayments(req, res, next) {
  try {
    const result = await bookingPaymentsService.getBookingPaymentsSummary(
      req.params.bookingId,
      req.user.id,
      { role: req.user.role },
    );
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function createPendingPayment(req, res, next) {
  try {
    const idempotencyKey =
      req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || null;
    const result = await bookingPaymentsService.createPendingBookingPayment(
      req.params.bookingId,
      req.user.id,
      req.body,
      { role: req.user.role, idempotencyKey: idempotencyKey ? String(idempotencyKey).trim() : null },
    );
    return res.status(result.alreadyCreated ? 200 : 201).json({
      success: true,
      message: result.alreadyCreated
        ? 'Pending payment record already exists.'
        : 'Pending payment record created.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function reconcilePayment(req, res, next) {
  try {
    const result = await bookingPaymentsService.reconcileBookingPayment(
      req.params.bookingId,
      req.params.paymentId,
      req.user.id,
      {
        role: req.user.role,
        targetStatus: req.body?.status,
        notes: req.body?.notes,
      },
    );
    return res.status(200).json({
      success: true,
      message: result.alreadyReconciled
        ? 'Payment status was already reconciled.'
        : 'Payment status reconciled successfully.',
      data: result,
    });
  } catch (err) {
    next(err);
  }
}
