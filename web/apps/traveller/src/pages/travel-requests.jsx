import { useEffect, useState, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  FiInbox,
  FiMapPin,
  FiCalendar,
  FiUsers,
  FiBriefcase,
  FiArrowRight,
  FiPlus,
  FiClock,
  FiSearch,
  FiTrash2,
  FiLayers,
  FiCheckCircle,
  FiEye,
  FiX,
  FiFileText,
} from 'react-icons/fi';
import {
  PageHeader,
  Button,
  StatusBadge,
  Skeleton,
  EmptyState,
  ErrorState,
  ConfirmDialog,
  toast,
  getTravelRequestDisplayName,
  formatRequestIdentifier,
} from '@troublefree/ui';
import { travelRequestApi, quoteRequestApi } from '../lib/api.js';
import { MotionPage } from '../components/motion/MotionPage.jsx';
import { BookingProgressTimeline } from '../components/portal/BookingProgressTimeline.jsx';
import { resolveDestinationImage } from '../components/portal/destinationMedia.js';
import {
  QUOTE_REQUEST_STATUS_META,
  SERVICE_DISPLAY_NAMES,
} from '../features/booking/quoteRequestHelpers.js';

function formatDateRange(start, end) {
  if (!start) return 'Flexible Dates';
  if (!end || start === end) return start;
  return `${start} — ${end}`;
}

const VALID_FILTERS = ['ALL', 'SUBMITTED', 'QUOTED', 'ACCEPTED', 'DRAFT'];

function matchesQuoteRequestStatus(qr, filterStatus) {
  const s = String(qr?.status || '').toLowerCase();
  if (filterStatus === 'ALL') return true;
  if (filterStatus === 'SUBMITTED') {
    return ['submitted', 'under_review', 'partner_assigned', 'waiting_for_offers', 'matching'].includes(s);
  }
  if (filterStatus === 'QUOTED') {
    return ['offers_ready', 'quoted'].includes(s);
  }
  if (filterStatus === 'ACCEPTED') {
    return ['customer_selected', 'booking_handoff', 'accepted', 'completed'].includes(s);
  }
  if (filterStatus === 'DRAFT') {
    return s === 'draft';
  }
  return s === filterStatus.toLowerCase();
}

function matchesClassicStatus(r, filterStatus) {
  const s = String(r?.status || '').toLowerCase();
  if (filterStatus === 'ALL') return true;
  if (filterStatus === 'QUOTED') {
    return (
      s === 'quoted' ||
      (r.quotesCount && r.quotesCount > 0) ||
      (r.quotationsCount && r.quotationsCount > 0) ||
      (Array.isArray(r.Quotations) && r.Quotations.length > 0)
    );
  }
  if (filterStatus === 'ACCEPTED') {
    return ['accepted', 'job_created', 'completed', 'confirmed'].includes(s);
  }
  return s === filterStatus.toLowerCase();
}

