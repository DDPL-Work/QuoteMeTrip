export const COMMISSION_DEFAULT_RATE_PERCENT = 10.0;

export const COMMISSION_STATUSES = ['pending', 'confirmed', 'invoiced', 'paid', 'cancelled', 'waived'];

export const COMMISSION_TRANSITIONS = {
  pending: ['pending', 'confirmed', 'invoiced', 'paid', 'cancelled', 'waived'],
  confirmed: ['confirmed', 'invoiced', 'paid', 'cancelled', 'waived'],
  invoiced: ['invoiced', 'paid', 'cancelled', 'waived'],
  paid: ['paid'],
  cancelled: ['cancelled'],
  waived: ['waived'],
};

export const COMMISSION_ERROR_CODES = {
  NOT_FOUND: 'COMMISSION_NOT_FOUND',
  INVALID_STATUS: 'COMMISSION_INVALID_STATUS',
  VALIDATION_ERROR: 'COMMISSION_VALIDATION_ERROR',
};
