import { BOOKING_STATUSES, BOOKING_TRANSITIONS } from '../../db/models/Booking.js';

export { BOOKING_STATUSES, BOOKING_TRANSITIONS };

export const LEGACY_BOOKING_STATUSES = [
  'pending_partner_confirmation',
  'confirmed',
  'rejected',
  'completed',
  'cancelled',
];

export const LEGACY_BOOKING_TRANSITIONS = {
  pending_partner_confirmation: ['confirmed', 'rejected', 'cancelled'],
  confirmed: ['completed', 'cancelled'],
  rejected: [],
  completed: [],
  cancelled: [],
};

export const BOOKING_ERROR_CODES = {
  NOT_FOUND: 'BOOKING_NOT_FOUND',
  INVALID_STATUS: 'BOOKING_INVALID_STATUS',
  INVALID_QUOTATION: 'BOOKING_INVALID_QUOTATION',
  DUPLICATE_BOOKING: 'BOOKING_DUPLICATE',
  UNAUTHORIZED: 'BOOKING_UNAUTHORIZED',
  VALIDATION_ERROR: 'BOOKING_VALIDATION_ERROR',
  PAYMENT_ERROR: 'BOOKING_PAYMENT_ERROR',
};
