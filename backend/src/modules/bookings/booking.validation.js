import { ValidationError } from '../../utils/errors.js';
import {
  BOOKING_STATUSES,
  BOOKING_TRANSITIONS,
  BOOKING_ERROR_CODES,
} from './booking.constants.js';
import {
  BOOKING_SERVICE_ITEM_STATUSES,
  BOOKING_SERVICE_ITEM_TRANSITIONS,
} from '../../db/models/BookingServiceItem.js';
import {
  BOOKING_CHANGE_REQUEST_STATUSES,
  BOOKING_CHANGE_REQUEST_TRANSITIONS,
  BOOKING_CHANGE_REQUEST_TYPES,
} from '../../db/models/BookingChangeRequest.js';

export function validateInitiateBooking(data) {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('Initiate booking payload must be an object.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }

  const quotationId = parseInt(data.quotationId, 10);
  if (!quotationId || isNaN(quotationId) || quotationId <= 0) {
    throw new ValidationError('A valid quotationId is required to initiate booking handoff.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }

  return { quotationId };
}

export function validatePartnerConfirmation(data) {
  if (!data || typeof data !== 'object') {
    return { notes: null };
  }
  return { notes: typeof data.notes === 'string' ? data.notes.trim() : null };
}

export function validatePartnerRejection(data) {
  if (!data || typeof data !== 'object' || typeof data.rejectionReason !== 'string' || !data.rejectionReason.trim()) {
    throw new ValidationError('A mandatory rejection reason must be provided.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  return { rejectionReason: data.rejectionReason.trim() };
}

export function validateBookingStatusTransition(currentStatus, nextStatus) {
  if (!BOOKING_STATUSES.includes(nextStatus)) {
    throw new ValidationError(`Invalid booking status: ${nextStatus}`, {
      code: BOOKING_ERROR_CODES.INVALID_STATUS,
    });
  }

  const allowed = BOOKING_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    throw new ValidationError(
      `Cannot transition booking status from '${currentStatus}' to '${nextStatus}'. Allowed: [${allowed.join(', ')}]`,
      { code: BOOKING_ERROR_CODES.INVALID_STATUS },
    );
  }
}

export function validatePaymentPayload(data) {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('Payment payload must be an object.', {
      code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
    });
  }

  const amount = Number(data.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new ValidationError('Payment amount must be a positive number.', {
      code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
    });
  }

  const currency = (data.currency || 'USD').toUpperCase().trim();
  if (currency.length !== 3) {
    throw new ValidationError('Currency must be a 3-character ISO code.', {
      code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
    });
  }

  const validTypes = ['deposit', 'balance', 'full', 'partial', 'refund'];
  const paymentType = data.paymentType || 'full';
  if (!validTypes.includes(paymentType)) {
    throw new ValidationError(`Invalid payment type. Allowed: ${validTypes.join(', ')}`, {
      code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
    });
  }

  const validMethods = ['bank_transfer', 'credit_card_manual', 'cash', 'wire', 'other'];
  const paymentMethod = data.paymentMethod || 'bank_transfer';
  if (!validMethods.includes(paymentMethod)) {
    throw new ValidationError(`Invalid payment method. Allowed: ${validMethods.join(', ')}`, {
      code: BOOKING_ERROR_CODES.PAYMENT_ERROR,
    });
  }

  return {
    amount: Math.round(amount * 100) / 100,
    currency,
    paymentType,
    paymentMethod,
    paymentDate: data.paymentDate ? new Date(data.paymentDate) : new Date(),
    notes: data.notes ? String(data.notes).trim() : null,
    paymentReference: data.paymentReference ? String(data.paymentReference).trim() : null,
  };
}

export function validateServiceItemTransition(currentStatus, nextStatus) {
  if (!BOOKING_SERVICE_ITEM_STATUSES.includes(nextStatus)) {
    throw new ValidationError(`Invalid booking service item status: ${nextStatus}`, {
      code: BOOKING_ERROR_CODES.INVALID_STATUS,
    });
  }

  const allowed = BOOKING_SERVICE_ITEM_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    throw new ValidationError(
      `Cannot transition service item status from '${currentStatus}' to '${nextStatus}'. Allowed: [${allowed.join(', ')}]`,
      { code: BOOKING_ERROR_CODES.INVALID_STATUS },
    );
  }
}

export function validateServiceItemConfirmationInput(data) {
  if (!data || typeof data !== 'object') {
    return { notes: null };
  }
  if (data.notes !== undefined && data.notes !== null && typeof data.notes !== 'string') {
    throw new ValidationError('Confirmation notes must be a string.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  const trimmed = typeof data.notes === 'string' ? data.notes.trim() : '';
  if (trimmed.length > 2000) {
    throw new ValidationError('Confirmation notes must not exceed 2000 characters.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  return { notes: trimmed || null };
}

export function validateServiceItemRejectionInput(data) {
  const raw = data && typeof data === 'object' ? data.rejectionReason : null;
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new ValidationError('A mandatory rejection reason must be provided.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  const trimmed = raw.trim();
  if (trimmed.length < 3) {
    throw new ValidationError('Rejection reason must be at least 3 characters long.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  if (trimmed.length > 2000) {
    throw new ValidationError('Rejection reason must not exceed 2000 characters.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  return { rejectionReason: trimmed };
}

export function validateChangeRequestTransition(currentStatus, nextStatus) {
  if (!BOOKING_CHANGE_REQUEST_STATUSES.includes(nextStatus)) {
    throw new ValidationError(`Invalid booking change request status: ${nextStatus}`, {
      code: BOOKING_ERROR_CODES.INVALID_STATUS,
    });
  }

  const allowed = BOOKING_CHANGE_REQUEST_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(nextStatus)) {
    throw new ValidationError(
      `Cannot transition change request from '${currentStatus}' to '${nextStatus}'. Allowed: [${allowed.join(', ')}]`,
      { code: BOOKING_ERROR_CODES.INVALID_STATUS },
    );
  }
}

export function validateCreateModificationRequestInput(data) {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('Modification request payload must be an object.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }

  const reason = typeof data.reason === 'string' ? data.reason.trim() : '';
  if (reason.length < 3 || reason.length > 2000) {
    throw new ValidationError('Modification reason must be between 3 and 2000 characters.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }

  if (!data.requestedChanges || typeof data.requestedChanges !== 'object' || Array.isArray(data.requestedChanges)) {
    throw new ValidationError('requestedChanges must be a non-empty JSON object.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }

  const allowedKeys = new Set([
    'startDate',
    'endDate',
    'durationDays',
    'passengerCount',
    'destinationCity',
    'notes',
    'specialRequests',
    'serviceDetails',
  ]);
  const sanitizedChanges = {};
  for (const [k, v] of Object.entries(data.requestedChanges)) {
    if (!allowedKeys.has(k)) {
      throw new ValidationError(`Unsupported modification field '${k}'.`, {
        code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
      });
    }
    if (v !== undefined) {
      sanitizedChanges[k] = v;
    }
  }
  if (Object.keys(sanitizedChanges).length === 0) {
    throw new ValidationError('At least one valid requestedChanges field is required.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }

  if (sanitizedChanges.passengerCount !== undefined) {
    const pax = Number(sanitizedChanges.passengerCount);
    if (!Number.isInteger(pax) || pax < 1 || pax > 500) {
      throw new ValidationError('passengerCount must be an integer between 1 and 500.', {
        code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
      });
    }
  }
  if (sanitizedChanges.durationDays !== undefined) {
    const days = Number(sanitizedChanges.durationDays);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      throw new ValidationError('durationDays must be an integer between 1 and 365.', {
        code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
      });
    }
  }
  if (sanitizedChanges.startDate && sanitizedChanges.endDate) {
    if (String(sanitizedChanges.endDate) < String(sanitizedChanges.startDate)) {
      throw new ValidationError('endDate cannot be earlier than startDate.', {
        code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
      });
    }
  }

  const bookingServiceItemId =
    data.bookingServiceItemId !== undefined && data.bookingServiceItemId !== null
      ? Number(data.bookingServiceItemId)
      : null;
  if (
    bookingServiceItemId !== null &&
    (!Number.isInteger(bookingServiceItemId) || bookingServiceItemId < 1)
  ) {
    throw new ValidationError('Invalid bookingServiceItemId.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }

  return {
    requestType: BOOKING_CHANGE_REQUEST_TYPES[0],
    bookingServiceItemId,
    reason,
    requestedChanges: sanitizedChanges,
  };
}

export function validateCreateCancellationRequestInput(data) {
  if (!data || typeof data !== 'object') {
    throw new ValidationError('Cancellation request payload must be an object.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }

  const reason = typeof data.reason === 'string' ? data.reason.trim() : '';
  if (reason.length < 3 || reason.length > 2000) {
    throw new ValidationError('Cancellation reason must be between 3 and 2000 characters.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }

  const bookingServiceItemId =
    data.bookingServiceItemId !== undefined && data.bookingServiceItemId !== null
      ? Number(data.bookingServiceItemId)
      : null;
  if (
    bookingServiceItemId !== null &&
    (!Number.isInteger(bookingServiceItemId) || bookingServiceItemId < 1)
  ) {
    throw new ValidationError('Invalid bookingServiceItemId.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }

  return {
    requestType: BOOKING_CHANGE_REQUEST_TYPES[1],
    bookingServiceItemId,
    reason,
    requestedChanges: null,
  };
}

export function validateChangeRequestDecisionInput(data, { requireNotes = false } = {}) {
  const rawNotes = data && typeof data === 'object' ? data.responseNotes : null;
  if (rawNotes !== undefined && rawNotes !== null && typeof rawNotes !== 'string') {
    throw new ValidationError('responseNotes must be a string.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  const trimmed = typeof rawNotes === 'string' ? rawNotes.trim() : '';
  if (requireNotes && trimmed.length < 3) {
    throw new ValidationError('Decision notes (at least 3 characters) are required when declining.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  if (trimmed.length > 2000) {
    throw new ValidationError('responseNotes must not exceed 2000 characters.', {
      code: BOOKING_ERROR_CODES.VALIDATION_ERROR,
    });
  }
  return { responseNotes: trimmed || null };
}
