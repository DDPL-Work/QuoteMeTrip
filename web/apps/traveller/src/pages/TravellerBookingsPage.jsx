import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { StatusBadge, Button, Spinner } from '@troublefree/ui';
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
  FiMessageSquare,
  FiShield,
  FiPhone,
  FiMail,
} from 'react-icons/fi';
import { bookingApi, messagingApi } from '../lib/api.js';
import { TravellerAppLayout } from '../layouts/TravellerAppLayout.jsx';

export function TravellerBookingsPage() {
  const navigate = useNavigate();

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Selected Booking Details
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

  const loadBookings = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await bookingApi.listBookings();
      const data = res?.bookings ? res : (res?.data || {});
      setBookings(Array.isArray(res) ? res : (data.bookings || []));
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
    } catch (err) {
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
    <TravellerAppLayout>
      <div style={{ maxWidth: '1100px', margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h1 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0f172a', margin: 0 }}>
              My Bookings
            </h1>
            <p style={{ color: '#64748b', marginTop: '0.25rem', marginBottom: 0 }}>
              Track booking reservations, partner confirmations, payment balance, and agreed package details.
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
              <p style={{ marginTop: '0.75rem', color: '#64748b' }}>Loading your bookings...</p>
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
                No active bookings found
              </p>
              <p style={{ fontSize: '0.875rem', color: '#94a3b8', marginTop: '4px', maxWidth: '400px', margin: '4px auto 16px auto' }}>
                When you accept a quotation from one of our verified local partners, your booking reference and confirmation timeline will show up here.
              </p>
              <Button variant="primary" onClick={() => navigate('/plan-trip')}>
                Plan a Trip
              </Button>
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
                <thead>
                  <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                    <th style={{ padding: '14px 18px' }}>Booking Reference</th>
                    <th style={{ padding: '14px 18px' }}>Partner Agency</th>
                    <th style={{ padding: '14px 18px' }}>Agreed Package</th>
                    <th style={{ padding: '14px 18px' }}>Partner Confirmation</th>
                    <th style={{ padding: '14px 18px' }}>Outstanding Balance</th>
                    <th style={{ padding: '14px 18px' }}>Status</th>
                    <th style={{ padding: '14px 18px', textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {bookings.map((b) => {
                    const agencyName = b.partner?.name || b.partner?.companyName || 'Verified Local Partner';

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
                          <div style={{ fontWeight: 600 }}>{agencyName}</div>
                          <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                            {b.quoteRequest?.destination || 'Türkiye'}
                          </div>
                        </td>
                        <td style={{ padding: '14px 18px', fontWeight: 700, color: '#1e293b' }}>
                          {formatCurrency(b.totalAmount, b.currency)}
                        </td>
                        <td style={{ padding: '14px 18px' }}>
                          {b.partnerConfirmedAt ? (
                            <span style={{ color: '#15803d', fontWeight: 600, fontSize: '0.8rem' }}>
                              <FiCheckCircle style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                              Confirmed
                            </span>
                          ) : b.partnerRejectedAt ? (
                            <span style={{ color: '#b91c1c', fontWeight: 600, fontSize: '0.8rem' }}>
                              <FiXCircle style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                              Declined
                            </span>
                          ) : (
                            <span style={{ color: '#d97706', fontWeight: 500, fontSize: '0.8rem' }}>
                              <FiClock style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                              Pending Partner
                            </span>
                          )}
                        </td>
                        <td style={{ padding: '14px 18px' }}>
                          <span
                            style={{
                              fontWeight: 600,
                              color: parseFloat(b.outstandingBalance) <= 0 ? '#15803d' : '#b45309',
                            }}
                          >
                            {parseFloat(b.outstandingBalance) <= 0
                              ? 'Fully Settled'
                              : formatCurrency(b.outstandingBalance, b.currency)}
                          </span>
                        </td>
                        <td style={{ padding: '14px 18px' }}>
                          <StatusBadge status={b.status} />
                        </td>
                        <td style={{ padding: '14px 18px', textAlign: 'right' }}>
                          <Button size="sm" variant="outline" onClick={() => openBookingDetail(b.id)}>
                            <FiEye style={{ marginRight: '4px' }} /> View Details
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {detailLoading && (
          <div style={{ padding: '12px 16px', marginTop: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', color: '#475569', fontSize: '0.875rem' }}>
            Loading booking details...
          </div>
        )}

        {/* Booking Details Modal */}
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
                    Booking initiated on {new Date(selectedBooking.createdAt).toLocaleString()}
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
                {/* Partner Confirmation Status Callout */}
                <div
                  style={{
                    padding: '1.25rem',
                    borderRadius: '12px',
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
                          fontWeight: 700,
                          fontSize: '1rem',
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
                      <div style={{ fontSize: '0.85rem', marginTop: '2px', color: '#475569' }}>
                        {selectedBooking.partnerConfirmedAt
                          ? `The local agency verified availability on ${new Date(selectedBooking.partnerConfirmedAt).toLocaleDateString()}.`
                          : selectedBooking.partnerRejectedAt
                          ? `Reason provided: ${selectedBooking.rejectionReason}`
                          : 'The agency has received your booking handoff and is finalizing availability.'}
                      </div>
                    </div>

                    <Button
                      size="sm"
                      variant="outline"
                      disabled={messagingInProgress}
                      onClick={() => handleMessageAgency(selectedBooking)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                    >
                      <FiMessageSquare /> Chat with Partner
                    </Button>
                  </div>
                </div>

                {/* Partner Contact Card */}
                {selectedBooking.partner && (
                  <div
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: '12px',
                      padding: '1.25rem',
                      background: '#f8fafc',
                    }}
                  >
                    <h3
                      style={{
                        margin: '0 0 10px 0',
                        fontSize: '0.95rem',
                        fontWeight: 600,
                        color: '#1e293b',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <FiShield style={{ color: '#0f766e' }} /> Assigned Partner Agency
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px', fontSize: '0.875rem' }}>
                      <div>
                        <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Agency Name</div>
                        <div style={{ fontWeight: 600, color: '#1e293b' }}>
                          {selectedBooking.partner.name || selectedBooking.partner.companyName}
                        </div>
                      </div>
                      {(selectedBooking.partner.businessEmail || selectedBooking.partner.email) && (
                        <div>
                          <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Email</div>
                          <div style={{ color: '#1e293b' }}>
                            {selectedBooking.partner.businessEmail || selectedBooking.partner.email}
                          </div>
                        </div>
                      )}
                      {selectedBooking.partner.phone && (
                        <div>
                          <div style={{ color: '#64748b', fontSize: '0.75rem' }}>Phone</div>
                          <div style={{ color: '#1e293b' }}>{selectedBooking.partner.phone}</div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Pricing & Reconciliation */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
                    gap: '12px',
                    padding: '1.25rem',
                    background: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '12px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                      Agreed Total Price
                    </div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#0f766e', marginTop: '4px' }}>
                      {formatCurrency(selectedBooking.totalAmount, selectedBooking.currency)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                      Total Paid / Recorded
                    </div>
                    <div style={{ fontSize: '1.35rem', fontWeight: 700, color: '#15803d', marginTop: '4px' }}>
                      {formatCurrency(selectedBooking.totalPaid, selectedBooking.currency)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                      Outstanding Balance
                    </div>
                    <div
                      style={{
                        fontSize: '1.35rem',
                        fontWeight: 700,
                        color: parseFloat(selectedBooking.outstandingBalance) <= 0 ? '#15803d' : '#b45309',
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
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1.25rem' }}>
                    <h3 style={{ margin: '0 0 10px 0', fontSize: '1rem', fontWeight: 600, color: '#1e293b' }}>
                      Payment History
                    </h3>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
                      <thead>
                        <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                          <th style={{ padding: '8px' }}>Reference</th>
                          <th style={{ padding: '8px' }}>Type</th>
                          <th style={{ padding: '8px' }}>Method</th>
                          <th style={{ padding: '8px' }}>Amount</th>
                          <th style={{ padding: '8px' }}>Date</th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedBooking.payments.map((p) => (
                          <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                            <td style={{ padding: '8px', fontWeight: 600 }}>{p.paymentReference}</td>
                            <td style={{ padding: '8px', textTransform: 'capitalize' }}>{p.paymentType}</td>
                            <td style={{ padding: '8px', textTransform: 'capitalize' }}>
                              {p.paymentMethod.replace('_', ' ')}
                            </td>
                            <td
                              style={{
                                padding: '8px',
                                fontWeight: 600,
                                color: p.paymentType === 'refund' ? '#b91c1c' : '#15803d',
                              }}
                            >
                              {p.paymentType === 'refund' ? '-' : '+'}
                              {formatCurrency(p.amount, p.currency)}
                            </td>
                            <td style={{ padding: '8px', color: '#64748b' }}>
                              {new Date(p.paymentDate || p.createdAt).toLocaleDateString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Service Items & Completion Status (B7.3/B7.5) */}
                {selectedBooking.serviceItems && selectedBooking.serviceItems.length > 0 && (
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1.25rem' }}>
                    <h3 style={{ margin: '0 0 10px 0', fontSize: '1rem', fontWeight: 600, color: '#1e293b' }}>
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
                            background: '#f8fafc',
                            borderRadius: '8px',
                            gap: '8px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div>
                            <div style={{ fontWeight: 600, color: '#0f766e', textTransform: 'capitalize' }}>
                              {String(item.serviceType || '').replace(/_/g, ' ')}
                            </div>
                            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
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

                {/* Manual Payment Ledger Notice (B7.5) */}
                <div
                  style={{
                    padding: '10px 14px',
                    background: '#f0f9ff',
                    border: '1px solid #bae6fd',
                    borderRadius: '10px',
                    fontSize: '0.825rem',
                    color: '#0369a1',
                  }}
                >
                  <strong>Payment Status ({paymentLedger?.summary?.paymentStatus || selectedBooking.paymentStatus || 'unpaid'}):</strong>{' '}
                  Payments are tracked via verified bank transfer / manual settlement ledger. Online card checkout is not yet enabled.
                </div>

                {/* Modification & Cancellation Requests (B7.4/B7.5) */}
                <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1.25rem' }}>
                  <h3 style={{ margin: '0 0 10px 0', fontSize: '1rem', fontWeight: 600, color: '#1e293b' }}>
                    Modification & Cancellation Requests
                  </h3>
                  {crError && (
                    <div style={{ padding: '8px 10px', background: '#fef2f2', color: '#991b1b', borderRadius: '8px', marginBottom: '10px', fontSize: '0.825rem' }}>
                      {crError}
                    </div>
                  )}
                  {crSuccess && (
                    <div style={{ padding: '8px 10px', background: '#ecfdf5', color: '#065f46', borderRadius: '8px', marginBottom: '10px', fontSize: '0.825rem' }}>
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
                            background: '#f8fafc',
                            borderRadius: '8px',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: '8px',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div style={{ fontSize: '0.85rem' }}>
                            <strong style={{ textTransform: 'capitalize' }}>{cr.requestType}</strong>{' '}
                            <StatusBadge status={cr.status} />
                            <div style={{ color: '#475569', marginTop: '4px' }}>{cr.reason}</div>
                            {cr.responseNotes && (
                              <div style={{ color: '#64748b', fontSize: '0.78rem', marginTop: '2px' }}>
                                Decision note: {cr.responseNotes}
                                {cr.status === 'approved' && cr.requestType === 'cancellation'
                                  ? ' (Approval recorded — supplier cancellation/refund handled separately.)'
                                  : ''}
                              </div>
                            )}
                          </div>
                          {cr.status === 'pending' && (
                            <Button
                              variant="outline"
                              disabled={crSubmitting}
                              onClick={() => handleWithdrawChangeRequest(cr.id)}
                            >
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
                          style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                        >
                          <option value="modification">Request Modification</option>
                          <option value="cancellation">Request Cancellation</option>
                        </select>
                        {selectedBooking.serviceItems && selectedBooking.serviceItems.length > 0 && (
                          <select
                            aria-label="Target Service Item"
                            value={crServiceItemId}
                            onChange={(e) => setCrServiceItemId(e.target.value)}
                            style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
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
                            style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
                          />
                          <input
                            type="date"
                            aria-label="Requested End Date"
                            value={crEndDate}
                            onChange={(e) => setCrEndDate(e.target.value)}
                            style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1' }}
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
                        style={{ padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', fontSize: '0.85rem' }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <Button type="submit" variant="outline" disabled={crSubmitting || crReason.trim().length < 3}>
                          {crSubmitting ? 'Submitting...' : `Submit ${crType === 'modification' ? 'Modification' : 'Cancellation'} Request`}
                        </Button>
                      </div>
                    </form>
                  )}
                </div>

                {/* Booking Timeline (B7.5) */}
                {selectedBooking.statusHistories && selectedBooking.statusHistories.length > 0 && (
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1.25rem' }}>
                    <h3 style={{ margin: '0 0 10px 0', fontSize: '1rem', fontWeight: 600, color: '#1e293b' }}>
                      Booking Timeline
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.825rem' }}>
                      {selectedBooking.statusHistories.map((h) => (
                        <div key={h.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 10px', background: '#f8fafc', borderRadius: '6px' }}>
                          <span>
                            <strong>{h.fromStatus || 'created'}</strong> → <strong>{h.toStatus}</strong>
                            {h.reason ? ` (${h.reason})` : ''}
                          </span>
                          <span style={{ color: '#94a3b8' }}>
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
      </div>
    </TravellerAppLayout>
  );
}
