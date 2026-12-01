import { useEffect, useState, useCallback, useMemo } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  FiArrowLeft,
  FiCheck,
  FiCheckCircle,
  FiCalendar,
  FiEye,
  FiLayers,
  FiAlertCircle,
  FiX,
  FiFileText,
} from 'react-icons/fi';
import { Button, ConfirmDialog, Spinner, EmptyState, ErrorState, toast } from '@troublefree/ui';
import { quoteRequestApi } from '../lib/api.js';
import {
  QUOTE_REQUEST_STATUS_META,
  SERVICE_DISPLAY_NAMES,
} from '../features/booking/quoteRequestHelpers.js';

const OFFER_SCOPE_LABELS = {
  single_service: 'Single Service',
  multi_service: 'Multi-Service',
  consolidated: 'Consolidated Package',
};

const QUOTATION_STATUS_META = {
  submitted: { label: 'Submitted', bg: '#EFF6FF', color: '#1D4ED8' },
  under_review: { label: 'Under Review', bg: '#FEF3C7', color: '#B45309' },
  accepted_by_customer: { label: 'Selected by You', bg: '#DCFCE7', color: '#15803D' },
  accepted: { label: 'Accepted', bg: '#DCFCE7', color: '#15803D' },
  revised: { label: 'Superseded (Revised)', bg: '#F1F5F9', color: '#475569' },
  rejected: { label: 'Declined', bg: '#FEE2E2', color: '#B91C1C' },
  expired: { label: 'Expired', bg: '#FEE2E2', color: '#B91C1C' },
  withdrawn: { label: 'Withdrawn', bg: '#F1F5F9', color: '#64748B' },
};

function formatMoney(amount, currency = 'USD') {
  if (amount === undefined || amount === null || Number.isNaN(Number(amount))) {
    return '—';
  }
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency || 'USD',
    }).format(Number(amount));
  } catch {
    return `${currency || 'USD'} ${Number(amount).toFixed(2)}`;
  }
}

function isQuotationExpired(quotation) {
  if (quotation?.status === 'expired') return true;
  if (!quotation?.validUntil) return false;
  const today = new Date().toISOString().slice(0, 10);
  return String(quotation.validUntil).slice(0, 10) < today;
}

