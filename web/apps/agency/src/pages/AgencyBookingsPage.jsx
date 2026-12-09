import React, { useState, useEffect, useCallback } from 'react';
import { useI18n } from '@troublefree/i18n';
import { StatusBadge, Button, Spinner, ConfirmDialog } from '@troublefree/ui';
import {
  FiCalendar,
  FiClock,
  FiCheckCircle,
  FiXCircle,
  FiEye,
  FiDollarSign,
  FiUser,
  FiMapPin,
  FiFileText,
  FiX,
  FiAlertCircle,
  FiRefreshCw,
  FiShield,
} from 'react-icons/fi';
import { bookingApi } from '../lib/api.js';
import { AgencyAppLayout } from '../layouts/AgencyAppLayout.jsx';

export function AgencyBookingsPage() {
  const { t } = useI18n();

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Selected Booking Details
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);

  // Confirmation / Rejection Dialogs
  const [confirmingId, setConfirmingId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [actionInProgress, setActionInProgress] = useState(false);
  const [partnerChangeRequests, setPartnerChangeRequests] = useState([]);
  const [crDecisionNotes, setCrDecisionNotes] = useState('');

  const loadBookings = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const assignedRes = await bookingApi.listPartnerAssignedBookings().catch(() => null);
      if (Array.isArray(assignedRes) && assignedRes.length > 0) {
        setBookings(assignedRes);
      } else {
        const res = await bookingApi.listBookings();
        const data = res?.bookings ? res : (res?.data || {});
        setBookings(Array.isArray(res) ? res : (data.bookings || []));
      }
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
      setActionError(null);
      setActionSuccess(null);
      const [assignedDetail, legacyDetail, crs] = await Promise.all([
        bookingApi.getPartnerAssignedBooking(id).catch(() => null),
        bookingApi.getBookingById(id).catch(() => null),
        bookingApi.listPartnerChangeRequests(id).catch(() => []),
      ]);
      const b = assignedDetail || legacyDetail?.booking || legacyDetail?.data || legacyDetail;
      setSelectedBooking(b);
      setPartnerChangeRequests(Array.isArray(crs) ? crs : []);
    } catch (err) {
      alert(`Could not load booking details: ${err.message}`);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleServiceItemAction = async (bookingId, serviceItemId, action) => {
    try {
      setActionInProgress(true);
      setActionError(null);
      setActionSuccess(null);
      if (action === 'confirm') {
        await bookingApi.confirmServiceItem(bookingId, serviceItemId, {});
        setActionSuccess('Service item confirmed.');
      } else if (action === 'complete') {
        await bookingApi.completeServiceItem(bookingId, serviceItemId, {});
        setActionSuccess('Service item marked completed.');
      }
      await openBookingDetail(bookingId);
      loadBookings();
    } catch (err) {
      setActionError(err.message || `Failed to ${action} service item.`);
    } finally {
      setActionInProgress(false);
    }
  };

  const handlePartnerChangeDecision = async (bookingId, changeRequestId, decision) => {
    if (decision === 'declined' && crDecisionNotes.trim().length < 3) {
      setActionError('Please enter decision notes (at least 3 characters) before declining.');
      return;
    }
    try {
      setActionInProgress(true);
      setActionError(null);
      await bookingApi.respondPartnerChangeRequest(bookingId, changeRequestId, {
        decision,
        responseNotes: crDecisionNotes.trim() || undefined,
      });
      setActionSuccess(`Change request ${decision}.`);
      setCrDecisionNotes('');
      await openBookingDetail(bookingId);
      loadBookings();
    } catch (err) {
      setActionError(err.message || 'Failed to respond to change request.');
    } finally {
      setActionInProgress(false);
    }
  };

  const handleConfirmBooking = async (id) => {
    try {
      setActionInProgress(true);
      setActionError(null);
      await bookingApi.confirmBooking(id);
      setActionSuccess('Booking successfully confirmed!');
      setConfirmingId(null);
      // Reload booking and list
      const updated = await bookingApi.getBookingById(id);
      setSelectedBooking(updated?.booking || updated?.data || updated);
      loadBookings();
    } catch (err) {
      setActionError(err.message || 'Failed to confirm booking.');
    } finally {
      setActionInProgress(false);
    }
  };

  const handleRejectBooking = async (e) => {
    e.preventDefault();
    if (!rejectionReason.trim()) {
      setActionError('Please provide a mandatory reason for rejecting this booking.');
      return;
    }

    try {
      setActionInProgress(true);
      setActionError(null);
      await bookingApi.rejectBooking(rejectingId, { rejectionReason: rejectionReason.trim() });
      setActionSuccess('Booking rejected.');
      setRejectingId(null);
      setRejectionReason('');
      // Reload booking and list
      const updated = await bookingApi.getBookingById(rejectingId);
      setSelectedBooking(updated?.booking || updated?.data || updated);
      loadBookings();
    } catch (err) {
      setActionError(err.message || 'Failed to reject booking.');
    } finally {
      setActionInProgress(false);
    }
  };

  const handleMarkCompleted = async (id) => {
    try {
      setActionInProgress(true);
      setActionError(null);
      await bookingApi.updateBookingStatus(id, { status: 'completed', reason: 'Trip completed by partner' });
      setActionSuccess('Booking marked as completed.');
      const updated = await bookingApi.getBookingById(id);
      setSelectedBooking(updated?.booking || updated?.data || updated);
      loadBookings();
    } catch (err) {
      setActionError(err.message || 'Failed to update booking status.');
    } finally {
      setActionInProgress(false);
    }
  };

  const formatCurrency = (amt, curr = 'USD') => {
    const val = parseFloat(amt) || 0;
    return `${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${curr}`;
  };

  return (
    <AgencyAppLayout activeItem="bookings">
      <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              Partner Bookings
            </h1>
            <p style={{ color: '#64748b', marginTop: '0.25rem', marginBottom: 0 }}>
              Review customer-accepted bookings, confirm or reject requests, and view commission summaries.
            </p>
          </div>
          <Button variant="outline" onClick={loadBookings} disabled={loading}>
            <FiRefreshCw style={{ marginRight: '6px' }} /> Refresh
          </Button>
        </div>

        {/* Bookings List Card */}
        <div
          style={{
            background: '#ffffff',
            borderRadius: '16px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
            overflow: 'hidden',
          }}
        >
          {loading ? (
            <div style={{ padding: '3.5rem', textAlign: 'center' }}>
              <Spinner />
              <p style={{ marginTop: '0.75rem', color: '#64748b' }}>Loading your assigned bookings...</p>
            </div>
          ) : error ? (
            <div style={{ padding: '2rem', color: '#dc2626', textAlign: 'center' }}>
              <FiAlertCircle size={28} style={{ marginBottom: '8px' }} />
              <p>{error}</p>
            </div>
          ) : bookings.length === 0 ? (
            <div style={{ padding: '3.5rem', textAlign: 'center', color: '#64748b' }}>
              <FiCalendar size={40} style={{ color: '#cbd5e1', marginBottom: '12px' }} />
              <p style={{ fontSize: '1.1rem', fontWeight: 600, margin: 0, color: '#1e293b' }}>
                No bookings assigned yet
              </p>
              <p style={{ fontSize: '0.875rem', color: '#94a3b8', marginTop: '4px' }}>
                When customers accept your submitted quotations, booking handoffs will appear here for confirmation.
              </p>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                    <th style={{ padding: '14px 18px' }}>Booking Ref</th>
                    <th style={{ padding: '14px 18px' }}>Customer</th>
                    <th style={{ padding: '14px 18px' }}>Agreed Package Price</th>
                    <th style={{ padding: '14px 18px' }}>Payment Status</th>
                    <th style={{ padding: '14px 18px' }}>Status</th>
                    <th style={{ padding: '14px 18px' }}>Date</th>
                    <th style={{ padding: '14px 18px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((b) => {
                    const customerName =
                      b.customer?.name ||
                      b.quoteRequest?.contactName ||
                      'Confirmed Traveller';
                    const destinationLabel =
                      b.quoteRequest?.destination ||
                      (Array.isArray(b.destinationsSummary) && b.destinationsSummary.length > 0
                        ? b.destinationsSummary.join(', ')
                        : 'Türkiye');
                    const displayTotal =
                      b.totalAmount ?? b.commercialSnapshot?.quotation?.totalAmount ?? 0;
                    const hasOutstanding = b.outstandingBalance != null && !Number.isNaN(parseFloat(b.outstandingBalance));
                    const isPending = b.status === 'pending_partner_confirmation';

                    return (
                      <tr
                        key={b.id}
                        style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s' }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <td style={{ padding: '14px 18px', fontWeight: 700, color: '#0f766e' }}>
                          {b.bookingReference}
                        </td>
                        <td style={{ padding: '14px 18px', color: '#1e293b' }}>
                          <div>{customerName}</div>
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                            {destinationLabel}
                          </div>
                        </td>
                        <td style={{ padding: '14px 18px', fontWeight: 700, color: '#1e293b' }}>
                          {formatCurrency(displayTotal, b.currency)}
                        </td>
                        <td style={{ padding: '14px 18px' }}>
                          <span
                            style={{
                              fontSize: '0.8rem',
                              fontWeight: 600,
                              color: !hasOutstanding || parseFloat(b.outstandingBalance) <= 0 ? '#15803d' : '#b45309',
                            }}
                          >
                            {!hasOutstanding
                              ? 'Managed via Ledger'
                              : parseFloat(b.outstandingBalance) <= 0
                                ? 'Fully Reconciled'
                                : `Outstanding: ${formatCurrency(b.outstandingBalance, b.currency)}`}
                          </span>
                        </td>
                        <td style={{ padding: '14px 18px' }}>
                          <StatusBadge status={b.status} />
                        </td>
                        <td style={{ padding: '14px 18px', color: '#64748b', fontSize: '0.8rem' }}>
                          {new Date(b.createdAt).toLocaleDateString()}
                        </td>
                        <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                          <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end', alignItems: 'center' }}>
                            {isPending && (
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() => setConfirmingId(b.id)}
                                style={{ background: '#059669', borderColor: '#059669' }}
                              >
                                Confirm
                              </Button>
                            )}
                            <Button size="sm" variant="outline" onClick={() => openBookingDetail(b.id)}>
                              <FiEye style={{ marginRight: '4px' }} /> View
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Booking Detail Modal */}
        {selectedBooking && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.65)',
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
                borderRadius: '16px',
                maxWidth: '850px',
                width: '100%',
                maxHeight: '90vh',
                overflowY: 'auto',
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {/* Modal Header */}
              <div
                style={{
                  padding: '1.25rem 1.5rem',
                  borderBottom: '1px solid #e2e8f0',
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <h2 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 700, color: '#0f766e' }}>
                      {selectedBooking.bookingReference}
                    </h2>
                    <StatusBadge status={selectedBooking.status} />
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px' }}>
                    Quotation #{selectedBooking.quotationId} (v{selectedBooking.quotationVersion || 1}) •
                    Initiated {new Date(selectedBooking.createdAt).toLocaleString()}
                  </div>
                </div>
                <button
                  onClick={() => setSelectedBooking(null)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: '#64748b',
                    padding: '6px',
                  }}
                >
                  <FiX size={22} />
                </button>
              </div>

              {/* Modal Body */}
              <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {actionError && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px', padding: '12px', color: '#991b1b', fontSize: '0.875rem' }}>
                    {actionError}
                  </div>
                )}
                {actionSuccess && (
                  <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', padding: '12px', color: '#166534', fontSize: '0.875rem' }}>
                    {actionSuccess}
                  </div>
                )}

                {/* Partner Action Banner */}
                {selectedBooking.status === 'pending_partner_confirmation' && (
                  <div
                    style={{
                      background: '#fffbeb',
                      border: '1px solid #fde68a',
                      borderRadius: '12px',
                      padding: '1.25rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, color: '#92400e', fontSize: '1rem' }}>
                        Partner Confirmation Required
                      </div>
                      <div style={{ fontSize: '0.85rem', color: '#b45309', marginTop: '2px' }}>
                        The customer has accepted your quotation. Please confirm booking availability to finalize reservations.
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '8px' }}>
                      <Button
                        variant="primary"
                        disabled={actionInProgress}
                        onClick={() => handleConfirmBooking(selectedBooking.id)}
                        style={{ background: '#059669', borderColor: '#059669' }}
                      >
                        <FiCheckCircle style={{ marginRight: '6px' }} />
                        {actionInProgress ? 'Confirming...' : 'Confirm Booking'}
                      </Button>
                      <Button
                        variant="outline"
                        disabled={actionInProgress}
                        onClick={() => setRejectingId(selectedBooking.id)}
                        style={{ color: '#b91c1c', borderColor: '#fca5a5' }}
                      >
                        <FiXCircle style={{ marginRight: '6px' }} />
                        Reject Booking
                      </Button>
                    </div>
                  </div>
                )}

                {selectedBooking.status === 'confirmed' && (
                  <div
                    style={{
                      background: '#f0fdf4',
                      border: '1px solid #bbf7d0',
                      borderRadius: '12px',
                      padding: '1.25rem',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '12px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, color: '#166534', fontSize: '1rem' }}>
                        Booking Confirmed
                      </div>
                      <div style={{ fontSize: '0.85rem', color: '#15803d', marginTop: '2px' }}>
                        Confirmed on {new Date(selectedBooking.partnerConfirmedAt || selectedBooking.updatedAt).toLocaleString()}.
                      </div>
                    </div>
                    <Button
                      variant="primary"
                      disabled={actionInProgress}
                      onClick={() => handleMarkCompleted(selectedBooking.id)}
                    >
                      Mark Completed
                    </Button>
                  </div>
                )}

                {selectedBooking.status === 'rejected' && (
                  <div
                    style={{
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      borderRadius: '12px',
                      padding: '1.25rem',
                    }}
                  >
                    <div style={{ fontWeight: 700, color: '#991b1b', fontSize: '1rem' }}>
                      Booking Rejected
                    </div>
                    <div style={{ fontSize: '0.875rem', color: '#b91c1c', marginTop: '4px' }}>
                      <strong>Reason:</strong> {selectedBooking.rejectionReason}
                    </div>
                  </div>
                )}

                {/* Package & Customer Summary */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: '1rem',
                    background: '#f8fafc',
                    padding: '1.25rem',
                    borderRadius: '12px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                      Customer Contact
                    </div>
                    <div style={{ fontWeight: 600, color: '#1e293b', marginTop: '4px' }}>
                      {selectedBooking.customer?.name || selectedBooking.quoteRequest?.contactName || 'Confirmed Traveller'}
                    </div>
                    <div style={{ fontSize: '0.825rem', color: '#475569' }}>
                      {selectedBooking.customer?.email || selectedBooking.quoteRequest?.contactEmail || 'Protected until booking confirmation'}
                    </div>
                    <div style={{ fontSize: '0.825rem', color: '#475569' }}>
                      {selectedBooking.quoteRequest?.contactPhone || ''}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                      Trip Destination & Dates
                    </div>
                    <div style={{ fontWeight: 600, color: '#1e293b', marginTop: '4px' }}>
                      {selectedBooking.quoteRequest?.destination ||
                        (Array.isArray(selectedBooking.destinationsSummary) && selectedBooking.destinationsSummary.length > 0
                          ? selectedBooking.destinationsSummary.join(', ')
                          : 'Türkiye')}
                    </div>
                    <div style={{ fontSize: '0.825rem', color: '#475569' }}>
                      {(selectedBooking.quoteRequest?.departureDate || selectedBooking.travelStartDate)
                        ? `${new Date(selectedBooking.quoteRequest?.departureDate || selectedBooking.travelStartDate).toLocaleDateString()} - ${new Date(selectedBooking.quoteRequest?.returnDate || selectedBooking.travelEndDate || selectedBooking.quoteRequest?.departureDate || selectedBooking.travelStartDate).toLocaleDateString()}`
                        : 'Dates flexible'}
                    </div>
                    <div style={{ fontSize: '0.825rem', color: '#475569' }}>
                      {selectedBooking.quoteRequest?.adults || selectedBooking.commercialSnapshot?.quoteRequest?.adultsCount || 1} Adults, {selectedBooking.quoteRequest?.children || selectedBooking.commercialSnapshot?.quoteRequest?.childrenCount || 0} Children
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                      Agreed Total Package
                    </div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f766e', marginTop: '4px' }}>
                      {formatCurrency(selectedBooking.totalAmount ?? selectedBooking.commercialSnapshot?.quotation?.totalAmount ?? 0, selectedBooking.currency)}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px' }}>
                      {selectedBooking.outstandingBalance != null
                        ? `Outstanding balance: ${formatCurrency(selectedBooking.outstandingBalance, selectedBooking.currency)}`
                        : 'Payment balance managed via booking ledger'}
                    </div>
                  </div>
                </div>

                {/* Services Breakdown */}
                {selectedBooking.quoteRequest?.services && selectedBooking.quoteRequest.services.length > 0 && (
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1.25rem' }}>
                    <h3 style={{ margin: '0 0 10px 0', fontSize: '1rem', fontWeight: 600, color: '#1e293b' }}>
                      Approved Services in this Package
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {selectedBooking.quoteRequest.services.map((svc) => (
                        <div
                          key={svc.id}
                          style={{
                            padding: '10px 12px',
                            background: '#f8fafc',
                            borderRadius: '8px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <div>
                            <strong style={{ color: '#0f766e', textTransform: 'capitalize' }}>
                              {svc.serviceType?.replace(/_/g, ' ')}
                            </strong>
                            {svc.requirements && (
                              <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '2px' }}>
                                {svc.requirements}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Assigned Service Items (B7.3/B7.5) */}
                {selectedBooking.serviceItems && selectedBooking.serviceItems.length > 0 && (
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1.25rem' }}>
                    <h3 style={{ margin: '0 0 10px 0', fontSize: '1rem', fontWeight: 600, color: '#1e293b' }}>
                      Assigned Service Items
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {selectedBooking.serviceItems.map((item) => (
                        <div
                          key={item.id}
                          style={{
                            padding: '10px 12px',
                            background: '#f8fafc',
                            borderRadius: '8px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div>
                            <strong style={{ color: '#0f766e', textTransform: 'capitalize' }}>
                              {String(item.serviceType || '').replace(/_/g, ' ')}
                            </strong>
                            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                              <StatusBadge status={item.serviceStatus} />{' '}
                              {item.destinationCity ? `· ${item.destinationCity}` : ''}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            {item.serviceStatus === 'pending_confirmation' && (
                              <Button
                                variant="primary"
                                disabled={actionInProgress}
                                onClick={() => handleServiceItemAction(selectedBooking.id, item.id, 'confirm')}
                              >
                                Confirm Item
                              </Button>
                            )}
                            {item.serviceStatus === 'confirmed' && (
                              <Button
                                variant="outline"
                                disabled={actionInProgress}
                                onClick={() => handleServiceItemAction(selectedBooking.id, item.id, 'complete')}
                              >
                                Mark Completed
                              </Button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Partner Change Requests (B7.4/B7.5) */}
                {partnerChangeRequests.length > 0 && (
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1.25rem' }}>
                    <h3 style={{ margin: '0 0 10px 0', fontSize: '1rem', fontWeight: 600, color: '#1e293b' }}>
                      Service Change & Cancellation Requests
                    </h3>
                    <input
                      type="text"
                      placeholder="Decision notes (required to decline)..."
                      value={crDecisionNotes}
                      onChange={(e) => setCrDecisionNotes(e.target.value)}
                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', marginBottom: '10px' }}
                    />
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {partnerChangeRequests.map((cr) => (
                        <div key={cr.id} style={{ padding: '10px', background: '#f8fafc', borderRadius: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <div>
                            <strong style={{ textTransform: 'capitalize' }}>{cr.requestType}</strong>{' '}
                            <StatusBadge status={cr.status} />
                            <div style={{ fontSize: '0.825rem', color: '#475569' }}>{cr.reason}</div>
                          </div>
                          {cr.status === 'pending' && (
                            <div style={{ display: 'flex', gap: '6px' }}>
                              <Button
                                variant="primary"
                                disabled={actionInProgress}
                                onClick={() => handlePartnerChangeDecision(selectedBooking.id, cr.id, 'approved')}
                              >
                                Approve
                              </Button>
                              <Button
                                variant="outline"
                                disabled={actionInProgress}
                                onClick={() => handlePartnerChangeDecision(selectedBooking.id, cr.id, 'declined')}
                              >
                                Decline
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Confirmation Modal */}
        <ConfirmDialog
          isOpen={Boolean(confirmingId)}
          title="Confirm Booking Reservation"
          message="Are you sure you want to confirm this booking? This verifies your availability and commits the reservation."
          confirmText={actionInProgress ? 'Confirming...' : 'Yes, Confirm Booking'}
          cancelText="Cancel"
          onConfirm={() => handleConfirmBooking(confirmingId)}
          onCancel={() => setConfirmingId(null)}
        />

        {/* Rejection Modal with Mandatory Reason */}
        {rejectingId && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(15, 23, 42, 0.65)',
              backdropFilter: 'blur(3px)',
              zIndex: 1100,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <div
              style={{
                background: '#ffffff',
                borderRadius: '16px',
                maxWidth: '500px',
                width: '100%',
                padding: '1.5rem',
                boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)',
              }}
            >
              <h3 style={{ margin: '0 0 8px 0', fontSize: '1.2rem', fontWeight: 700, color: '#991b1b' }}>
                Reject Booking Request
              </h3>
              <p style={{ fontSize: '0.875rem', color: '#64748b', marginBottom: '1rem' }}>
                Please specify the reason why your agency cannot accept this booking reservation (e.g. fully booked, price fluctuation, vessel maintenance).
              </p>

              <form onSubmit={handleRejectBooking}>
                <textarea
                  rows="4"
                  required
                  placeholder="Mandatory rejection reason..."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.875rem',
                    marginBottom: '1rem',
                  }}
                />

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={actionInProgress}
                    onClick={() => {
                      setRejectingId(null);
                      setRejectionReason('');
                    }}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={actionInProgress || !rejectionReason.trim()}
                    style={{ background: '#b91c1c', borderColor: '#b91c1c' }}
                  >
                    {actionInProgress ? 'Rejecting...' : 'Confirm Rejection'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AgencyAppLayout>
  );
}
