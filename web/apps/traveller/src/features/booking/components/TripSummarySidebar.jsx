import React, { useState } from 'react';
import {
  FiCalendar,
  FiChevronDown,
  FiChevronUp,
  FiDollarSign,
  FiLayers,
  FiMapPin,
  FiShield,
  FiUsers,
} from 'react-icons/fi';
import { useOptionalBookingRequest } from '../BookingRequestContext.jsx';

const SERVICE_LABELS = {
  full_package: 'Full Turkey Package',
  blue_cruise: 'Blue Cruise Charter',
  hotel_only: 'Hotel Reservation',
  vehicle_driver: 'Vehicle + Driver',
  guide_activities: 'Guide & Activities',
  airport_transfer: 'Airport Transfer',
};

export function TripSummarySidebar() {
  const ctx = useOptionalBookingRequest();
  const [mobileExpanded, setMobileExpanded] = useState(false);

  if (!ctx) return null;

  const { common = {}, selectedServices = [] } = ctx;
  const destinations = Array.isArray(common.destinations)
    ? common.destinations
        .map((d) => (typeof d === 'string' ? d : d?.cityName || d?.city || ''))
        .filter(Boolean)
    : [];
  const startDate = common.overallStartDate || '';
  const endDate = common.overallEndDate || '';
  const totalDays = Number(common.totalDays) || 0;
  const adults = Number(common.adultsCount) || 1;
  const children = Number(common.childrenCount) || 0;
  const currency = common.preferredCurrency || 'EUR';
  const budget = common.estimatedBudget || '';

  const travellersLabel =
    children > 0
      ? `${adults} Adult${adults === 1 ? '' : 's'}, ${children} Child${children === 1 ? '' : 'ren'}`
      : `${adults} Adult${adults === 1 ? '' : 's'}`;

  return (
    <aside className="qmt-trip-summary" aria-label="Trip summary">
      {/* Mobile collapsible toggle header */}
      <button
        type="button"
        className="qmt-trip-summary-mobile-toggle"
        onClick={() => setMobileExpanded((prev) => !prev)}
        aria-expanded={mobileExpanded}
      >
        <div style={{ minWidth: 0, textAlign: 'left' }}>
          <div style={{ fontWeight: 800, fontSize: '0.92rem', color: '#0C4E28' }}>
            Your Trip Summary
          </div>
          <div
            style={{
              fontSize: '0.78rem',
              color: '#4E5754',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {selectedServices.length} service{selectedServices.length === 1 ? '' : 's'} ·{' '}
            {travellersLabel}
            {totalDays > 0 ? ` · ${totalDays}d` : ''}
          </div>
        </div>
        {mobileExpanded ? (
          <FiChevronUp size={18} color="#0C4E28" />
        ) : (
          <FiChevronDown size={18} color="#0C4E28" />
        )}
      </button>

      <div className={`qmt-trip-summary-body ${mobileExpanded ? 'is-open' : ''}`}>
        <div className="qmt-trip-summary-header">
          <div style={{ fontSize: '0.72rem', fontWeight: 700, letterSpacing: '0.07em', textTransform: 'uppercase', color: '#FFDFB8' }}>
            Live Quote Request
          </div>
          <h3 style={{ margin: '0.2rem 0 0', fontSize: '1.1rem', fontWeight: 800, color: '#FFFFFF' }}>
            Your Trip Summary
          </h3>
        </div>

        <div className="qmt-trip-summary-content">
          {/* Services */}
          <div className="qmt-summary-row">
            <div className="qmt-summary-label">
              <FiLayers size={14} color="#0C4E28" aria-hidden="true" />
              <span>Selected Services</span>
            </div>
            {selectedServices.length > 0 ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', marginTop: '0.35rem' }}>
                {selectedServices.map((code) => (
                  <span key={code} className="qmt-summary-chip">
                    {SERVICE_LABELS[code] || code}
                  </span>
                ))}
              </div>
            ) : (
              <span className="qmt-summary-muted">None selected yet</span>
            )}
          </div>

          {/* Connected Route & Dates Timeline (Reference #4 structure, QuoteMeTrip palette) */}
          <div className="qmt-summary-row">
            <div className="qmt-summary-label">
              <FiCalendar size={14} color="#0C4E28" aria-hidden="true" />
              <span>Journey Timeline</span>
            </div>

            <div className="qmt-summary-timeline">
              <div className="qmt-timeline-node">
                <span className="qmt-timeline-dot is-start" aria-hidden="true" />
                <div className="qmt-timeline-copy">
                  <div className="qmt-timeline-date">
                    {startDate || 'Start date flexible'}
                  </div>
                  <div className="qmt-timeline-place">
                    {destinations[0] || 'Starting destination'}
                  </div>
                </div>
              </div>

              {destinations.length > 2 && (
                <div className="qmt-timeline-mid">
                  <FiMapPin size={12} color="#D96A00" aria-hidden="true" />
                  <span>{destinations.slice(1, -1).join(' → ')}</span>
                </div>
              )}

              <div className="qmt-timeline-node">
                <span className="qmt-timeline-dot is-end" aria-hidden="true" />
                <div className="qmt-timeline-copy">
                  <div className="qmt-timeline-date">
                    {endDate || (totalDays > 0 ? `${totalDays} days total` : 'End date flexible')}
                    {totalDays > 0 && (
                      <span className="qmt-summary-duration">{totalDays} days</span>
                    )}
                  </div>
                  <div className="qmt-timeline-place">
                    {destinations[destinations.length - 1] || 'Return destination'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Travellers */}
          <div className="qmt-summary-row">
            <div className="qmt-summary-label">
              <FiUsers size={14} color="#0C4E28" aria-hidden="true" />
              <span>Travellers</span>
            </div>
            <div className="qmt-summary-value">{travellersLabel}</div>
          </div>

          {/* Optional Budget */}
          {budget ? (
            <div className="qmt-summary-row">
              <div className="qmt-summary-label">
                <FiDollarSign size={14} color="#D96A00" aria-hidden="true" />
                <span>Approx. Budget</span>
              </div>
              <div className="qmt-summary-value">
                {currency} {budget}
              </div>
            </div>
          ) : null}

          <div className="qmt-summary-footer">
            <FiShield size={15} color="#147D33" aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>
              <strong>Free request · No obligation.</strong> Compare verified local agency proposals
              before deciding.
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}

export default TripSummarySidebar;