export function QuoteRequestQuotationsPage() {
  const { quoteRequestId } = useParams();
  const [quoteRequest, setQuoteRequest] = useState(null);
  const [quotations, setQuotations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detailQuotation, setDetailQuotation] = useState(null);
  const [confirmSelectQuotation, setConfirmSelectQuotation] = useState(null);
  const [selectingId, setSelectingId] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [reqRes, quotesRes] = await Promise.all([
        quoteRequestApi.getById(quoteRequestId),
        quoteRequestApi.listQuotations(quoteRequestId),
      ]);
      const reqObj = reqRes?.quoteRequest ?? reqRes;
      const list = Array.isArray(quotesRes) ? quotesRes : (quotesRes?.quotations ?? []);
      setQuoteRequest(reqObj);
      setQuotations(list);
    } catch (err) {
      setError(err?.message || 'Failed to load quotations for this request.');
    } finally {
      setLoading(false);
    }
  }, [quoteRequestId]);

  useEffect(() => {
    if (quoteRequestId) {
      loadData();
    }
  }, [quoteRequestId, loadData]);

  const selectedQuotation = useMemo(
    () =>
      quotations.find(
        (q) => q.isSelected || q.status === 'accepted_by_customer' || q.status === 'accepted',
      ) || null,
    [quotations],
  );

  const requestHasSelection =
    quoteRequest?.status === 'customer_selected' || Boolean(selectedQuotation);

  const handleConfirmSelect = async () => {
    if (!confirmSelectQuotation) return;
    const targetId = confirmSelectQuotation.id;
    setSelectingId(targetId);
    setError('');
    try {
      await quoteRequestApi.selectQuotation(quoteRequestId, targetId);
      toast.success('Quotation selected successfully.');
      setConfirmSelectQuotation(null);
      await loadData();
    } catch (err) {
      const msg = err?.message || 'Failed to select quotation.';
      setError(msg);
      toast.error(msg);
    } finally {
      setSelectingId(null);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: '60px 20px' }}>
        <Spinner />
      </div>
    );
  }

  if (error && !quoteRequest) {
    return (
      <main style={{ maxWidth: '1120px', margin: '0 auto', padding: '24px 16px' }}>
        <ErrorState
          title="Could not load quotation comparison"
          message={error}
          onRetry={loadData}
        />
      </main>
    );
  }

  const reqMeta = QUOTE_REQUEST_STATUS_META[quoteRequest?.status] || {
    label: quoteRequest?.status || 'Unknown',
    bg: '#F1F5F9',
    color: '#334155',
  };
  const requestedServices = Array.isArray(quoteRequest?.services) ? quoteRequest.services : [];

  return (
    <main style={{ maxWidth: '1200px', margin: '0 auto', padding: '24px 16px' }}>
      <Link
        to="/travel-requests"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          color: '#0C4E28',
          fontWeight: 600,
          textDecoration: 'none',
          marginBottom: '16px',
        }}
      >
        <FiArrowLeft /> Back to My Requests
      </Link>

      {/* Request Overview Header */}
      <section
        style={{
          background: '#FFFFFF',
          border: '1px solid #E2DCD1',
          borderRadius: '12px',
          padding: '20px',
          marginBottom: '20px',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: '12px',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'monospace',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  color: '#147D33',
                  background: '#E5F2EA',
                  padding: '3px 10px',
                  borderRadius: '6px',
                }}
              >
                {quoteRequest?.referenceNo || `#${quoteRequestId}`}
              </span>
              <span
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: '999px',
                  backgroundColor: reqMeta.bg,
                  color: reqMeta.color,
                }}
              >
                {reqMeta.label}
              </span>
            </div>
            <h1 style={{ margin: '10px 0 4px', fontSize: '1.5rem', color: '#0F172A' }}>
              {quoteRequest?.title || 'Compare & Select Partner Quotations'}
            </h1>
            <p style={{ margin: 0, color: '#475569', fontSize: '0.9rem' }}>
              {quotations.length} quotation{quotations.length === 1 ? '' : 's'} received •{' '}
              {requestedServices.length} requested service
              {requestedServices.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>

        {/* Requested Services Summary */}
        {requestedServices.length > 0 && (
          <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid #F1F5F9' }}>
            <div
              style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569', marginBottom: '8px' }}
            >
              REQUESTED SERVICES
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {requestedServices.map((svc) => (
                <span
                  key={svc.id}
                  style={{
                    fontSize: '0.82rem',
                    padding: '5px 10px',
                    borderRadius: '8px',
                    background: '#F8FAFC',
                    border: '1px solid #E2E8F0',
                    color: '#1E293B',
                  }}
                >
                  <strong>{SERVICE_DISPLAY_NAMES[svc.serviceType] || svc.serviceType}</strong>
                  {svc.destinationCity ? ` • ${svc.destinationCity}` : ''}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {error && (
        <div
          role="alert"
          style={{
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            color: '#991B1B',
            borderRadius: '10px',
            padding: '12px 16px',
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
          }}
        >
          <FiAlertCircle />
          <span>{error}</span>
        </div>
      )}

      {selectedQuotation && (
        <section
          style={{
            background: '#F0FDF4',
            border: '1px solid #BBF7D0',
            borderRadius: '12px',
            padding: '16px 20px',
            marginBottom: '20px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: '#166534' }}>
            <FiCheckCircle size={20} />
            <div>
              <strong>Offer Selected:</strong>{' '}
              {selectedQuotation.agency?.agencyName || `Partner #${selectedQuotation.agencyId}`} (
              {formatMoney(selectedQuotation.totalAmount, selectedQuotation.currency)})
              <div style={{ fontSize: '0.84rem', color: '#15803D', marginTop: '2px' }}>
                Your selection is recorded. You may still review all received offers below.
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Quotations Comparison Grid */}
      {quotations.length === 0 ? (
        <EmptyState
          icon={<FiLayers size={38} />}
          title="No quotations received yet"
          message="Once matched travel partners submit offers for your requested services, you can compare coverage, pricing, and validity here."
        />
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 330px), 1fr))',
            gap: '16px',
          }}
        >
          {quotations.map((q) => {
            const expired = isQuotationExpired(q);
            const isSelected =
              q.isSelected || q.status === 'accepted_by_customer' || q.status === 'accepted';
            const statusKey = expired && q.status === 'submitted' ? 'expired' : q.status;
            const statusMeta = QUOTATION_STATUS_META[statusKey] || {
              label: q.status,
              bg: '#F1F5F9',
              color: '#334155',
            };
            const scopeIds = new Set((q.coveredServiceIds || []).map((id) => Number(id)));
            const hasValidScope = requestedServices.length === 0 || scopeIds.size > 0;
            const isEligibleToSelect =
              !requestHasSelection &&
              !expired &&
              hasValidScope &&
              ['submitted', 'under_review'].includes(q.status);

            return (
              <article
                key={q.id}
                style={{
                  background: '#FFFFFF',
                  border: isSelected ? '2px solid #15803D' : '1px solid #E2DCD1',
                  borderRadius: '12px',
                  padding: '18px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '14px',
                  boxShadow: isSelected
                    ? '0 4px 14px rgba(21, 128, 61, 0.12)'
                    : '0 1px 3px rgba(0,0,0,0.04)',
                }}
              >
                <div>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: '8px',
                      marginBottom: '10px',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '1.05rem', color: '#0F172A' }}>
                        {q.agency?.agencyName || `Partner #${q.agencyId}`}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#64748B', marginTop: '2px' }}>
                        {OFFER_SCOPE_LABELS[q.offerScope] || 'Service Offer'} • v{q.version || 1}
                        {q.isRevised ? ' (Revised)' : ''}
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: '999px',
                        backgroundColor: statusMeta.bg,
                        color: statusMeta.color,
                      }}
                    >
                      {statusMeta.label}
                    </span>
                  </div>

                  {/* Authoritative Total */}
                  <div
                    style={{
                      background: '#F8FAFC',
                      borderRadius: '8px',
                      padding: '12px',
                      marginBottom: '12px',
                    }}
                  >
                    <div style={{ fontSize: '0.75rem', color: '#64748B' }}>Total Price</div>
                    <div style={{ fontSize: '1.45rem', fontWeight: 800, color: '#0C4E28' }}>
                      {formatMoney(q.totalAmount, q.currency)}
                    </div>
                    <div
                      style={{
                        fontSize: '0.78rem',
                        color: '#64748B',
                        marginTop: '4px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '6px',
                      }}
                    >
                      <FiCalendar size={13} />
                      <span>
                        Valid until: {q.validUntil || 'Not specified'}
                        {expired ? ' (Expired)' : ''}
                      </span>
                    </div>
                  </div>

                  {/* Authoritative Service Coverage */}
                  <div style={{ marginBottom: '12px' }}>
                    <div
                      style={{
                        fontSize: '0.76rem',
                        fontWeight: 700,
                        color: '#475569',
                        marginBottom: '6px',
                      }}
                    >
                      SERVICE COVERAGE
                    </div>
                    {scopeIds.size === 0 ? (
                      <div style={{ fontSize: '0.82rem', color: '#B45309' }}>
                        No covered services specified
                      </div>
                    ) : requestedServices.length > 0 ? (
                      <ul
                        style={{
                          listStyle: 'none',
                          padding: 0,
                          margin: 0,
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '4px',
                        }}
                      >
                        {requestedServices.map((svc) => {
                          const covered = scopeIds.has(Number(svc.id));
                          return (
                            <li
                              key={svc.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px',
                                fontSize: '0.83rem',
                                color: covered ? '#166534' : '#94A3B8',
                              }}
                            >
                              {covered ? <FiCheck size={14} /> : <FiX size={14} />}
                              <span>
                                {SERVICE_DISPLAY_NAMES[svc.serviceType] || svc.serviceType}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <div style={{ fontSize: '0.82rem', color: '#166534' }}>
                        Covers {scopeIds.size} service(s)
                      </div>
                    )}
                  </div>

                  {q.notes && (
                    <p
                      style={{
                        fontSize: '0.83rem',
                        color: '#475569',
                        margin: '0 0 8px',
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}
                    >
                      {q.notes}
                    </p>
                  )}
                </div>

                {/* Actions */}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  <Button
                    variant="outline"
                    onClick={() => setDetailQuotation(q)}
                    style={{
                      flex: '1 1 120px',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                    }}
                  >
                    <FiEye size={14} /> View Details
                  </Button>

                  {isSelected ? (
                    <Button
                      variant="primary"
                      disabled
                      style={{ flex: '1 1 130px', backgroundColor: '#15803D', opacity: 0.9 }}
                    >
                      Selected
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      disabled={!isEligibleToSelect || selectingId === q.id}
                      onClick={() => setConfirmSelectQuotation(q)}
                      style={{ flex: '1 1 130px' }}
                    >
                      {selectingId === q.id ? 'Selecting…' : 'Select Offer'}
                    </Button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Quotation Detail Modal */}
      {detailQuotation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quotation Details"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
        >
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: '14px',
              maxWidth: '760px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '24px',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: '16px',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: '1.3rem', color: '#0F172A' }}>
                  Quotation #{detailQuotation.id} —{' '}
                  {detailQuotation.agency?.agencyName || `Partner #${detailQuotation.agencyId}`}
                </h2>
                <div style={{ fontSize: '0.85rem', color: '#64748B', marginTop: '2px' }}>
                  {OFFER_SCOPE_LABELS[detailQuotation.offerScope] || 'Offer'} • Version{' '}
                  {detailQuotation.version || 1} • Valid Until:{' '}
                  {detailQuotation.validUntil || 'Not specified'}
                </div>
              </div>
              <Button variant="outline" onClick={() => setDetailQuotation(null)}>
                Close
              </Button>
            </div>

            {/* Items */}
            <h3 style={{ fontSize: '0.95rem', margin: '14px 0 8px' }}>Line Items</h3>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: '0.86rem',
                marginBottom: '14px',
              }}
            >
              <thead>
                <tr
                  style={{ borderBottom: '1px solid #E2E8F0', textAlign: 'left', color: '#475569' }}
                >
                  <th style={{ padding: '6px 4px' }}>Item</th>
                  <th style={{ padding: '6px 4px' }}>Qty</th>
                  <th style={{ padding: '6px 4px' }}>Unit Price</th>
                  <th style={{ padding: '6px 4px', textAlign: 'right' }}>Total</th>
                </tr>
              </thead>
              <tbody>
                {(detailQuotation.items || []).map((it) => (
                  <tr key={it.id} style={{ borderBottom: '1px solid #F1F5F9' }}>
                    <td style={{ padding: '8px 4px' }}>
                      <strong>{it.title}</strong>
                      {it.description ? (
                        <div style={{ color: '#64748B', fontSize: '0.8rem' }}>{it.description}</div>
                      ) : null}
                    </td>
                    <td style={{ padding: '8px 4px' }}>{it.quantity}</td>
                    <td style={{ padding: '8px 4px' }}>
                      {formatMoney(it.unitPrice, detailQuotation.currency)}
                    </td>
                    <td style={{ padding: '8px 4px', textAlign: 'right', fontWeight: 600 }}>
                      {formatMoney(it.totalPrice, detailQuotation.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Totals */}
            <div
              style={{
                background: '#F8FAFC',
                borderRadius: '8px',
                padding: '12px',
                marginBottom: '16px',
                fontSize: '0.9rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Subtotal</span>
                <span>{formatMoney(detailQuotation.subtotal, detailQuotation.currency)}</span>
              </div>
              {Number(detailQuotation.taxAmount) > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px' }}>
                  <span>Tax ({detailQuotation.taxRate || 0}%)</span>
                  <span>{formatMoney(detailQuotation.taxAmount, detailQuotation.currency)}</span>
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  marginTop: '8px',
                  paddingTop: '8px',
                  borderTop: '1px solid #E2E8F0',
                  fontWeight: 800,
                  fontSize: '1.05rem',
                  color: '#0C4E28',
                }}
              >
                <span>Total</span>
                <span>{formatMoney(detailQuotation.totalAmount, detailQuotation.currency)}</span>
              </div>
            </div>

            {detailQuotation.inclusions?.length > 0 && (
              <div style={{ marginBottom: '12px' }}>
                <strong style={{ fontSize: '0.88rem' }}>Inclusions</strong>
                <ul style={{ margin: '4px 0', paddingLeft: '18px', fontSize: '0.86rem' }}>
                  {detailQuotation.inclusions.map((inc, idx) => (
                    <li key={idx}>{inc}</li>
                  ))}
                </ul>
              </div>
            )}

            {detailQuotation.exclusions?.length > 0 && (
              <div style={{ marginBottom: '12px' }}>
                <strong style={{ fontSize: '0.88rem' }}>Exclusions</strong>
                <ul style={{ margin: '4px 0', paddingLeft: '18px', fontSize: '0.86rem' }}>
                  {detailQuotation.exclusions.map((exc, idx) => (
                    <li key={idx}>{exc}</li>
                  ))}
                </ul>
              </div>
            )}

            {detailQuotation.cancellationPolicy && (
              <div style={{ marginBottom: '12px', fontSize: '0.86rem' }}>
                <strong>Cancellation Policy:</strong> {detailQuotation.cancellationPolicy}
              </div>
            )}

            {detailQuotation.termsConditions && (
              <div style={{ marginBottom: '12px', fontSize: '0.86rem' }}>
                <strong>Terms & Conditions:</strong> {detailQuotation.termsConditions}
              </div>
            )}

            {detailQuotation.notes && (
              <div style={{ marginBottom: '12px', fontSize: '0.86rem' }}>
                <strong>Notes:</strong> {detailQuotation.notes}
              </div>
            )}

            {detailQuotation.attachments?.length > 0 && (
              <div style={{ marginBottom: '12px', fontSize: '0.86rem' }}>
                <strong>Attachments:</strong>
                <ul style={{ margin: '4px 0', paddingLeft: '18px' }}>
                  {detailQuotation.attachments.map((att, idx) => (
                    <li key={att.id || idx}>
                      <FiFileText size={13} style={{ marginRight: '4px' }} />
                      {att.fileName || 'Attachment'}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Selection Confirmation Dialog */}
      {confirmSelectQuotation && (
        <ConfirmDialog
          isOpen={Boolean(confirmSelectQuotation)}
          title="Select This Quotation?"
          message={`Select offer from ${confirmSelectQuotation.agency?.agencyName || `Partner #${confirmSelectQuotation.agencyId}`} for ${formatMoney(confirmSelectQuotation.totalAmount, confirmSelectQuotation.currency)}? This records your selection without initiating payment or booking.`}
          confirmText={selectingId ? 'Selecting…' : 'Confirm Selection'}
          cancelText="Cancel"
          onConfirm={handleConfirmSelect}
          onCancel={() => setConfirmSelectQuotation(null)}
        />
      )}
    </main>
  );
}

export default QuoteRequestQuotationsPage;