export function TravelRequestsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialParam = String(searchParams.get('status') || 'ALL').toUpperCase();
  const [filterStatus, setFilterStatus] = useState(
    VALID_FILTERS.includes(initialParam) ? initialParam : 'ALL',
  );

  const [items, setItems] = useState([]);
  const [quoteRequests, setQuoteRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const [requestToDelete, setRequestToDelete] = useState(null);
  const [quoteRequestToDelete, setQuoteRequestToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [selectedQuoteRequest, setSelectedQuoteRequest] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Sync filter tab when navigating via sidebar (e.g. Quotations -> ?status=quoted)
  useEffect(() => {
    const param = String(searchParams.get('status') || 'ALL').toUpperCase();
    const next = VALID_FILTERS.includes(param) ? param : 'ALL';
    setFilterStatus(next);
  }, [searchParams]);

  const handleSelectFilter = (st) => {
    setFilterStatus(st);
    if (st === 'ALL') {
      searchParams.delete('status');
    } else {
      searchParams.set('status', st.toLowerCase());
    }
    setSearchParams(searchParams, { replace: true });
  };

  const loadRequests = async () => {
    setLoading(true);
    setError(null);
    try {
      const [classicRes, masterRes] = await Promise.allSettled([
        travelRequestApi.list(),
        typeof quoteRequestApi?.getMyRequests === 'function'
          ? quoteRequestApi.getMyRequests()
          : Promise.resolve([]),
      ]);

      let classicFailedReason = null;
      if (classicRes.status === 'fulfilled') {
        const data = classicRes.value;
        const list = Array.isArray(data) ? data : (data?.requests ?? data?.items ?? []);
        setItems(list);
      } else {
        setItems([]);
        classicFailedReason = classicRes.reason;
      }

      let hasQuoteRequests = false;
      if (masterRes.status === 'fulfilled') {
        const qData = masterRes.value;
        const qList = Array.isArray(qData) ? qData : (qData?.items ?? qData?.quoteRequests ?? []);
        setQuoteRequests(qList);
        hasQuoteRequests = qList.length > 0;
      }

      if (classicFailedReason) {
        const isEmailVerificationGate = classicFailedReason?.code === 'AUTH_EMAIL_NOT_VERIFIED';
        if (!isEmailVerificationGate && !hasQuoteRequests) {
          throw classicFailedReason;
        }
        if (masterRes.status === 'rejected' && !isEmailVerificationGate) {
          throw classicFailedReason;
        }
      }
    } catch (e) {
      setError(e?.message ?? 'Failed to load travel requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const metrics = useMemo(() => {
    const total = items.length + quoteRequests.length;
    const submitted =
      items.filter((r) => matchesClassicStatus(r, 'SUBMITTED')).length +
      quoteRequests.filter((qr) => matchesQuoteRequestStatus(qr, 'SUBMITTED')).length;
    const quoted =
      items.filter((r) => matchesClassicStatus(r, 'QUOTED')).length +
      quoteRequests.filter((qr) => matchesQuoteRequestStatus(qr, 'QUOTED')).length;
    const accepted =
      items.filter((r) => matchesClassicStatus(r, 'ACCEPTED')).length +
      quoteRequests.filter((qr) => matchesQuoteRequestStatus(qr, 'ACCEPTED')).length;
    return { total, submitted, quoted, accepted };
  }, [items, quoteRequests]);

  const filteredItems = useMemo(() => {
    return items.filter((r) => {
      if (!matchesClassicStatus(r, filterStatus)) return false;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const disp = getTravelRequestDisplayName(r).toLowerCase();
        const idStr = String(r.id);
        const refStr = formatRequestIdentifier(r.id).toLowerCase();
        const pkg = (r.packageType || '').toLowerCase();
        return (
          disp.includes(query) ||
          idStr.includes(query) ||
          refStr.includes(query) ||
          pkg.includes(query)
        );
      }
      return true;
    });
  }, [items, filterStatus, searchQuery]);

  const filteredQuoteRequests = useMemo(() => {
    return quoteRequests.filter((qr) => {
      if (!matchesQuoteRequestStatus(qr, filterStatus)) return false;
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const title = String(qr.title || '').toLowerCase();
        const ref = String(qr.referenceNo || '').toLowerCase();
        const servicesStr = (qr.services || [])
          .map((s) => `${s.serviceType || ''} ${SERVICE_DISPLAY_NAMES[s.serviceType] || ''}`)
          .join(' ')
          .toLowerCase();
        return title.includes(query) || ref.includes(query) || servicesStr.includes(query);
      }
      return true;
    });
  }, [quoteRequests, filterStatus, searchQuery]);

  const openQuoteRequestDetails = async (qr) => {
    setSelectedQuoteRequest(qr);
    if (typeof quoteRequestApi?.getByReferenceOrId !== 'function') return;
    setDetailLoading(true);
    try {
      const fresh = await quoteRequestApi.getByReferenceOrId(qr.referenceNo || qr.id);
      const record = fresh?.quoteRequest || fresh?.data || fresh;
      if (record) setSelectedQuoteRequest(record);
    } catch {
      // Keep summary record already in modal
    } finally {
      setDetailLoading(false);
    }
  };

  const handleDeleteRequest = async () => {
    if (!requestToDelete || deleting) return;
    setDeleting(true);
    try {
      const res = await travelRequestApi.delete(requestToDelete.id);
      const isArchived = res?.archived;
      toast.success(
        isArchived
          ? `Request ${formatRequestIdentifier(requestToDelete.id)} archived from your workspace.`
          : `Draft ${formatRequestIdentifier(requestToDelete.id)} deleted successfully.`,
      );
      setRequestToDelete(null);
      await loadRequests();
    } catch (err) {
      toast.error(err?.message || 'Could not delete travel request.');
    } finally {
      setDeleting(false);
    }
  };

  const handleDeleteQuoteRequest = async () => {
    if (!quoteRequestToDelete || deleting) return;
    setDeleting(true);
    try {
      const ref = quoteRequestToDelete.referenceNo || quoteRequestToDelete.id;
      const res = await quoteRequestApi.delete(ref);
      toast.success(
        res?.deleted
          ? `Request ${ref} deleted permanently.`
          : `Request ${ref} has been cancelled.`,
      );
      setQuoteRequestToDelete(null);
      if (selectedQuoteRequest?.referenceNo === quoteRequestToDelete.referenceNo) {
        setSelectedQuoteRequest(null);
      }
      await loadRequests();
    } catch (err) {
      toast.error(err?.message || 'Could not delete or cancel quote request.');
    } finally {
      setDeleting(false);
    }
  };

  const totalVisible = filteredItems.length + filteredQuoteRequests.length;

  return (
    <MotionPage>
      <main className="tf-portal-page qmt-portal-wrap" aria-label="Travel Requests Page">
        <PageHeader
          title="Travel Requests"
          subtitle="Track every request stage, view full details, compare custom agency offers, and manage or delete requests."
          actions={
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <Link to="/book/multi-service" className="qmt-btn-outline-emerald">
                + Multi-Service Request
              </Link>
              <Link to="/plan-trip" className="qmt-btn-orange">
                <FiPlus size={16} /> Plan New Trip
              </Link>
            </div>
          }
        />

        {/* Metrics Row */}
        <div className="qmt-stat-grid">
          <div className="qmt-stat-card">
            <div className="qmt-stat-icon">
              <FiInbox size={20} />
            </div>
            <div>
              <div className="qmt-stat-value">{metrics.total}</div>
              <div className="qmt-stat-label">Total Requests</div>
            </div>
          </div>
          <div className="qmt-stat-card">
            <div className="qmt-stat-icon">
              <FiClock size={20} />
            </div>
            <div>
              <div className="qmt-stat-value">{metrics.submitted}</div>
              <div className="qmt-stat-label">Submitted / Open</div>
            </div>
          </div>
          <div className="qmt-stat-card">
            <div className="qmt-stat-icon is-orange">
              <FiLayers size={20} />
            </div>
            <div>
              <div className="qmt-stat-value">{metrics.quoted}</div>
              <div className="qmt-stat-label">Quotes Received</div>
            </div>
          </div>
          <div className="qmt-stat-card">
            <div className="qmt-stat-icon">
              <FiCheckCircle size={20} />
            </div>
            <div>
              <div className="qmt-stat-value">{metrics.accepted}</div>
              <div className="qmt-stat-label">Accepted Bookings</div>
            </div>
          </div>
        </div>

        {/* Filters & Search Bar (applies to BOTH QuoteRequests AND Classic Travel Requests) */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '12px',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {VALID_FILTERS.map((st) => {
              const active = filterStatus === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleSelectFilter(st)}
                  style={{
                    padding: '7px 14px',
                    borderRadius: '999px',
                    border: active ? '1.5px solid #0C4E28' : '1px solid var(--qmt-border)',
                    background: active ? '#0C4E28' : '#fff',
                    color: active ? '#fff' : 'var(--qmt-muted)',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  {st === 'ALL' ? 'All Requests' : st.charAt(0) + st.slice(1).toLowerCase()}
                </button>
              );
            })}
          </div>

          <div style={{ position: 'relative', minWidth: 'min(100%, 240px)', flex: '0 1 300px' }}>
            <FiSearch
              size={15}
              style={{
                position: 'absolute',
                left: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#717D79',
              }}
            />
            <input
              type="text"
              placeholder="Search destination, QMT/QRY-ID…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: '9px 12px 9px 36px',
                borderRadius: '10px',
                border: '1px solid var(--qmt-border-strong)',
                background: '#fff',
                fontSize: '0.85rem',
                outline: 'none',
              }}
            />
          </div>
        </div>

        {/* Loading / Error / Empty States */}
        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <Skeleton height="170px" borderRadius="18px" />
            <Skeleton height="170px" borderRadius="18px" />
          </div>
        ) : error ? (
          <ErrorState
            title="Could not load travel requests"
            message={error}
            onRetry={loadRequests}
          />
        ) : totalVisible === 0 ? (
          <div className="qmt-explorer-card">
            <EmptyState
              icon={<FiInbox size={40} />}
              title="No travel requests found"
              message={
                searchQuery || filterStatus !== 'ALL'
                  ? `No requests match "${filterStatus === 'ALL' ? searchQuery : filterStatus.toLowerCase()}". Try selecting All Requests.`
                  : 'You have not submitted any travel requests yet. Start by planning your first route!'
              }
              action={
                filterStatus !== 'ALL' || searchQuery ? (
                  <button
                    type="button"
                    className="qmt-btn-outline-emerald"
                    onClick={() => {
                      setSearchQuery('');
                      handleSelectFilter('ALL');
                    }}
                  >
                    Show All Requests
                  </button>
                ) : (
                  <Link to="/plan-trip" className="qmt-btn-orange">
                    Create Travel Request
                  </Link>
                )
              }
            />
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
            {/* Multi-Service Master Quote Requests */}
            {filteredQuoteRequests.map((qr, idx) => {
              const meta = QUOTE_REQUEST_STATUS_META[qr.status] || {
                label: qr.status,
                bg: '#E5F2EA',
                color: '#0C4E28',
              };
              const title = qr.title || 'Multi-Service Travel Request';
              const img = resolveDestinationImage(title, idx + 2);
              const canDelete = !['booking_handoff', 'accepted', 'completed'].includes(
                String(qr.status || '').toLowerCase(),
              );

              return (
                <article key={`qr-${qr.id ?? qr.referenceNo}`} className="qmt-req-card">
                  <div className="qmt-req-thumb">
                    <img src={img} alt={title} loading="lazy" />
                    <div className="qmt-media-pills">
                      <span className="qmt-pill">{qr.referenceNo}</span>
                    </div>
                  </div>
                  <div className="qmt-req-body">
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: '10px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <h3 className="qmt-trip-title" style={{ fontSize: '1.12rem' }}>
                          {title}
                        </h3>
                        <div style={{ fontSize: '0.82rem', color: 'var(--qmt-muted)', marginTop: '4px' }}>
                          {(qr.services || [])
                            .map((s) => SERVICE_DISPLAY_NAMES[s.serviceType] || s.serviceType)
                            .join(' • ') || 'Multi-Service Request'}
                        </div>
                        <div className="qmt-trip-meta" style={{ marginTop: '6px' }}>
                          {(qr.overallStartDate || qr.overallEndDate) && (
                            <span>
                              <FiCalendar size={13} /> {formatDateRange(qr.overallStartDate, qr.overallEndDate)}
                            </span>
                          )}
                          {qr.adultsCount && (
                            <span>
                              <FiUsers size={13} /> {qr.adultsCount} Adult{Number(qr.adultsCount) === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                      </div>
                      <span
                        style={{
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          padding: '4px 10px',
                          borderRadius: '999px',
                          backgroundColor: meta.bg,
                          color: meta.color,
                        }}
                      >
                        {meta.label}
                      </span>
                    </div>

                    <BookingProgressTimeline mode="request" status={qr.status} compact />

                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'flex-end',
                        gap: '8px',
                        flexWrap: 'wrap',
                        paddingTop: '0.55rem',
                        borderTop: '1px solid rgba(12,78,40,0.08)',
                      }}
                    >
                      <button
                        type="button"
                        className="qmt-btn-outline-emerald"
                        style={{ minHeight: '38px', padding: '6px 14px' }}
                        onClick={() => openQuoteRequestDetails(qr)}
                      >
                        <FiEye size={14} /> View Details
                      </button>

                      {qr.status === 'draft' ? (
                        <Link
                          to={`/book/multi-service?draft=${encodeURIComponent(qr.referenceNo)}`}
                          className="qmt-btn-emerald"
                          style={{ minHeight: '38px', padding: '6px 14px' }}
                        >
                          Resume Draft
                        </Link>
                      ) : (
                        <Link
                          to={`/quote-requests/${encodeURIComponent(qr.referenceNo || qr.id)}/quotations`}
                          className="qmt-btn-orange"
                          style={{ minHeight: '38px', padding: '6px 14px', fontSize: '0.84rem' }}
                        >
                          Compare & Select Offers <FiArrowRight size={14} />
                        </Link>
                      )}

                      {canDelete && (
                        <Button
                          variant="outline"
                          title="Delete request permanently"
                          aria-label={`Delete ${qr.referenceNo}`}
                          onClick={() => setQuoteRequestToDelete(qr)}
                          style={{
                            padding: '8px 11px',
                            color: '#C53030',
                            borderColor: '#FED7D7',
                            background: '#FFF5F5',
                            minHeight: '38px',
                          }}
                        >
                          <FiTrash2 size={15} />
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}

            {/* Classic Travel Requests */}
            {filteredItems.map((r, idx) => {
              const displayName = getTravelRequestDisplayName(r);
              const refId = formatRequestIdentifier(r.id);
              const dateRange = formatDateRange(
                r.startDate || r.travelStartDate,
                r.endDate || r.travelEndDate,
              );
              const travellersCount = r.numberOfTravellers
                ? `${r.numberOfTravellers} Traveller(s)`
                : `${r.travellerCount || 1} Traveller(s)`;
              const quotesCount = r.quotesCount ?? r.quotationsCount ?? (r.Quotations?.length || 0);
              const luggage = r.luggageCount ? `${r.luggageCount} bags` : null;
              const img = resolveDestinationImage(displayName, idx);

              return (
                <article key={`tr-${r.id}`} className="qmt-req-card">
                  <div className="qmt-req-thumb">
                    <img src={img} alt={displayName} loading="lazy" />
                    <div className="qmt-media-pills">
                      <span className="qmt-pill is-emerald">{refId}</span>
                      {quotesCount > 0 && (
                        <span className="qmt-pill is-orange">
                          {quotesCount} quote{quotesCount > 1 ? 's' : ''}
                        </span>
                      )}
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
                      <div style={{ minWidth: 0 }}>
                        <span
                          style={{
                            position: 'absolute',
                            width: '1px',
                            height: '1px',
                            padding: 0,
                            margin: '-1px',
                            overflow: 'hidden',
                            clip: 'rect(0, 0, 0, 0)',
                            border: 0,
                          }}
                        >
                          {`Request #${r.id} (${r.status})`}
                        </span>

                        <h2
                          style={{
                            margin: '0 0 6px',
                            fontSize: '1.22rem',
                            fontWeight: 800,
                            color: 'var(--qmt-text)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                          }}
                        >
                          <FiMapPin size={18} color="#147D33" style={{ flexShrink: 0 }} />
                          <span>{displayName}</span>
                        </h2>

                        <div className="qmt-trip-meta">
                          <span>
                            <FiCalendar size={13} /> {dateRange}
                          </span>
                          <span>
                            <FiUsers size={13} /> {travellersCount}
                          </span>
                          {luggage && (
                            <span>
                              <FiBriefcase size={13} /> {luggage}
                            </span>
                          )}
                          {r.days?.length > 0 && (
                            <span>
                              <FiClock size={13} /> {r.days.length} Days
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <StatusBadge status={r.status} />
                        {r.packageType && (
                          <span className="qmt-pill" style={{ background: '#F4F1EA', textTransform: 'capitalize' }}>
                            {r.packageType.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                    </div>

                    <BookingProgressTimeline
                      mode="request"
                      status={r.status}
                      quotesCount={quotesCount}
                      compact
                    />

                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '10px',
                        paddingTop: '0.6rem',
                        borderTop: '1px solid rgba(12,78,40,0.08)',
                      }}
                    >
                      <div>
                        {r.latestQuotePrice ? (
                          <span style={{ fontSize: '0.82rem', color: 'var(--qmt-muted)' }}>
                            Latest Offer:{' '}
                            <strong style={{ color: 'var(--qmt-emerald)', fontSize: '1.05rem' }}>
                              {r.latestQuoteCurrency || '$'}{' '}
                              {Number(r.latestQuotePrice).toLocaleString()}
                            </strong>
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.8rem', color: 'var(--qmt-muted)' }}>
                            Waiting for verified agency quotations
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        {quotesCount > 0 && (
                          <Link
                            to={`/travel-requests/${r.id}/compare`}
                            className="qmt-btn-orange"
                            style={{ minHeight: '38px', padding: '6px 14px', fontSize: '0.84rem' }}
                          >
                            Compare Offers ({quotesCount})
                          </Link>
                        )}
                        <Link
                          to={`/travel-requests/${r.id}`}
                          aria-label={`Open Request ${refId} Workspace`}
                          className="qmt-btn-emerald"
                          style={{ minHeight: '38px', padding: '6px 14px', fontSize: '0.84rem' }}
                        >
                          Open Workspace <FiArrowRight size={14} />
                        </Link>
                        <Button
                          variant="outline"
                          title={quotesCount > 0 ? 'Archive request' : 'Delete request'}
                          onClick={() => setRequestToDelete(r)}
                          style={{
                            padding: '8px 11px',
                            color: '#C53030',
                            borderColor: '#FED7D7',
                            background: '#FFF5F5',
                            minHeight: '38px',
                          }}
                        >
                          <FiTrash2 size={15} />
                        </Button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* QuoteRequest Details Modal */}
        {selectedQuoteRequest && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Quote Request Details"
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
            onClick={() => setSelectedQuoteRequest(null)}
          >
            <div
              style={{
                background: '#FFFFFF',
                borderRadius: '20px',
                maxWidth: '720px',
                width: '100%',
                maxHeight: '88vh',
                overflowY: 'auto',
                boxShadow: '0 24px 48px -12px rgba(7, 51, 26, 0.35)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                style={{
                  padding: '1.25rem 1.5rem',
                  borderBottom: '1px solid var(--qmt-border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  position: 'sticky',
                  top: 0,
                  background: '#FFFFFF',
                  zIndex: 5,
                }}
              >
                <div>
                  <span className="qmt-pill is-emerald" style={{ marginBottom: '4px' }}>
                    {selectedQuoteRequest.referenceNo}
                  </span>
                  <h2 style={{ margin: '4px 0 0', fontSize: '1.25rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
                    {selectedQuoteRequest.title || 'Multi-Service Travel Request'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedQuoteRequest(null)}
                  aria-label="Close request details"
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: '6px' }}
                >
                  <FiX size={22} />
                </button>
              </div>

              <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
                <BookingProgressTimeline mode="request" status={selectedQuoteRequest.status} compact />

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', padding: '1rem', background: 'var(--qmt-cream)', borderRadius: '14px', border: '1px solid var(--qmt-border)' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--qmt-muted)', textTransform: 'uppercase' }}>Dates</div>
                    <div style={{ fontWeight: 700, marginTop: '3px' }}>
                      {formatDateRange(selectedQuoteRequest.overallStartDate, selectedQuoteRequest.overallEndDate)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--qmt-muted)', textTransform: 'uppercase' }}>Duration</div>
                    <div style={{ fontWeight: 700, marginTop: '3px' }}>
                      {selectedQuoteRequest.totalDays ? `${selectedQuoteRequest.totalDays} Days` : 'Flexible'}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--qmt-muted)', textTransform: 'uppercase' }}>Travellers</div>
                    <div style={{ fontWeight: 700, marginTop: '3px' }}>
                      {selectedQuoteRequest.adultsCount || 1} Adult{Number(selectedQuoteRequest.adultsCount || 1) === 1 ? '' : 's'}
                      {selectedQuoteRequest.childrenCount ? `, ${selectedQuoteRequest.childrenCount} Child` : ''}
                    </div>
                  </div>
                </div>

                <div>
                  <h3 style={{ margin: '0 0 8px', fontSize: '0.96rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <FiFileText size={15} color="#147D33" /> Requested Services
                  </h3>
                  {detailLoading ? (
                    <p style={{ fontSize: '0.84rem', color: 'var(--qmt-muted)' }}>Loading full details...</p>
                  ) : (selectedQuoteRequest.services || []).length === 0 ? (
                    <p style={{ fontSize: '0.84rem', color: 'var(--qmt-muted)' }}>No service items attached.</p>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {(selectedQuoteRequest.services || []).map((svc, idx) => (
                        <div key={svc.id || idx} style={{ padding: '10px 14px', borderRadius: '10px', border: '1px solid var(--qmt-border)', background: '#FFFFFF' }}>
                          <div style={{ fontWeight: 800, color: 'var(--qmt-emerald)', fontSize: '0.92rem' }}>
                            {SERVICE_DISPLAY_NAMES[svc.serviceType] || svc.serviceType}
                          </div>
                          {(svc.destinationCity || svc.startDate) && (
                            <div style={{ fontSize: '0.8rem', color: 'var(--qmt-muted)', marginTop: '2px' }}>
                              {svc.destinationCity ? `${svc.destinationCity}` : ''}
                              {svc.destinationCity && svc.startDate ? ' · ' : ''}
                              {svc.startDate ? formatDateRange(svc.startDate, svc.endDate) : ''}
                            </div>
                          )}
                          {svc.notes && (
                            <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: '4px' }}>{svc.notes}</div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {selectedQuoteRequest.specialRequirements && (
                  <div style={{ padding: '10px 14px', borderRadius: '10px', background: '#FFF4E6', border: '1px solid #FFE0B2', fontSize: '0.85rem' }}>
                    <strong>Special Requirements:</strong> {selectedQuoteRequest.specialRequirements}
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', paddingTop: '0.75rem', borderTop: '1px solid var(--qmt-border)' }}>
                  {!['booking_handoff', 'accepted', 'completed'].includes(
                    String(selectedQuoteRequest.status || '').toLowerCase(),
                  ) ? (
                    <Button
                      variant="outline"
                      onClick={() => setQuoteRequestToDelete(selectedQuoteRequest)}
                      style={{ color: '#C53030', borderColor: '#FED7D7', background: '#FFF5F5' }}
                    >
                      <FiTrash2 size={14} style={{ marginRight: '6px' }} />
                      Delete Permanently
                    </Button>
                  ) : (
                    <span />
                  )}

                  <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                    {selectedQuoteRequest.status !== 'draft' && (
                      <Link
                        to={`/quote-requests/${encodeURIComponent(selectedQuoteRequest.referenceNo || selectedQuoteRequest.id)}/quotations`}
                        className="qmt-btn-orange"
                        style={{ minHeight: '38px', padding: '6px 16px', fontSize: '0.85rem' }}
                      >
                        Compare & Select Offers <FiArrowRight size={14} />
                      </Link>
                    )}
                    <button
                      type="button"
                      className="qmt-btn-outline-emerald"
                      style={{ minHeight: '38px', padding: '6px 14px' }}
                      onClick={() => setSelectedQuoteRequest(null)}
                    >
                      Close
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Delete / Archive Confirmation Dialog (Classic TravelRequest) */}
        {requestToDelete && (
          <ConfirmDialog
            isOpen={Boolean(requestToDelete)}
            title={
              requestToDelete.quotesCount > 0 || requestToDelete.status !== 'draft'
                ? 'Archive Travel Request?'
                : 'Delete Travel Request?'
            }
            message={
              requestToDelete.quotesCount > 0 || requestToDelete.status !== 'draft'
                ? `Request "${getTravelRequestDisplayName(requestToDelete)}" (${formatRequestIdentifier(requestToDelete.id)}) has received quotations or has been submitted. It will be safely archived from your active workspace.`
                : `Are you sure you want to permanently delete draft request "${getTravelRequestDisplayName(requestToDelete)}" (${formatRequestIdentifier(requestToDelete.id)})?`
            }
            confirmText={
              deleting
                ? 'Processing…'
                : requestToDelete.quotesCount > 0 || requestToDelete.status !== 'draft'
                  ? 'Archive Request'
                  : 'Delete Permanently'
            }
            cancelText="Cancel"
            variant="danger"
            loading={deleting}
            onConfirm={handleDeleteRequest}
            onClose={() => {
              if (!deleting) setRequestToDelete(null);
            }}
          />
        )}

        {/* Delete Confirmation Dialog (Multi-Service QuoteRequest — Hard Delete) */}
        {quoteRequestToDelete && (
          <ConfirmDialog
            isOpen={Boolean(quoteRequestToDelete)}
            title="Delete Quote Request Permanently?"
            message={`Are you sure you want to permanently delete "${quoteRequestToDelete.title || quoteRequestToDelete.referenceNo}" (${quoteRequestToDelete.referenceNo})? This action cannot be undone.`}
            confirmText={deleting ? 'Deleting…' : 'Delete Permanently'}
            cancelText="Keep Request"
            variant="danger"
            loading={deleting}
            onConfirm={handleDeleteQuoteRequest}
            onClose={() => {
              if (!deleting) setQuoteRequestToDelete(null);
            }}
          />
        )}
      </main>
    </MotionPage>
  );
}
export default TravelRequestsPage;
