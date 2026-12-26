import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { StatusBadge, Button, Spinner } from '@troublefree/ui';
import {
  FiCalendar,
  FiCheckCircle,
  FiXCircle,
  FiClock,
  FiEye,
  FiX,
  FiAlertCircle,
  FiRefreshCw,
  FiMessageSquare,
  FiShield,
  FiMapPin,
  FiCompass,
  FiStar,
} from 'react-icons/fi';
import { bookingApi, messagingApi, apiClient } from '../lib/api.js';
import { BookingProgressTimeline } from '../components/portal/BookingProgressTimeline.jsx';
import { resolveDestinationImage } from '../components/portal/destinationMedia.js';
import { TripCelebrationModal } from '../components/TripCelebrationModal.jsx';

const CELEBRATED_BOOKINGS_KEY = 'qmt_celebrated_bookings';

function hasCelebratedBooking(bookingId) {
  try {
    const raw = window.localStorage.getItem(CELEBRATED_BOOKINGS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) && list.includes(Number(bookingId));
  } catch {
    return false;
  }
}

function markBookingCelebrated(bookingId) {
  try {
    const raw = window.localStorage.getItem(CELEBRATED_BOOKINGS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const next = Array.isArray(list) ? list : [];
    if (!next.includes(Number(bookingId))) {
      next.push(Number(bookingId));
      window.localStorage.setItem(CELEBRATED_BOOKINGS_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage errors
  }
}

export function TravellerBookingsPage() {
  const navigate = useNavigate();

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [selectedBooking, setSelectedBooking] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [messagingInProgress, setMessagingInProgress] = useState(false);
  const [changeRequests, setChangeRequests] = useState([]);
  const [paymentLedger, setPaymentLedger] = useState(null);
  const [crSubmitting, setCrSubmitting] = useState(false);
  const [crError, setCrError] = useState(null);
  const [crSuccess, setCrSuccess] = useState(null);
  const [crType, setCrType] = useState('modification');
  const [crReason, setCrReason] = useState('');
  const [crStartDate, setCrStartDate] = useState('');
  const [crEndDate, setCrEndDate] = useState('');
  const [crServiceItemId, setCrServiceItemId] = useState('');

  // Traveller Rating modal state
  const [ratingBooking, setRatingBooking] = useState(null);
  const [ratingValue, setRatingValue] = useState(0);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewComment, setReviewComment] = useState('');
  const [ratingSubmitting, setRatingSubmitting] = useState(false);
  const [ratingError, setRatingError] = useState(null);
  const [ratingSuccess, setRatingSuccess] = useState(null);
  const [ratedBookingIds, setRatedBookingIds] = useState({});
  const [celebration, setCelebration] = useState(null);

  const STAR_LABELS = {
    1: 'Poor',
    2: 'Fair',
    3: 'Good',
    4: 'Very Good',
    5: 'Excellent',
  };

  const resolvePartnerName = (partner) =>
    partner?.agencyName || partner?.name || partner?.companyName || 'Verified Local Partner';

  const resolveBookingDestination = (booking) => {
    if (booking?.destinationLabel && String(booking.destinationLabel).trim()) {
      return String(booking.destinationLabel).trim();
    }
    const formatWithCountry = (cities, country) => {
      const unique = Array.from(new Set(cities.map((c) => String(c || '').trim()).filter(Boolean)));
      const cleanCountry = String(country || '').trim();
      if (unique.length === 0) return cleanCountry || 'Türkiye';
      const joined = unique.join(' → ');
      if (!cleanCountry || joined.toLowerCase().includes(cleanCountry.toLowerCase())) return joined;
      return `${joined}, ${cleanCountry}`;
    };
    const qDests = Array.isArray(booking?.quoteRequest?.destinations)
      ? [...booking.quoteRequest.destinations].sort(
          (a, b) => Number(a?.orderIndex ?? 0) - Number(b?.orderIndex ?? 0),
        )
      : [];
    if (qDests.length > 0) {
      const cities = qDests.map((d) => d?.city || d?.cityName).filter(Boolean);
      const country = qDests.find((d) => d?.country)?.country || 'Türkiye';
      if (cities.length > 0) return formatWithCountry(cities, country);
    }
    const summary = Array.isArray(booking?.destinationsSummary)
      ? booking.destinationsSummary.map((d) => String(d || '').trim()).filter(Boolean)
      : [];
    if (summary.length > 0) {
      const joined = summary.join(' → ');
      return joined.includes(',') ? joined : formatWithCountry(summary, 'Türkiye');
    }
    const routeDest = booking?.travelRequest?.route?.finalDestination;
    if (routeDest && String(routeDest).trim()) {
      const destText = String(routeDest).trim();
      return destText.includes(',') ? destText : `${destText}, Türkiye`;
    }
    if (booking?.quoteRequest?.destination && String(booking.quoteRequest.destination).trim()) {
      return String(booking.quoteRequest.destination).trim();
    }
    if (booking?.quoteRequest?.title && String(booking.quoteRequest.title).trim()) {
      return String(booking.quoteRequest.title).trim();
    }
    return 'Türkiye';
  };

  const resolveBookingRoute = (booking) => {
    if (booking?.routeSummary && (booking.routeSummary.startLocation || booking.routeSummary.finalDestination || booking.routeSummary.stops?.length)) {
      return booking.routeSummary;
    }
    const route = booking?.travelRequest?.route;
    const rawStops = Array.isArray(route?.stops)
      ? [...route.stops].sort((a, b) => Number(a?.sequence ?? 0) - Number(b?.sequence ?? 0))
      : [];
    if (rawStops.length > 0) {
      const startLocation =
        rawStops.find((s) => s?.stopType === 'start')?.locationName ||
        route?.startLocation ||
        rawStops[0]?.locationName ||
        null;
      const finalDestination =
        [...rawStops].reverse().find((s) => s?.stopType === 'final')?.locationName ||
        route?.finalDestination ||
        rawStops[rawStops.length - 1]?.locationName ||
        null;
      const stops = rawStops
        .filter((s) => s?.stopType === 'intermediate')
        .map((s) => s?.locationName)
        .filter(Boolean);
      return { startLocation, stops, finalDestination };
    }
    if (route?.startLocation || route?.finalDestination) {
      return {
        startLocation: route?.startLocation || null,
        stops: [],
        finalDestination: route?.finalDestination || null,
      };
    }
    const qDests = Array.isArray(booking?.quoteRequest?.destinations)
      ? [...booking.quoteRequest.destinations].sort(
          (a, b) => Number(a?.orderIndex ?? 0) - Number(b?.orderIndex ?? 0),
        )
      : [];
    if (qDests.length > 1) {
      const labels = qDests.map((d) => d?.city || d?.cityName || d?.country).filter(Boolean);
      return {
        startLocation: labels[0] || null,
        stops: labels.slice(1, -1),
        finalDestination: labels[labels.length - 1] || null,
      };
    }
    return null;
  };

  const handleSubmitBookingRating = async (e) => {
    e.preventDefault();
    if (!ratingBooking || ratingSubmitting || ratingValue < 1 || ratingValue > 5) return;
    setRatingSubmitting(true);
    setRatingError(null);
    setRatingSuccess(null);
    try {
      const res = await apiClient.http.post(`/api/v1/bookings/${ratingBooking.id}/rating`, {
        rating: ratingValue,
        title: reviewTitle.trim() || undefined,
        comment: reviewComment.trim() || undefined,
      });
      const payload = res?.data?.data || res?.data || {};
      const shouldCelebrate =
        Boolean(payload.celebrationEligible) &&
        ratingValue > 4 &&
        String(ratingBooking.status || '').toLowerCase() === 'completed' &&
        !hasCelebratedBooking(ratingBooking.id);

      setRatedBookingIds((prev) => ({ ...prev, [ratingBooking.id]: ratingValue }));
      setRatingSuccess(`Thank you! You rated this trip ${ratingValue}/5 (${STAR_LABELS[ratingValue]}).`);
      if (shouldCelebrate) {
        markBookingCelebrated(ratingBooking.id);
        setCelebration({
          destination: resolveBookingDestination(ratingBooking),
          agencyName: resolvePartnerName(ratingBooking.partner),
          rating: ratingValue,
        });
      }
      setRatingBooking(null);
      setRatingValue(0);
      setReviewTitle('');
      setReviewComment('');
    } catch (err) {
      setRatingError(
        err?.response?.data?.message || err?.message || 'Unable to submit rating right now.',
      );
    } finally {
      setRatingSubmitting(false);
    }
  };

  const loadBookings = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await bookingApi.listBookings();
      const data = res?.bookings ? res : res?.data || {};
      setBookings(Array.isArray(res) ? res : data.bookings || []);
    } catch (err) {
      setError(err.message || 'Failed to load bookings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const openBookingDetail = async (id) => {
    try {
      setDetailLoading(true);
      setCrError(null);
      setCrSuccess(null);
      const [res, crs, payRes] = await Promise.all([
        bookingApi.getBookingById(id),
        bookingApi.listBookingChangeRequests(id).catch(() => []),
        bookingApi.getBookingPayments(id).catch(() => null),
      ]);
      const b = res?.booking || res?.data || res;
      setSelectedBooking(b);
      setChangeRequests(Array.isArray(crs) ? crs : []);
      setPaymentLedger(payRes);
    } catch (err) {
      setError(err.message || 'Could not load booking details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleSubmitChangeRequest = async (e) => {
    e.preventDefault();
    if (!selectedBooking || crSubmitting) return;
    if (crReason.trim().length < 3) {
      setCrError('Please provide a reason of at least 3 characters.');
      return;
    }
    try {
      setCrSubmitting(true);
      setCrError(null);
      setCrSuccess(null);
      const serviceItemIdNum = crServiceItemId ? Number(crServiceItemId) : null;
      if (crType === 'modification') {
        const requestedChanges = {};
        if (crStartDate) requestedChanges.startDate = crStartDate;
        if (crEndDate) requestedChanges.endDate = crEndDate;
        if (Object.keys(requestedChanges).length === 0) {
          requestedChanges.notes = crReason.trim();
        }
        await bookingApi.createModificationRequest(selectedBooking.id, {
          reason: crReason.trim(),
          requestedChanges,
          ...(serviceItemIdNum ? { bookingServiceItemId: serviceItemIdNum } : {}),
        });
        setCrSuccess('Modification request submitted.');
      } else {
        await bookingApi.createCancellationRequest(selectedBooking.id, {
          reason: crReason.trim(),
          ...(serviceItemIdNum ? { bookingServiceItemId: serviceItemIdNum } : {}),
        });
        setCrSuccess('Cancellation request submitted.');
      }
      setCrReason('');
      setCrStartDate('');
      setCrEndDate('');
      await openBookingDetail(selectedBooking.id);
      loadBookings();
    } catch (err) {
      setCrError(err.message || 'Failed to submit change request.');
    } finally {
      setCrSubmitting(false);
    }
  };

  const handleWithdrawChangeRequest = async (changeRequestId) => {
    if (!selectedBooking || crSubmitting) return;
    try {
      setCrSubmitting(true);
      setCrError(null);
      await bookingApi.withdrawChangeRequest(selectedBooking.id, changeRequestId, {
        responseNotes: 'Withdrawn by traveller',
      });
      setCrSuccess('Change request withdrawn.');
      await openBookingDetail(selectedBooking.id);
      loadBookings();
    } catch (err) {
      setCrError(err.message || 'Failed to withdraw change request.');
    } finally {
      setCrSubmitting(false);
    }
  };

  const handleMessageAgency = async (booking) => {
    if (!booking) return;
    try {
      setMessagingInProgress(true);
      const res = await messagingApi.createConversation({
        ...(booking.travelRequestId ? { travelRequestId: booking.travelRequestId } : {}),
        ...(booking.quoteRequestId ? { quoteRequestId: booking.quoteRequestId } : {}),
        agencyId: booking.partnerId,
      });
      const convId = res.conversation?.id || res.id || res.data?.id;
      if (convId) {
        navigate(`/messages/${convId}`);
      } else {
        navigate('/messages');
      }
    } catch {
      navigate('/messages');
    } finally {
      setMessagingInProgress(false);
    }
  };

  const formatCurrency = (amt, curr = 'USD') => {
    const val = parseFloat(amt) || 0;
    return `${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${curr}`;
  };

  return (
    <div className="qmt-portal-wrap" style={{ paddingBottom: '2rem' }}>
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div>
          <span className="qmt-sec-badge">CONFIRMED & UPCOMING</span>
          <h1 style={{ fontSize: 'clamp(1.5rem, 3vw, 2rem)', fontWeight: 800, color: 'var(--qmt-text)', margin: '4px 0 2px' }}>
            My Bookings
          </h1>
          <p style={{ color: 'var(--qmt-muted)', margin: 0, fontSize: '0.92rem' }}>
            Track reservations, partner confirmations, payment balance, and agreed package details.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="qmt-btn-outline-emerald"
            onClick={loadBookings}
            disabled={loading}
          >
            <FiRefreshCw size={14} /> Refresh
          </button>
          <Link to="/plan-trip" className="qmt-btn-orange">
            <FiCompass size={15} /> Plan a Trip
          </Link>
        </div>
      </div>

      {ratingSuccess && (
        <div
          role="status"
          style={{
            padding: '12px 16px',
            borderRadius: '12px',
            background: '#EAF5ED',
            border: '1px solid #86EFAC',
            color: '#0C4E28',
            fontWeight: 700,
            fontSize: '0.88rem',
          }}
        >
          {ratingSuccess}
        </div>
      )}

      {/* Bookings Cards */}
      {loading ? (
        <div className="qmt-explorer-card" style={{ padding: '3.5rem', textAlign: 'center' }}>
          <Spinner />
          <p style={{ marginTop: '0.75rem', color: 'var(--qmt-muted)' }}>Loading your bookings...</p>
        </div>
      ) : error ? (
        <div className="qmt-explorer-card" style={{ padding: '2rem', color: '#dc2626', textAlign: 'center' }}>
          <FiAlertCircle size={28} style={{ marginBottom: '8px' }} />
          <p>{error}</p>
        </div>
      ) : bookings.length === 0 ? (
        <div className="qmt-explorer-card" style={{ padding: '3.5rem 1.5rem', textAlign: 'center' }}>
          <FiCalendar size={42} style={{ color: '#94a3b8', marginBottom: '12px' }} />
          <h2 style={{ fontSize: '1.2rem', fontWeight: 800, margin: 0, color: 'var(--qmt-text)' }}>
            No active bookings found
          </h2>
          <p style={{ fontSize: '0.9rem', color: 'var(--qmt-muted)', maxWidth: '420px', margin: '8px auto 18px' }}>
            When you accept a quotation from one of our verified local partners, your booking reference and confirmation timeline will appear here.
          </p>
          <button type="button" className="qmt-btn-orange" onClick={() => navigate('/plan-trip')}>
            Plan a Trip
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          {bookings.map((b, idx) => {
            const agencyName = resolvePartnerName(b.partner);
            const dest = resolveBookingDestination(b);
            const routeInfo = resolveBookingRoute(b);
            const img = resolveDestinationImage(`${dest} ${b.quoteRequest?.title || ''}`, idx);
            const settled = parseFloat(b.outstandingBalance) <= 0;
            const isCompleted = String(b.status || '').toLowerCase() === 'completed';
            const existingScore = ratedBookingIds[b.id];

            return (
              <article key={b.id} className="qmt-req-card">
                <div className="qmt-req-thumb">
                  <img src={img} alt={dest} loading="lazy" />
                  <div className="qmt-media-pills">
                    <span className="qmt-pill is-emerald">{b.bookingReference}</span>
                  </div>
                </div>

                <div className="qmt-req-body">
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '12px',
                      flexWrap: 'wrap',
                    }}
                  >
                    <div>
                      <h2 className="qmt-trip-title" style={{ fontSize: '1.18rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <FiMapPin size={16} color="#147D33" /> {dest}
                      </h2>
                      {routeInfo && (routeInfo.startLocation || routeInfo.stops?.length > 0 || routeInfo.finalDestination) && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            flexWrap: 'wrap',
                            gap: '6px',
                            marginTop: '6px',
                            fontSize: '0.8rem',
                            color: 'var(--qmt-text)',
                          }}
                        >
                          {routeInfo.startLocation && (
                            <span style={{ background: '#EAF5ED', color: '#0C4E28', padding: '2px 8px', borderRadius: '999px', fontWeight: 700 }}>
                              Start: {routeInfo.startLocation}
                            </span>
                          )}
                          {Array.isArray(routeInfo.stops) && routeInfo.stops.map((stop, sIdx) => (
                            <span key={`${stop}-${sIdx}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                              <span style={{ color: '#94a3b8' }}>→</span>
                              <span style={{ background: '#FFF7ED', color: '#9A3412', padding: '2px 8px', borderRadius: '999px', fontWeight: 600 }}>
                                Stop {sIdx + 1}: {stop}
                              </span>
                            </span>
                          ))}
                          {routeInfo.finalDestination && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                              {routeInfo.startLocation && <span style={{ color: '#94a3b8' }}>→</span>}
                              <span style={{ background: '#F1F5F9', color: '#0F172A', padding: '2px 8px', borderRadius: '999px', fontWeight: 700 }}>
                                Final: {routeInfo.finalDestination}
                              </span>
                            </span>
                          )}
                        </div>
                      )}
                      <div className="qmt-trip-meta" style={{ marginTop: '4px' }}>
                        <span>
                          <FiShield size={13} color="#147D33" /> {agencyName}
                        </span>
                        <span>
                          {b.partnerConfirmedAt ? (
                            <span style={{ color: '#147D33', fontWeight: 700 }}>
                              <FiCheckCircle size={13} /> Partner Confirmed
                            </span>
                          ) : b.partnerRejectedAt ? (
                            <span style={{ color: '#b91c1c', fontWeight: 700 }}>
                              <FiXCircle size={13} /> Declined
                            </span>
                          ) : (
                            <span style={{ color: '#d97706', fontWeight: 700 }}>
                              <FiClock size={13} /> Awaiting Confirmation
                            </span>
                          )}
                        </span>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right' }}>
                      <StatusBadge status={b.status} />
                      <div style={{ fontSize: '1.25rem', fontWeight: 900, color: 'var(--qmt-emerald)', marginTop: '6px' }}>
                        {formatCurrency(b.totalAmount, b.currency)}
                      </div>
                      <div style={{ fontSize: '0.75rem', fontWeight: 700, color: settled ? '#147D33' : '#b45309' }}>
                        {settled ? 'Fully Settled' : `Balance: ${formatCurrency(b.outstandingBalance, b.currency)}`}
                      </div>
                    </div>
                  </div>

                  <BookingProgressTimeline mode="booking" booking={b} compact />

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'flex-end',
                      alignItems: 'center',
                      gap: '8px',
                      flexWrap: 'wrap',
                      paddingTop: '0.6rem',
                      borderTop: '1px solid rgba(12,78,40,0.08)',
                    }}
                  >
                    {isCompleted && existingScore ? (
                      <span className="qmt-pill is-emerald" style={{ minHeight: '34px', padding: '4px 12px' }}>
                        <FiStar size={13} style={{ fill: '#FDE68A', stroke: '#FDE68A' }} /> Reviewed ({existingScore}/5)
                      </span>
                    ) : isCompleted ? (
                      <button
                        type="button"
                        className="qmt-btn-emerald"
                        style={{ minHeight: '38px', padding: '6px 14px', fontSize: '0.84rem' }}
                        onClick={() => {
                          setRatingError(null);
                          setRatingValue(0);
                          setReviewTitle('');
                          setReviewComment('');
                          setRatingBooking(b);
                        }}
                      >
                        <FiStar size={14} /> Rate Your Experience
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="qmt-btn-outline-emerald"
                      style={{ minHeight: '38px', padding: '6px 14px' }}
                      disabled={messagingInProgress}
                      onClick={() => handleMessageAgency(b)}
                    >
                      <FiMessageSquare size={14} /> Contact Agency
                    </button>
                    <button
                      type="button"
                      className="qmt-btn-orange"
                      style={{ minHeight: '38px', padding: '6px 16px', fontSize: '0.84rem' }}
                      onClick={() => openBookingDetail(b.id)}
                    >
                      <FiEye size={14} /> View Details
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {detailLoading && (
        <div className="qmt-explorer-card" style={{ padding: '12px 16px', color: 'var(--qmt-muted)', fontSize: '0.88rem' }}>
          Loading booking details...
        </div>
      )}

      {/* Booking Details Modal */}
      {selectedBooking && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(7, 51, 26, 0.62)',
            backdropFilter: 'blur(3px)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '20px',
              maxWidth: '860px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 24px 48px -12px rgba(7, 51, 26, 0.35)',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid var(--qmt-border)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                position: 'sticky',
                top: 0,
                background: '#ffffff',
                zIndex: 10,
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: '1.3rem', fontWeight: 800, color: 'var(--qmt-emerald)' }}>
                    {selectedBooking.bookingReference}
                  </h2>
                  <StatusBadge status={selectedBooking.status} />
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--qmt-muted)', marginTop: '2px' }}>
                  Booking initiated on {new Date(selectedBooking.createdAt).toLocaleString()}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                aria-label="Close booking details"
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: '6px' }}
              >
                <FiX size={22} />
              </button>
            </div>

            {/* Modal Body */}
            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <BookingProgressTimeline mode="booking" booking={selectedBooking} />

              {/* Partner Confirmation Callout */}
              <div
                style={{
                  padding: '1.15rem',
                  borderRadius: '14px',
                  border: '1px solid',
                  borderColor: selectedBooking.partnerConfirmedAt
                    ? '#bbf7d0'
                    : selectedBooking.partnerRejectedAt
                      ? '#fecaca'
                      : '#fde68a',
                  background: selectedBooking.partnerConfirmedAt
                    ? '#f0fdf4'
                    : selectedBooking.partnerRejectedAt
                      ? '#fef2f2'
                      : '#fffbeb',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                  <div>
                    <div
                      style={{
                        fontWeight: 800,
                        fontSize: '0.98rem',
                        color: selectedBooking.partnerConfirmedAt
                          ? '#166534'
                          : selectedBooking.partnerRejectedAt
                            ? '#991b1b'
                            : '#92400e',
                      }}
                    >
                      {selectedBooking.partnerConfirmedAt
                        ? 'Partner Confirmed Reservation'
                        : selectedBooking.partnerRejectedAt
                          ? 'Booking Declined by Partner'
                          : 'Awaiting Partner Confirmation'}
                    </div>
                    <div style={{ fontSize: '0.84rem', marginTop: '2px', color: '#475569' }}>
                      {selectedBooking.partnerConfirmedAt
                        ? `The local agency verified availability on ${new Date(selectedBooking.partnerConfirmedAt).toLocaleDateString()}.`
                        : selectedBooking.partnerRejectedAt
                          ? `Reason provided: ${selectedBooking.rejectionReason}`
                          : 'The agency has received your booking handoff and is finalizing availability.'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="qmt-btn-outline-emerald"
                    style={{ minHeight: '36px', padding: '6px 12px' }}
                    disabled={messagingInProgress}
                    onClick={() => handleMessageAgency(selectedBooking)}
                  >
                    <FiMessageSquare size={14} /> Chat with Partner
                  </button>
                </div>
              </div>

              {/* Trip Route Summary (Start -> Stops -> Final) */}
              {(() => {
                const detailRoute = resolveBookingRoute(selectedBooking);
                if (!detailRoute || (!detailRoute.startLocation && !detailRoute.stops?.length && !detailRoute.finalDestination)) {
                  return null;
                }
                return (
                  <div style={{ border: '1px solid var(--qmt-border)', borderRadius: '14px', padding: '1rem 1.15rem', background: '#FFFFFF' }}>
                    <h3 style={{ margin: '0 0 10px 0', fontSize: '0.95rem', fontWeight: 800, color: 'var(--qmt-text)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <FiMapPin style={{ color: 'var(--qmt-emerald)' }} /> Trip Route
                    </h3>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', fontSize: '0.85rem' }}>
                      {detailRoute.startLocation && (
                        <span style={{ background: '#EAF5ED', color: '#0C4E28', padding: '4px 10px', borderRadius: '999px', fontWeight: 700 }}>
                          Start: {detailRoute.startLocation}
                        </span>
                      )}
                      {Array.isArray(detailRoute.stops) && detailRoute.stops.map((stop, sIdx) => (
                        <span key={`${stop}-${sIdx}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ color: '#94a3b8' }}>→</span>
                          <span style={{ background: '#FFF7ED', color: '#9A3412', padding: '4px 10px', borderRadius: '999px', fontWeight: 600 }}>
                            Stop {sIdx + 1}: {stop}
                          </span>
                        </span>
                      ))}
                      {detailRoute.finalDestination && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                          {detailRoute.startLocation && <span style={{ color: '#94a3b8' }}>→</span>}
                          <span style={{ background: '#F1F5F9', color: '#0F172A', padding: '4px 10px', borderRadius: '999px', fontWeight: 700 }}>
                            Final: {detailRoute.finalDestination}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Partner Contact Card */}
              {selectedBooking.partner && (
                <div style={{ border: '1px solid var(--qmt-border)', borderRadius: '14px', padding: '1.15rem', background: 'var(--qmt-cream)' }}>
                  <h3 style={{ margin: '0 0 10px 0', fontSize: '0.95rem', fontWeight: 800, color: 'var(--qmt-text)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <FiShield style={{ color: 'var(--qmt-emerald)' }} /> Assigned Partner Agency
                  </h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', fontSize: '0.86rem' }}>
                    <div>
                      <div style={{ color: 'var(--qmt-muted)', fontSize: '0.74rem' }}>Agency Name</div>
                      <div style={{ fontWeight: 700, color: 'var(--qmt-text)' }}>
                        {resolvePartnerName(selectedBooking.partner)}
                      </div>
                    </div>
                    {(selectedBooking.partner.businessEmail || selectedBooking.partner.email) && (
                      <div>
                        <div style={{ color: 'var(--qmt-muted)', fontSize: '0.74rem' }}>Email</div>
                        <div style={{ color: 'var(--qmt-text)' }}>
                          {selectedBooking.partner.businessEmail || selectedBooking.partner.email}
                        </div>
                      </div>
                    )}
                    {selectedBooking.partner.phone && (
                      <div>
                        <div style={{ color: 'var(--qmt-muted)', fontSize: '0.74rem' }}>Phone</div>
                        <div style={{ color: 'var(--qmt-text)' }}>{selectedBooking.partner.phone}</div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Pricing Reconciliation */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', padding: '1.15rem', background: '#fff', border: '1px solid var(--qmt-border)', borderRadius: '14px' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--qmt-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                    Agreed Total Price
                  </div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 800, color: 'var(--qmt-emerald)', marginTop: '4px' }}>
                    {formatCurrency(selectedBooking.totalAmount, selectedBooking.currency)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--qmt-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                    Total Paid / Recorded
                  </div>
                  <div style={{ fontSize: '1.3rem', fontWeight: 800, color: '#147D33', marginTop: '4px' }}>
                    {formatCurrency(selectedBooking.totalPaid, selectedBooking.currency)}
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--qmt-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                    Outstanding Balance
                  </div>
                  <div
                    style={{
                      fontSize: '1.3rem',
                      fontWeight: 800,
                      color: parseFloat(selectedBooking.outstandingBalance) <= 0 ? '#147D33' : '#b45309',
                      marginTop: '4px',
                    }}
                  >
                    {parseFloat(selectedBooking.outstandingBalance) <= 0
                      ? 'Settled'
                      : formatCurrency(selectedBooking.outstandingBalance, selectedBooking.currency)}
                  </div>
                </div>
              </div>

              {/* Payments History */}
              {selectedBooking.payments && selectedBooking.payments.length > 0 && (
                <div style={{ border: '1px solid var(--qmt-border)', borderRadius: '14px', padding: '1.15rem', overflowX: 'auto' }}>
                  <h3 style={{ margin: '0 0 10px 0', fontSize: '0.98rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
                    Payment History
                  </h3>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem', minWidth: '480px' }}>
                    <thead>
                      <tr style={{ background: 'var(--qmt-cream)', borderBottom: '1px solid var(--qmt-border)', color: 'var(--qmt-muted)' }}>
                        <th style={{ padding: '8px', textAlign: 'left' }}>Reference</th>
                        <th style={{ padding: '8px', textAlign: 'left' }}>Type</th>
                        <th style={{ padding: '8px', textAlign: 'left' }}>Method</th>
                        <th style={{ padding: '8px', textAlign: 'left' }}>Amount</th>
                        <th style={{ padding: '8px', textAlign: 'left' }}>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedBooking.payments.map((p) => (
                        <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f2' }}>
                          <td style={{ padding: '8px', fontWeight: 700 }}>{p.paymentReference}</td>
                          <td style={{ padding: '8px', textTransform: 'capitalize' }}>{p.paymentType}</td>
                          <td style={{ padding: '8px', textTransform: 'capitalize' }}>{p.paymentMethod.replace('_', ' ')}</td>
                          <td style={{ padding: '8px', fontWeight: 700, color: p.paymentType === 'refund' ? '#b91c1c' : '#147D33' }}>
                            {p.paymentType === 'refund' ? '-' : '+'}
                            {formatCurrency(p.amount, p.currency)}
                          </td>
                          <td style={{ padding: '8px', color: 'var(--qmt-muted)' }}>
                            {new Date(p.paymentDate || p.createdAt).toLocaleDateString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Service Items */}
              {selectedBooking.serviceItems && selectedBooking.serviceItems.length > 0 && (
                <div style={{ border: '1px solid var(--qmt-border)', borderRadius: '14px', padding: '1.15rem' }}>
                  <h3 style={{ margin: '0 0 10px 0', fontSize: '0.98rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
                    Booked Services & Completion Status
                  </h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {selectedBooking.serviceItems.map((item) => (
                      <div
                        key={item.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '10px 12px',
                          background: 'var(--qmt-cream)',
                          borderRadius: '10px',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <div style={{ fontWeight: 700, color: 'var(--qmt-emerald)', textTransform: 'capitalize' }}>
                            {String(item.serviceType || '').replace(/_/g, ' ')}
                          </div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--qmt-muted)' }}>
                            {item.destinationCity ? `${item.destinationCity} · ` : ''}
                            {item.startDate || 'Flexible dates'}
                            {item.passengerCount ? ` · ${item.passengerCount} pax` : ''}
                          </div>
                        </div>
                        <StatusBadge status={item.serviceStatus} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Payment Ledger Notice */}
              <div
                style={{
                  padding: '10px 14px',
                  background: '#E5F2EA',
                  border: '1px solid rgba(12,78,40,0.2)',
                  borderRadius: '10px',
                  fontSize: '0.82rem',
                  color: '#0C4E28',
                }}
              >
                <strong>Payment Status ({paymentLedger?.summary?.paymentStatus || selectedBooking.paymentStatus || 'unpaid'}):</strong>{' '}
                Payments are tracked via verified bank transfer / manual settlement ledger. Online card checkout is not yet enabled.
              </div>

              {/* Modification & Cancellation Requests */}
              <div style={{ border: '1px solid var(--qmt-border)', borderRadius: '14px', padding: '1.15rem' }}>
                <h3 style={{ margin: '0 0 10px 0', fontSize: '0.98rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
                  Modification & Cancellation Requests
                </h3>
                {crError && (
                  <div style={{ padding: '8px 10px', background: '#fef2f2', color: '#991b1b', borderRadius: '8px', marginBottom: '10px', fontSize: '0.82rem' }}>
                    {crError}
                  </div>
                )}
                {crSuccess && (
                  <div style={{ padding: '8px 10px', background: '#ecfdf5', color: '#065f46', borderRadius: '8px', marginBottom: '10px', fontSize: '0.82rem' }}>
                    {crSuccess}
                  </div>
                )}
                {changeRequests.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
                    {changeRequests.map((cr) => (
                      <div
                        key={cr.id}
                        style={{
                          padding: '10px 12px',
                          background: 'var(--qmt-cream)',
                          borderRadius: '10px',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: '8px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div style={{ fontSize: '0.84rem' }}>
                          <strong style={{ textTransform: 'capitalize' }}>{cr.requestType}</strong>{' '}
                          <StatusBadge status={cr.status} />
                          <div style={{ color: '#475569', marginTop: '4px' }}>{cr.reason}</div>
                          {cr.responseNotes && (
                            <div style={{ color: 'var(--qmt-muted)', fontSize: '0.78rem', marginTop: '2px' }}>
                              Decision note: {cr.responseNotes}
                            </div>
                          )}
                        </div>
                        {cr.status === 'pending' && (
                          <Button variant="outline" disabled={crSubmitting} onClick={() => handleWithdrawChangeRequest(cr.id)}>
                            Withdraw
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
                {!['rejected', 'completed', 'cancelled'].includes(selectedBooking.status) && (
                  <form onSubmit={handleSubmitChangeRequest} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '8px' }}>
                      <select
                        aria-label="Request Type"
                        value={crType}
                        onChange={(e) => setCrType(e.target.value)}
                        style={{ padding: '8px', borderRadius: '8px', border: '1px solid var(--qmt-border-strong)' }}
                      >
                        <option value="modification">Request Modification</option>
                        <option value="cancellation">Request Cancellation</option>
                      </select>
                      {selectedBooking.serviceItems && selectedBooking.serviceItems.length > 0 && (
                        <select
                          aria-label="Target Service Item"
                          value={crServiceItemId}
                          onChange={(e) => setCrServiceItemId(e.target.value)}
                          style={{ padding: '8px', borderRadius: '8px', border: '1px solid var(--qmt-border-strong)' }}
                        >
                          <option value="">Whole Booking</option>
                          {selectedBooking.serviceItems.map((it) => (
                            <option key={it.id} value={it.id}>
                              {String(it.serviceType || '').replace(/_/g, ' ')} (#{it.id})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    {crType === 'modification' && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                        <input
                          type="date"
                          aria-label="Requested Start Date"
                          value={crStartDate}
                          onChange={(e) => setCrStartDate(e.target.value)}
                          style={{ padding: '8px', borderRadius: '8px', border: '1px solid var(--qmt-border-strong)' }}
                        />
                        <input
                          type="date"
                          aria-label="Requested End Date"
                          value={crEndDate}
                          onChange={(e) => setCrEndDate(e.target.value)}
                          style={{ padding: '8px', borderRadius: '8px', border: '1px solid var(--qmt-border-strong)' }}
                        />
                      </div>
                    )}
                    <textarea
                      rows="2"
                      required
                      aria-label="Change Request Reason"
                      placeholder="Describe your modification or cancellation reason..."
                      value={crReason}
                      onChange={(e) => setCrReason(e.target.value)}
                      style={{ padding: '8px', borderRadius: '8px', border: '1px solid var(--qmt-border-strong)', fontSize: '0.85rem' }}
                    />
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <Button type="submit" variant="outline" disabled={crSubmitting || crReason.trim().length < 3}>
                        {crSubmitting ? 'Submitting...' : `Submit ${crType === 'modification' ? 'Modification' : 'Cancellation'} Request`}
                      </Button>
                    </div>
                  </form>
                )}
              </div>

              {/* Status History */}
              {selectedBooking.statusHistories && selectedBooking.statusHistories.length > 0 && (
                <div style={{ border: '1px solid var(--qmt-border)', borderRadius: '14px', padding: '1.15rem' }}>
                  <h3 style={{ margin: '0 0 10px 0', fontSize: '0.98rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
                    Booking History
                  </h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.82rem' }}>
                    {selectedBooking.statusHistories.map((h) => (
                      <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: 'var(--qmt-cream)', borderRadius: '8px', flexWrap: 'wrap', gap: '6px' }}>
                        <span>
                          <strong>{h.fromStatus || 'created'}</strong> → <strong>{h.toStatus}</strong>
                          {h.reason ? ` (${h.reason})` : ''}
                        </span>
                        <span style={{ color: 'var(--qmt-muted)' }}>
                          {h.createdAt ? new Date(h.createdAt).toLocaleString() : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Rate Your Experience Modal */}
      {ratingBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rate Your Experience"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(7, 51, 26, 0.62)',
            backdropFilter: 'blur(3px)',
            zIndex: 1100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
          }}
          onClick={() => !ratingSubmitting && setRatingBooking(null)}
        >
          <form
            onSubmit={handleSubmitBookingRating}
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#FFFFFF',
              borderRadius: '20px',
              maxWidth: '480px',
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 24px 48px -12px rgba(7, 51, 26, 0.35)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', marginBottom: '0.75rem' }}>
              <div>
                <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
                  How was your travel experience?
                </h2>
                <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--qmt-muted)' }}>
                  Your feedback helps other travellers choose trusted local agencies.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close rating modal"
                onClick={() => !ratingSubmitting && setRatingBooking(null)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: '4px' }}
              >
                <FiX size={20} />
              </button>
            </div>

            <div style={{ padding: '10px 12px', borderRadius: '12px', background: 'var(--qmt-cream)', border: '1px solid var(--qmt-border)', fontSize: '0.84rem', marginBottom: '1.15rem' }}>
              <div><strong>Booking:</strong> {ratingBooking.bookingReference}</div>
              <div><strong>Agency:</strong> {resolvePartnerName(ratingBooking.partner)}</div>
            </div>

            <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
              <div style={{ display: 'inline-flex', gap: '8px' }} role="group" aria-label="Star rating">
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = star <= ratingValue;
                  return (
                    <button
                      key={star}
                      type="button"
                      aria-label={`${star} star${star === 1 ? '' : 's'} — ${STAR_LABELS[star]}`}
                      aria-pressed={active}
                      onClick={() => setRatingValue(star)}
                      style={{
                        width: '48px',
                        height: '48px',
                        borderRadius: '12px',
                        border: active ? '2px solid #FC7C00' : '1px solid var(--qmt-border)',
                        background: active ? '#FFF4E6' : '#FFFFFF',
                        color: active ? '#FC7C00' : '#94A3B8',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                        transition: 'transform 0.12s ease',
                      }}
                    >
                      <FiStar size={24} style={active ? { fill: '#FC7C00' } : undefined} />
                    </button>
                  );
                })}
              </div>
              <div style={{ marginTop: '8px', fontWeight: 700, color: ratingValue ? '#E06D00' : 'var(--qmt-muted)', fontSize: '0.9rem', minHeight: '20px' }}>
                {ratingValue ? `${ratingValue} / 5 — ${STAR_LABELS[ratingValue]}` : 'Select a star rating'}
              </div>
            </div>

            <div style={{ marginBottom: '0.85rem' }}>
              <label
                htmlFor="qmt-review-title"
                style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: 'var(--qmt-text)', marginBottom: '4px' }}
              >
                Review Title (optional)
              </label>
              <input
                id="qmt-review-title"
                type="text"
                maxLength={120}
                value={reviewTitle}
                onChange={(e) => setReviewTitle(e.target.value)}
                placeholder="e.g. Smooth, well-organized trip!"
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '9px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--qmt-border-strong)',
                  fontSize: '0.86rem',
                }}
              />
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                <label
                  htmlFor="qmt-review-comment"
                  style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--qmt-text)' }}
                >
                  Write Your Review
                </label>
                <span style={{ fontSize: '0.72rem', color: 'var(--qmt-muted)' }}>
                  {reviewComment.length} / 1000
                </span>
              </div>
              <textarea
                id="qmt-review-comment"
                rows={4}
                maxLength={1000}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Share what you loved about the agency, communication, hotels, transport, or anything that could be improved..."
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '10px 12px',
                  borderRadius: '10px',
                  border: '1px solid var(--qmt-border-strong)',
                  fontSize: '0.86rem',
                  resize: 'vertical',
                }}
              />
            </div>

            {ratingError && (
              <div role="alert" style={{ padding: '8px 12px', borderRadius: '8px', background: '#FEF2F2', color: '#991B1B', fontSize: '0.82rem', marginBottom: '12px' }}>
                {ratingError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button
                type="button"
                className="qmt-btn-outline-emerald"
                onClick={() => !ratingSubmitting && setRatingBooking(null)}
                disabled={ratingSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="qmt-btn-orange"
                disabled={ratingSubmitting || ratingValue < 1}
              >
                {ratingSubmitting ? 'Submitting...' : 'Submit Review'}
              </button>
            </div>
          </form>
        </div>
      )}

      <TripCelebrationModal
        isOpen={Boolean(celebration)}
        onClose={() => setCelebration(null)}
        destination={celebration?.destination}
        agencyName={celebration?.agencyName}
        rating={celebration?.rating}
      />
    </div>
  );
}
