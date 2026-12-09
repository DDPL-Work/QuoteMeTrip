import React, { useState, useEffect, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useI18n } from '@troublefree/i18n';
import { StatusBadge, Button, Spinner } from '@troublefree/ui';
import {
  FiCalendar,
  FiSearch,
  FiFilter,
  FiEye,
  FiDollarSign,
  FiCheckCircle,
  FiXCircle,
  FiClock,
  FiAlertCircle,
  FiRefreshCw,
  FiUser,
  FiBriefcase,
  FiMapPin,
  FiFileText,
  FiX,
  FiCreditCard,
} from 'react-icons/fi';
import { bookingApi } from '../lib/api.js';

export function AdminBookingsPage() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();

  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });

  // Detail Modal State
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);

  // Status Change State
  const [newStatus, setNewStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Payment Recording State
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    paymentType: 'deposit',
    paymentMethod: 'bank_transfer',
    paymentReference: '',
    notes: '',
  });
  const [recordingPayment, setRecordingPayment] = useState(false);
  const [adminChangeRequests, setAdminChangeRequests] = useState([]);
  const [adminCrNotes, setAdminCrNotes] = useState('');
  const [adminCrBusy, setAdminCrBusy] = useState(false);

  const status = searchParams.get('status') || '';
  const search = searchParams.get('search') || '';
  const page = parseInt(searchParams.get('page') || '1', 10);

  const loadBookings = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await bookingApi.listBookingsWithPagination({
        status: status || undefined,
        search: search || undefined,
        page,
        pageSize: 15,
      });
      const list = Array.isArray(res?.data) ? res.data : (res?.bookings || []);
      setBookings(list);
      setPagination(res?.pagination || { page: 1, limit: 15, total: list.length, totalPages: 1 });
    } catch (err) {
      setError(err.message || 'Failed to load bookings.');
    } finally {
      setLoading(false);
    }
  }, [status, search, page]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const handleStatusFilter = (val) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      if (val) p.set('status', val);
      else p.delete('status');
      p.set('page', '1');
      return p;
    });
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    loadBookings();
  };

  const openBookingDetail = async (id) => {
    try {
      setDetailLoading(true);
      setActionError(null);
      setActionSuccess(null);
      setShowPaymentForm(false);
      const [res, crsRes] = await Promise.all([
        bookingApi.getBookingById(id),
        bookingApi.listAdminChangeRequests({ bookingId: id }).catch(() => []),
      ]);
      const b = res?.booking || res?.data || res;
      setSelectedBooking(b);
      setNewStatus(b.status || '');
      setAdminChangeRequests(Array.isArray(crsRes) ? crsRes : crsRes?.items || []);
    } catch (err) {
      alert(`Could not load booking details: ${err.message}`);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleUpdateStatus = async () => {
    if (!selectedBooking || !newStatus) return;
    if (newStatus === selectedBooking.status) return;

    try {
      setUpdatingStatus(true);
      setActionError(null);
      setActionSuccess(null);
      await bookingApi.updateBookingStatus(selectedBooking.id, {
        status: newStatus,
        reason: statusNote || undefined,
      });
      setActionSuccess(`Booking status updated to ${newStatus}.`);
      setStatusNote('');
      // Refresh detail and list
      const updated = await bookingApi.getBookingById(selectedBooking.id);
      setSelectedBooking(updated?.booking || updated?.data || updated);
      loadBookings();
    } catch (err) {
      setActionError(err.message || 'Failed to update status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (!selectedBooking) return;
    if (!paymentForm.amount || parseFloat(paymentForm.amount) <= 0) {
      setActionError('Payment amount must be greater than 0.');
      return;
    }

    try {
      setRecordingPayment(true);
      setActionError(null);
      setActionSuccess(null);
      await bookingApi.recordPayment(selectedBooking.id, {
        amount: parseFloat(paymentForm.amount),
        paymentType: paymentForm.paymentType,
        paymentMethod: paymentForm.paymentMethod,
        paymentReference: paymentForm.paymentReference || undefined,
        notes: paymentForm.notes || undefined,
      });
      setActionSuccess('Payment recorded and reconciled successfully.');
      setPaymentForm({
        amount: '',
        paymentType: 'balance',
        paymentMethod: 'bank_transfer',
        paymentReference: '',
        notes: '',
      });
      setShowPaymentForm(false);
      // Refresh detail and list
      const updated = await bookingApi.getBookingById(selectedBooking.id);
      setSelectedBooking(updated?.booking || updated?.data || updated);
      loadBookings();
    } catch (err) {
      setActionError(err.message || 'Failed to record payment.');
    } finally {
      setRecordingPayment(false);
    }
  };

  const formatCurrency = (amt, curr = 'USD') => {
    const val = parseFloat(amt) || 0;
    return `${val.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${curr}`;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', paddingBottom: '2rem' }}>
      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#1e293b', margin: 0 }}>
            Booking Management
          </h1>
          <p style={{ color: '#64748b', marginTop: '0.25rem', marginBottom: 0 }}>
            Monitor booking handoffs, partner confirmations, commission snapshots, and payment reconciliation.
          </p>
        </div>
        <Button variant="outline" onClick={loadBookings} disabled={loading}>
          <FiRefreshCw style={{ marginRight: '6px' }} /> Refresh
        </Button>
      </div>

      {/* Filter and Search Bar */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '12px',
          padding: '1rem 1.25rem',
          boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '1rem',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <span style={{ fontSize: '0.875rem', fontWeight: 600, color: '#475569', marginRight: '0.25rem' }}>
            Status:
          </span>
          {[
            { id: '', label: 'All' },
            { id: 'pending_partner_confirmation', label: 'Pending Partner' },
            { id: 'confirmed', label: 'Confirmed' },
            { id: 'rejected', label: 'Rejected' },
            { id: 'completed', label: 'Completed' },
            { id: 'cancelled', label: 'Cancelled' },
          ].map((st) => (
            <button
              key={st.id}
              onClick={() => handleStatusFilter(st.id)}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '0.825rem',
                fontWeight: 500,
                cursor: 'pointer',
                background: status === st.id ? '#0f766e' : '#f1f5f9',
                color: status === st.id ? '#ffffff' : '#475569',
                transition: 'all 0.15s ease',
              }}
            >
              {st.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: '8px' }}>
          <div style={{ position: 'relative' }}>
            <FiSearch
              style={{
                position: 'absolute',
                left: '10px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#94a3b8',
              }}
            />
            <input
              type="text"
              placeholder="Search reference, agency..."
              value={search}
              onChange={(e) => {
                const val = e.target.value;
                setSearchParams((prev) => {
                  const p = new URLSearchParams(prev);
                  if (val) p.set('search', val);
                  else p.delete('search');
                  return p;
                });
              }}
              style={{
                padding: '7px 12px 7px 32px',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                fontSize: '0.875rem',
                width: '240px',
              }}
            />
          </div>
        </form>
      </div>

      {/* Bookings Table */}
      <div
        style={{
          background: '#ffffff',
          borderRadius: '12px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
          overflow: 'hidden',
        }}
      >
        {loading ? (
          <div style={{ padding: '3rem', textAlign: 'center' }}>
            <Spinner />
            <p style={{ marginTop: '0.5rem', color: '#64748b' }}>Loading bookings...</p>
          </div>
        ) : error ? (
          <div style={{ padding: '2rem', color: '#dc2626', textAlign: 'center' }}>
            <FiAlertCircle size={28} style={{ marginBottom: '8px' }} />
            <p>{error}</p>
          </div>
        ) : bookings.length === 0 ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
            <FiCalendar size={36} style={{ color: '#cbd5e1', marginBottom: '12px' }} />
            <p style={{ fontSize: '1rem', fontWeight: 500, margin: 0 }}>No bookings found.</p>
            <p style={{ fontSize: '0.875rem', color: '#94a3b8', marginTop: '4px' }}>
              Bookings will appear here when customers accept quotations.
            </p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.875rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontWeight: 600 }}>
                  <th style={{ padding: '12px 16px' }}>Reference</th>
                  <th style={{ padding: '12px 16px' }}>Customer</th>
                  <th style={{ padding: '12px 16px' }}>Partner Agency</th>
                  <th style={{ padding: '12px 16px' }}>Package Amount</th>
                  <th style={{ padding: '12px 16px' }}>Outstanding</th>
                  <th style={{ padding: '12px 16px' }}>Commission</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px' }}>Created</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => {
                  const customerName = b.customer?.name || b.quoteRequest?.contactName || `User #${b.customerId}`;
                  const agencyName = b.partner?.name || b.partner?.companyName || `Agency #${b.partnerId}`;
                  const commissionAmt = b.commission?.commissionAmount;
                  const commissionCur = b.commission?.currency || b.currency;

                  return (
                    <tr
                      key={b.id}
                      style={{ borderBottom: '1px solid #f1f5f9', transition: 'background 0.15s' }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#f8fafc')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <td style={{ padding: '12px 16px', fontWeight: 600, color: '#0f766e' }}>
                        {b.bookingReference}
                      </td>
                      <td style={{ padding: '12px 16px', color: '#1e293b' }}>
                        <div>{customerName}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{b.customer?.email}</div>
                      </td>
                      <td style={{ padding: '12px 16px', color: '#1e293b' }}>
                        <div>{agencyName}</div>
                        <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                          {b.partnerConfirmedAt
                            ? 'Confirmed'
                            : b.partnerRejectedAt
                            ? 'Rejected'
                            : 'Awaiting Response'}
                        </div>
                      </td>
                      <td style={{ padding: '12px 16px', fontWeight: 600, color: '#1e293b' }}>
                        {formatCurrency(b.totalAmount, b.currency)}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <span
                          style={{
                            fontWeight: 600,
                            color: parseFloat(b.outstandingBalance) > 0 ? '#b91c1c' : '#15803d',
                          }}
                        >
                          {formatCurrency(b.outstandingBalance, b.currency)}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px', color: '#334155' }}>
                        {commissionAmt ? (
                          <div>
                            <span style={{ fontWeight: 600, color: '#0f766e' }}>
                              {formatCurrency(commissionAmt, commissionCur)}
                            </span>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                              {b.commission?.status || 'pending'}
                            </div>
                          </div>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>Pending</span>
                        )}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <StatusBadge status={b.status} />
                      </td>
                      <td style={{ padding: '12px 16px', color: '#64748b', fontSize: '0.8rem' }}>
                        {new Date(b.createdAt).toLocaleDateString()}
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openBookingDetail(b.id)}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          <FiEye /> View
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {pagination.totalPages > 1 && (
          <div
            style={{
              padding: '12px 16px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderTop: '1px solid #e2e8f0',
              fontSize: '0.875rem',
              color: '#64748b',
            }}
          >
            <div>
              Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </div>
            <div style={{ display: 'flex', gap: '6px' }}>
              <Button
                size="sm"
                variant="outline"
                disabled={pagination.page <= 1}
                onClick={() => {
                  setSearchParams((prev) => {
                    const p = new URLSearchParams(prev);
                    p.set('page', String(pagination.page - 1));
                    return p;
                  });
                }}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => {
                  setSearchParams((prev) => {
                    const p = new URLSearchParams(prev);
                    p.set('page', String(pagination.page + 1));
                    return p;
                  });
                }}
              >
                Next
              </Button>
            </div>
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
              maxWidth: '900px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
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
                  Created {new Date(selectedBooking.createdAt).toLocaleString()}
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
            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {actionError && (
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    borderRadius: '8px',
                    padding: '12px',
                    color: '#991b1b',
                    fontSize: '0.875rem',
                  }}
                >
                  {actionError}
                </div>
              )}
              {actionSuccess && (
                <div
                  style={{
                    background: '#f0fdf4',
                    border: '1px solid #bbf7d0',
                    borderRadius: '8px',
                    padding: '12px',
                    color: '#166534',
                    fontSize: '0.875rem',
                  }}
                >
                  {actionSuccess}
                </div>
              )}

              {/* Grid Summary */}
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
                    Customer
                  </div>
                  <div style={{ fontWeight: 600, color: '#1e293b', marginTop: '4px' }}>
                    {selectedBooking.customer?.name || selectedBooking.quoteRequest?.contactName}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                    {selectedBooking.customer?.email || selectedBooking.quoteRequest?.contactEmail}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                    {selectedBooking.quoteRequest?.contactPhone}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                    Assigned Partner
                  </div>
                  <div style={{ fontWeight: 600, color: '#1e293b', marginTop: '4px' }}>
                    {selectedBooking.partner?.name || selectedBooking.partner?.companyName}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                    {selectedBooking.partner?.businessEmail || selectedBooking.partner?.email}
                  </div>
                  <div style={{ fontSize: '0.8rem', marginTop: '4px' }}>
                    {selectedBooking.partnerConfirmedAt ? (
                      <span style={{ color: '#15803d', fontWeight: 600 }}>
                        <FiCheckCircle style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                        Confirmed on {new Date(selectedBooking.partnerConfirmedAt).toLocaleDateString()}
                      </span>
                    ) : selectedBooking.partnerRejectedAt ? (
                      <span style={{ color: '#b91c1c', fontWeight: 600 }}>
                        <FiXCircle style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                        Rejected: {selectedBooking.rejectionReason}
                      </span>
                    ) : (
                      <span style={{ color: '#d97706', fontWeight: 500 }}>
                        <FiClock style={{ verticalAlign: 'middle', marginRight: '4px' }} />
                        Awaiting Partner Confirmation
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 600 }}>
                    Package Pricing & Payments
                  </div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 700, color: '#1e293b', marginTop: '4px' }}>
                    {formatCurrency(selectedBooking.totalAmount, selectedBooking.currency)}
                  </div>
                  <div style={{ fontSize: '0.825rem', color: '#166534', marginTop: '2px' }}>
                    Paid: {formatCurrency(selectedBooking.totalPaid, selectedBooking.currency)}
                  </div>
                  <div style={{ fontSize: '0.825rem', color: '#b91c1c', fontWeight: 600 }}>
                    Outstanding: {formatCurrency(selectedBooking.outstandingBalance, selectedBooking.currency)}
                  </div>
                </div>
              </div>

              {/* Commission Snapshot Card */}
              {selectedBooking.commission && (
                <div
                  style={{
                    border: '1px solid #ccfbf1',
                    background: '#f0fdfa',
                    borderRadius: '12px',
                    padding: '1.25rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ fontWeight: 600, color: '#0f766e', fontSize: '0.95rem' }}>
                      Commission Terms & Snapshot
                    </div>
                    <StatusBadge status={selectedBooking.commission.status || 'pending'} />
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                      gap: '12px',
                      marginTop: '10px',
                      fontSize: '0.875rem',
                    }}
                  >
                    <div>
                      <span style={{ color: '#64748b' }}>Type:</span>{' '}
                      <strong>{selectedBooking.commission.commissionType || 'percentage'}</strong>
                    </div>
                    <div>
                      <span style={{ color: '#64748b' }}>Rate / Terms:</span>{' '}
                      <strong>
                        {selectedBooking.commission.commissionType === 'fixed'
                          ? formatCurrency(selectedBooking.commission.fixedAmount, selectedBooking.commission.currency)
                          : `${selectedBooking.commission.rate}%`}
                      </strong>
                    </div>
                    <div>
                      <span style={{ color: '#64748b' }}>Commission Amount:</span>{' '}
                      <strong style={{ color: '#0f766e', fontSize: '1rem' }}>
                        {formatCurrency(selectedBooking.commission.commissionAmount, selectedBooking.commission.currency)}
                      </strong>
                    </div>
                    <div>
                      <span style={{ color: '#64748b' }}>Basis:</span>{' '}
                      <span>{selectedBooking.commission.calculationBasis || 'Base package price'}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Status Update Control */}
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '12px',
                  padding: '1.25rem',
                  background: '#ffffff',
                }}
              >
                <div style={{ fontWeight: 600, color: '#1e293b', marginBottom: '8px' }}>
                  Update Booking Status
                </div>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value)}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.875rem',
                    }}
                  >
                    <option value="pending_partner_confirmation">Pending Partner Confirmation</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="rejected">Rejected</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>

                  <input
                    type="text"
                    placeholder="Audit note / reason (optional)"
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    style={{
                      padding: '8px 12px',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.875rem',
                      flex: '1',
                      minWidth: '220px',
                    }}
                  />

                  <Button
                    variant="primary"
                    disabled={updatingStatus || newStatus === selectedBooking.status}
                    onClick={handleUpdateStatus}
                  >
                    {updatingStatus ? 'Updating...' : 'Save Status'}
                  </Button>
                </div>
              </div>

              {/* Payment Records & Reconciliation */}
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: '12px',
                  padding: '1.25rem',
                  background: '#ffffff',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '1rem',
                  }}
                >
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 600, color: '#1e293b' }}>
                      Payment Records & Reconciliation
                    </h3>
                    <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#64748b' }}>
                      Manual payment recording and balance reconciliation per client workflow.
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant={showPaymentForm ? 'outline' : 'primary'}
                    onClick={() => setShowPaymentForm(!showPaymentForm)}
                  >
                    {showPaymentForm ? 'Cancel' : '+ Record Payment'}
                  </Button>
                </div>

                {/* Record Payment Form */}
                {showPaymentForm && (
                  <form
                    onSubmit={handleRecordPayment}
                    style={{
                      background: '#f8fafc',
                      padding: '1rem',
                      borderRadius: '8px',
                      marginBottom: '1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '10px',
                    }}
                  >
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px' }}>
                      <div>
                        <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569' }}>
                          Amount ({selectedBooking.currency}) *
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          required
                          value={paymentForm.amount}
                          onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value })}
                          placeholder="e.g. 500"
                          style={{
                            width: '100%',
                            padding: '8px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            marginTop: '2px',
                          }}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569' }}>
                          Payment Type *
                        </label>
                        <select
                          value={paymentForm.paymentType}
                          onChange={(e) => setPaymentForm({ ...paymentForm, paymentType: e.target.value })}
                          style={{
                            width: '100%',
                            padding: '8px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            marginTop: '2px',
                          }}
                        >
                          <option value="deposit">Deposit</option>
                          <option value="balance">Balance</option>
                          <option value="full">Full Payment</option>
                          <option value="partial">Partial Payment</option>
                          <option value="refund">Refund</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569' }}>
                          Method *
                        </label>
                        <select
                          value={paymentForm.paymentMethod}
                          onChange={(e) => setPaymentForm({ ...paymentForm, paymentMethod: e.target.value })}
                          style={{
                            width: '100%',
                            padding: '8px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            marginTop: '2px',
                          }}
                        >
                          <option value="bank_transfer">Bank Transfer</option>
                          <option value="credit_card_manual">Credit / Debit Card</option>
                          <option value="cash">Cash</option>
                          <option value="wire">Wire</option>
                          <option value="other">Other</option>
                        </select>
                      </div>

                      <div>
                        <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569' }}>
                          Reference / Transaction ID
                        </label>
                        <input
                          type="text"
                          value={paymentForm.paymentReference}
                          onChange={(e) => setPaymentForm({ ...paymentForm, paymentReference: e.target.value })}
                          placeholder="e.g. WIRE-88912"
                          style={{
                            width: '100%',
                            padding: '8px',
                            borderRadius: '6px',
                            border: '1px solid #cbd5e1',
                            marginTop: '2px',
                          }}
                        />
                      </div>
                    </div>

                    <div>
                      <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569' }}>
                        Notes
                      </label>
                      <input
                        type="text"
                        value={paymentForm.notes}
                        onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                        placeholder="Internal reconciliation notes"
                        style={{
                          width: '100%',
                          padding: '8px',
                          borderRadius: '6px',
                          border: '1px solid #cbd5e1',
                          marginTop: '2px',
                        }}
                      />
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '6px' }}>
                      <Button variant="primary" type="submit" disabled={recordingPayment}>
                        {recordingPayment ? 'Recording...' : 'Save Payment'}
                      </Button>
                    </div>
                  </form>
                )}

                {/* Payments Table */}
                {(!selectedBooking.payments || selectedBooking.payments.length === 0) ? (
                  <div style={{ textAlign: 'center', padding: '1rem', color: '#94a3b8', fontSize: '0.875rem' }}>
                    No payment records recorded yet.
                  </div>
                ) : (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.825rem' }}>
                    <thead>
                      <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#64748b' }}>
                        <th style={{ padding: '8px' }}>Reference</th>
                        <th style={{ padding: '8px' }}>Type</th>
                        <th style={{ padding: '8px' }}>Method</th>
                        <th style={{ padding: '8px' }}>Amount</th>
                        <th style={{ padding: '8px' }}>Date</th>
                        <th style={{ padding: '8px' }}>Status</th>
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
                          <td style={{ padding: '8px' }}>
                            <span
                              style={{
                                padding: '2px 8px',
                                borderRadius: '4px',
                                fontSize: '0.75rem',
                                background: p.status === 'completed' ? '#dcfce7' : '#f1f5f9',
                                color: p.status === 'completed' ? '#166534' : '#475569',
                              }}
                            >
                              {p.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Service Items & Admin Completion (B7.5) */}
              {selectedBooking.serviceItems && selectedBooking.serviceItems.length > 0 && (
                <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1.25rem', background: '#ffffff' }}>
                  <h4 style={{ margin: '0 0 10px 0', fontSize: '0.95rem', fontWeight: 600, color: '#1e293b' }}>
                    Booking Service Items
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {selectedBooking.serviceItems.map((item) => (
                      <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: '#f8fafc', borderRadius: '8px' }}>
                        <div>
                          <strong style={{ textTransform: 'capitalize' }}>{String(item.serviceType || '').replace(/_/g, ' ')}</strong>{' '}
                          <StatusBadge status={item.serviceStatus} />
                        </div>
                        {item.serviceStatus === 'confirmed' && (
                          <Button
                            variant="outline"
                            disabled={adminCrBusy}
                            onClick={async () => {
                              try {
                                setAdminCrBusy(true);
                                await bookingApi.completeServiceItem(selectedBooking.id, item.id, {});
                                setActionSuccess('Service item marked completed.');
                                await openBookingDetail(selectedBooking.id);
                                loadBookings();
                              } catch (err) {
                                setActionError(err.message || 'Failed to complete service item.');
                              } finally {
                                setAdminCrBusy(false);
                              }
                            }}
                          >
                            Mark Completed
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Admin Change Request Oversight (B7.4/B7.5) */}
              {adminChangeRequests.length > 0 && (
                <div style={{ border: '1px solid #e2e8f0', borderRadius: '12px', padding: '1.25rem', background: '#ffffff' }}>
                  <h4 style={{ margin: '0 0 10px 0', fontSize: '0.95rem', fontWeight: 600, color: '#1e293b' }}>
                    Modification & Cancellation Requests
                  </h4>
                  <input
                    type="text"
                    placeholder="Admin decision notes (required when declining)..."
                    value={adminCrNotes}
                    onChange={(e) => setAdminCrNotes(e.target.value)}
                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #cbd5e1', marginBottom: '10px' }}
                  />
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {adminChangeRequests.map((cr) => (
                      <div key={cr.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '8px 10px', background: '#f8fafc', borderRadius: '8px', gap: '8px', flexWrap: 'wrap' }}>
                        <div>
                          <strong style={{ textTransform: 'capitalize' }}>{cr.requestType}</strong>{' '}
                          <StatusBadge status={cr.status} />
                          <div style={{ fontSize: '0.825rem', color: '#475569' }}>{cr.reason}</div>
                        </div>
                        {cr.status === 'pending' && (
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <Button
                              variant="primary"
                              disabled={adminCrBusy}
                              onClick={async () => {
                                try {
                                  setAdminCrBusy(true);
                                  await bookingApi.approveAdminChangeRequest(cr.id, {
                                    responseNotes: adminCrNotes.trim() || undefined,
                                  });
                                  setActionSuccess('Change request approved.');
                                  setAdminCrNotes('');
                                  await openBookingDetail(selectedBooking.id);
                                  loadBookings();
                                } catch (err) {
                                  setActionError(err.message || 'Failed to approve request.');
                                } finally {
                                  setAdminCrBusy(false);
                                }
                              }}
                            >
                              Approve
                            </Button>
                            <Button
                              variant="outline"
                              disabled={adminCrBusy || adminCrNotes.trim().length < 3}
                              onClick={async () => {
                                try {
                                  setAdminCrBusy(true);
                                  await bookingApi.declineAdminChangeRequest(cr.id, {
                                    responseNotes: adminCrNotes.trim(),
                                  });
                                  setActionSuccess('Change request declined.');
                                  setAdminCrNotes('');
                                  await openBookingDetail(selectedBooking.id);
                                  loadBookings();
                                } catch (err) {
                                  setActionError(err.message || 'Failed to decline request.');
                                } finally {
                                  setAdminCrBusy(false);
                                }
                              }}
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

              {/* Status History Audit Trail */}
              {selectedBooking.statusHistories && selectedBooking.statusHistories.length > 0 && (
                <div
                  style={{
                    border: '1px solid #e2e8f0',
                    borderRadius: '12px',
                    padding: '1.25rem',
                    background: '#ffffff',
                  }}
                >
                  <h4 style={{ margin: '0 0 10px 0', fontSize: '0.95rem', fontWeight: 600, color: '#1e293b' }}>
                    Booking Lifecycle Audit History
                  </h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '0.825rem' }}>
                    {selectedBooking.statusHistories.map((h) => (
                      <div
                        key={h.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          padding: '6px 10px',
                          background: '#f8fafc',
                          borderRadius: '6px',
                        }}
                      >
                        <div>
                          <strong>{h.fromStatus || 'Created'}</strong> →{' '}
                          <strong style={{ color: '#0f766e' }}>{h.toStatus}</strong>
                          {(h.reason || h.note) && <span style={{ color: '#64748b', marginLeft: '8px' }}>({h.reason || h.note})</span>}
                        </div>
                        <div style={{ color: '#94a3b8' }}>
                          {new Date(h.createdAt).toLocaleString()}
                        </div>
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
  );
}
