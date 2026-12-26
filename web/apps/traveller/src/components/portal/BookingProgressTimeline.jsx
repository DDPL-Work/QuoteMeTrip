import React from 'react';
import { FiCheck } from 'react-icons/fi';

const REQUEST_STEPS = [
  { key: 'submitted', label: 'Submitted' },
  { key: 'review', label: 'Agency Review' },
  { key: 'quoted', label: 'Quotes Ready' },
  { key: 'selected', label: 'Offer Selected' },
  { key: 'confirmed', label: 'Confirmed' },
];

const BOOKING_STEPS = [
  { key: 'initiated', label: 'Booking Created' },
  { key: 'partner_review', label: 'Partner Review' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'payment', label: 'Payment Settled' },
  { key: 'completed', label: 'Completed' },
];

export function resolveRequestStageIndex(status = '', quotesCount = 0) {
  const s = String(status || '').toLowerCase();
  if (['job_created', 'completed', 'confirmed', 'booking_handoff'].includes(s)) return 4;
  if (['accepted', 'customer_selected'].includes(s)) return 3;
  if (['quoted', 'offers_ready'].includes(s) || quotesCount > 0) return 2;
  if (['under_review', 'partner_assigned', 'waiting_for_offers', 'in_progress'].includes(s)) return 1;
  if (['submitted', 'open'].includes(s)) return 0;
  return -1; // draft or cancelled
}

export function resolveBookingStageIndex(booking) {
  if (!booking) return 0;
  const s = String(booking.status || '').toLowerCase();
  if (s === 'completed') return 4;
  if (s === 'cancelled' || s === 'rejected' || booking.partnerRejectedAt) return -1;
  const settled = parseFloat(booking.outstandingBalance) <= 0 && parseFloat(booking.totalPaid) > 0;
  if (settled && booking.partnerConfirmedAt) return 3;
  if (booking.partnerConfirmedAt || s === 'confirmed') return 2;
  if (s === 'pending_partner_confirmation' || s === 'pending') return 1;
  return 0;
}

/**
 * Reusable horizontal lifecycle stepper inspired by Reference 2 (MMT)
 * styled strictly with QuoteMeTrip emerald (#0C4E28 / #147D33) and warm orange (#FC7C00).
 */
export function BookingProgressTimeline({
  mode = 'request',
  status = '',
  quotesCount = 0,
  booking = null,
  compact = false,
  steps: customSteps = null,
  activeIndex: customActiveIndex = null,
}) {
  const steps = customSteps || (mode === 'booking' ? BOOKING_STEPS : REQUEST_STEPS);
  const activeIdx =
    customActiveIndex !== null
      ? customActiveIndex
      : mode === 'booking'
        ? resolveBookingStageIndex(booking)
        : resolveRequestStageIndex(status, quotesCount);

  return (
    <div
      className={`qmt-stepper ${compact ? 'is-compact' : ''}`}
      role="list"
      aria-label={mode === 'booking' ? 'Booking progress' : 'Request progress'}
    >
      {steps.map((step, idx) => {
        const isDone = activeIdx >= 0 && idx < activeIdx;
        const isCurrent = activeIdx >= 0 && idx === activeIdx;
        const isLast = idx === steps.length - 1;
        return (
          <div
            key={step.key}
            role="listitem"
            className={`qmt-stepper-step ${isDone ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''}`}
          >
            <div className="qmt-stepper-track">
              <div className="qmt-stepper-dot" aria-hidden="true">
                {isDone ? <FiCheck size={compact ? 11 : 13} strokeWidth={3} /> : idx + 1}
              </div>
              {!isLast && (
                <div className={`qmt-stepper-line ${isDone ? 'is-done' : ''}`} aria-hidden="true" />
              )}
            </div>
            <span className="qmt-stepper-label">{step.label}</span>
          </div>
        );
      })}
    </div>
  );
}

export default BookingProgressTimeline;
