import { useEffect, useState, useRef } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  FiArrowLeft,
  FiStar,
  FiCheck,
  FiInfo,
  FiCalendar,
  FiAward,
  FiEye,
  FiShield,
  FiPlus,
  FiX,
} from 'react-icons/fi';
import { StatusBadge, getTravelRequestDisplayName, formatRequestIdentifier } from '@troublefree/ui';
import { QUOTATION_TYPE_LABELS } from '@troublefree/types';
import { travelRequestApi, agencyRatingApi, travellerQuotationApi } from '../lib/api.js';
import { BookingProgressTimeline } from '../components/portal/BookingProgressTimeline.jsx';

export function QuotationComparisonPage() {
  const { requestId } = useParams();
  const navigate = useNavigate();
  const matrixRef = useRef(null);

  const [quotations, setQuotations] = useState([]);
  const [request, setRequest] = useState(null);
  const [ratings, setRatings] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [highlightDiff, setHighlightDiff] = useState(false);
  const [acceptingId, setAcceptingId] = useState(null);
  const [selectedIds, setSelectedIds] = useState([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [reqRes, quotesRes] = await Promise.all([
          travelRequestApi.getById(requestId),
          travelRequestApi.listQuotations(requestId),
        ]);
        if (cancelled) return;
        setRequest(reqRes.request ?? reqRes);
        const list = quotesRes.quotations ?? quotesRes ?? [];
        setQuotations(list);
        setSelectedIds(list.slice(0, 3).map((q) => q.id));

        const agencyIds = [...new Set(list.map((q) => q.agencyId ?? q.agency?.id).filter(Boolean))];
        const ratingMap = {};
        await Promise.all(
          agencyIds.map(async (agencyId) => {
            try {
              const summary = await agencyRatingApi.getRatingSummary(agencyId);
              ratingMap[agencyId] = summary;
            } catch {
              // Ignore individual rating fetch error
            }
          }),
        );
        if (!cancelled) setRatings(ratingMap);
      } catch (e) {
        if (!cancelled) setError(e?.message ?? 'Failed to load quotation comparison data.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  async function handleAccept(quotationId) {
    if (
      !window.confirm(
        'Are you sure you want to accept this quotation? Other submitted proposals for this request will be declined.',
      )
    ) {
      return;
    }
    setAcceptingId(quotationId);
    setError(null);
    try {
      await travellerQuotationApi.accept(quotationId);
      navigate(`/quotations/${quotationId}`);
    } catch (e) {
      setError(e?.message ?? 'Failed to accept quotation.');
    } finally {
      setAcceptingId(null);
    }
  }

  const toggleCompare = (id) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  };

  const lowestTotalQuoteId = quotations.length
    ? quotations.reduce(
        (min, q) =>
          Number(q.totalAmount ?? q.total) < Number(min.totalAmount ?? min.total) ? q : min,
        quotations[0],
      )?.id
    : null;

  const highestRatingAgencyId = Object.keys(ratings).length
    ? Object.keys(ratings).reduce(
        (maxId, id) =>
          Number(ratings[id]?.averageRating ?? 0) > Number(ratings[maxId]?.averageRating ?? 0)
            ? id
            : maxId,
        Object.keys(ratings)[0],
      )
    : null;

  const matrixQuotes = selectedIds.length
    ? quotations.filter((q) => selectedIds.includes(q.id))
    : quotations;

  const reqDisplayName = request ? getTravelRequestDisplayName(request) : `Request #${requestId}`;
  const reqRef = request ? formatRequestIdentifier(request.id) : `#${requestId}`;
  const uniqueAgenciesCount = new Set(quotations.map((q) => q.agencyId ?? q.agency?.id).filter(Boolean)).size;

  const hasDiff = (getter) => {
    if (!highlightDiff || matrixQuotes.length < 2) return false;
    const vals = matrixQuotes.map((q) => String(getter(q) ?? ''));
    return new Set(vals).size > 1;
  };

  return (
    <main className="tf-page qmt-portal-wrap" style={{ padding: '0.5rem 0 2rem' }}>
      <Link
        to={`/travel-requests/${requestId}`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.4rem',
          color: 'var(--qmt-emerald)',
          fontWeight: 700,
          fontSize: '0.9rem',
          textDecoration: 'none',
        }}
      >
        <FiArrowLeft /> Back to Request {reqRef}
      </Link>

      {/* Reference 2 Top Request Header & Progress Stepper */}
      <section className="qmt-explorer-card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h1
                style={{
                  fontSize: 'clamp(1.35rem, 2.8vw, 1.8rem)',
                  fontWeight: 800,
                  margin: 0,
                  color: 'var(--qmt-emerald)',
                }}
              >
                {reqDisplayName}
              </h1>
              <span className="qmt-pill is-emerald">{reqRef}</span>
              {request?.status && <StatusBadge status={request.status} />}
            </div>
            <p style={{ margin: '4px 0 0', color: 'var(--qmt-muted)', fontSize: '0.9rem' }}>
              Compare proposals side by side from verified local agencies.
            </p>
          </div>

          {quotations.length > 1 && (
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                background: 'var(--qmt-cream)',
                padding: '0.5rem 1rem',
                borderRadius: '999px',
                border: '1px solid var(--qmt-border-strong)',
                fontSize: '0.84rem',
                fontWeight: 700,
                cursor: 'pointer',
                color: 'var(--qmt-text)',
              }}
            >
              <input
                type="checkbox"
                checked={highlightDiff}
                onChange={(e) => setHighlightDiff(e.target.checked)}
              />
              Highlight Differences
            </label>
          )}
        </div>

        <BookingProgressTimeline
          mode="request"
          status={request?.status || (quotations.length > 0 ? 'quoted' : 'submitted')}
          quotesCount={quotations.length}
        />
      </section>

      {error && (
        <div
          style={{
            background: '#fef2f2',
            border: '1px solid #fca5a5',
            color: '#991b1b',
            borderRadius: '12px',
            padding: '1rem',
          }}
          role="alert"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div
          className="qmt-explorer-card"
          style={{ minHeight: '260px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
        >
          <p>Loading quotation comparison...</p>
        </div>
      ) : quotations.length === 0 ? (
        <div className="qmt-explorer-card" style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
          <FiInfo style={{ fontSize: '2.5rem', color: '#94a3b8', marginBottom: '0.75rem' }} />
          <h3 style={{ fontSize: '1.2rem', fontWeight: 700, margin: '0 0 0.5rem', color: 'var(--qmt-text)' }}>
            No Submitted Quotations Available
          </h3>
          <p style={{ color: 'var(--qmt-muted)', maxWidth: '480px', margin: '0 auto 1.5rem', fontSize: '0.95rem' }}>
            Agencies are currently reviewing your travel request. Check back soon for custom offers.
          </p>
          <Link to={`/travel-requests/${requestId}`} className="qmt-btn-emerald">
            Return to Request Details
          </Link>
        </div>
      ) : (
        <>
          {/* Section Summary Heading */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
            <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
              You have received {quotations.length} Quote{quotations.length === 1 ? '' : 's'}
              {uniqueAgenciesCount > 0 ? ` from ${uniqueAgenciesCount} Agenc${uniqueAgenciesCount === 1 ? 'y' : 'ies'}` : ''}
            </h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {lowestTotalQuoteId && (
                <span className="qmt-pill is-emerald">
                  <FiAward size={12} /> Lowest Total: Quote #{lowestTotalQuoteId}
                </span>
              )}
              {highestRatingAgencyId && ratings[highestRatingAgencyId]?.averageRating && (
                <span className="qmt-pill is-orange">
                  <FiStar size={12} /> Top Rating: {Number(ratings[highestRatingAgencyId].averageRating).toFixed(1)}
                </span>
              )}
            </div>
          </div>

          {/* Reference 2 Horizontal Agency Quotation Cards */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {quotations.map((q) => {
              const agency = q.agency ?? {};
              const agencyId = agency.id ?? q.agencyId;
              const agencyName = agency.agencyName ?? 'Verified Agency';
              const ratingObj = ratings[agencyId];
              const avgRating = ratingObj?.averageRating
                ? Number(ratingObj.averageRating).toFixed(1)
                : null;
              const isSelected = selectedIds.includes(q.id);
              const isLowest = q.id === lowestTotalQuoteId;
              const items = q.items ?? [];
              const hasHotel = items.some((item) => item.itemType === 'hotel');
              const hasVehicle = items.some((item) => ['vehicle', 'driver'].includes(item.itemType));
              const hasGuide = items.some((item) => item.itemType === 'guide');

              return (
                <article
                  key={q.id}
                  className={`qmt-quote-card ${isSelected ? 'is-selected' : ''}`}
                >
                  <div className="qmt-quote-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <strong style={{ color: 'var(--qmt-emerald)' }}>Quote #{q.id}</strong>
                      <StatusBadge status={q.status} />
                      {isLowest && <span className="qmt-pill is-emerald">Lowest Price</span>}
                      {q.validUntil && (
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                          <FiCalendar size={12} /> Valid until {q.validUntil}
                        </span>
                      )}
                    </div>

                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontWeight: 700,
                        color: isSelected ? 'var(--qmt-orange-dark)' : 'var(--qmt-text)',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleCompare(q.id)}
                      />
                      Add to compare
                    </label>
                  </div>

                  <div className="qmt-quote-grid">
                    {/* Agency Identity */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                      <div
                        style={{
                          width: '50px',
                          height: '50px',
                          borderRadius: '50%',
                          background: 'var(--qmt-emerald)',
                          color: '#fff',
                          fontWeight: 800,
                          fontSize: '1.15rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {(agencyName[0] || 'A').toUpperCase()}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--qmt-emerald)' }}>
                          {agencyName}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginTop: '3px', fontSize: '0.78rem', color: 'var(--qmt-muted)' }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', color: 'var(--qmt-emerald-mid)', fontWeight: 700 }}>
                            <FiShield size={12} /> Verified
                          </span>
                          {avgRating ? (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', color: '#B45309', fontWeight: 700 }}>
                              <FiStar size={12} style={{ fill: '#F59E0B', stroke: '#D97706' }} /> {avgRating}
                              {ratingObj?.totalRatings ? ` (${ratingObj.totalRatings})` : ''}
                            </span>
                          ) : (
                            <span>New partner</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Package Summary */}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, color: 'var(--qmt-text)', fontSize: '0.96rem' }}>
                        {QUOTATION_TYPE_LABELS[q.quotationType] ?? q.quotationType ?? 'Custom Package'}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                        {hasHotel && <span className="qmt-pill" style={{ background: '#E5F2EA', color: '#0C4E28' }}>Hotel Included</span>}
                        {hasVehicle && <span className="qmt-pill" style={{ background: '#E5F2EA', color: '#0C4E28' }}>Transport</span>}
                        {hasGuide && <span className="qmt-pill" style={{ background: '#E5F2EA', color: '#0C4E28' }}>Guide</span>}
                        {!hasHotel && !hasVehicle && !hasGuide && (
                          <span style={{ fontSize: '0.8rem', color: 'var(--qmt-muted)' }}>
                            {items.length} line item{items.length === 1 ? '' : 's'} included
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Price */}
                    <div style={{ textAlign: 'right' }}>
                      <div className="qmt-quote-price">
                        {q.currency} {Number(q.totalAmount ?? q.total ?? 0).toLocaleString()}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--qmt-muted)', marginTop: '2px' }}>
                        Total package price
                      </div>
                    </div>
                  </div>

                  <div className="qmt-quote-footer">
                    <span style={{ fontSize: '0.8rem', color: 'var(--qmt-muted)' }}>
                      Direct payment to agency off-platform
                    </span>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <Link
                        to={`/quotations/${q.id}`}
                        className="qmt-btn-outline-emerald"
                        style={{ minHeight: '38px', padding: '6px 14px' }}
                      >
                        <FiEye size={14} /> View Quote
                      </Link>
                      {q.status === 'submitted' && (
                        <button
                          type="button"
                          onClick={() => handleAccept(q.id)}
                          disabled={acceptingId === q.id}
                          className="qmt-btn-orange"
                          style={{ minHeight: '38px', padding: '6px 16px', fontSize: '0.85rem' }}
                        >
                          {acceptingId === q.id ? 'Accepting…' : 'Accept Quote'}
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Sticky Dark-Emerald Comparison Bar (Ref 2) */}
          {selectedIds.length > 0 && (
            <div className="qmt-compare-bar" role="region" aria-label="Selected quotes comparison bar">
              <div className="qmt-compare-slots">
                <span style={{ fontWeight: 800, fontSize: '0.88rem' }}>
                  Compare ({selectedIds.length})
                </span>
                {selectedIds.map((id) => {
                  const q = quotations.find((item) => item.id === id);
                  if (!q) return null;
                  return (
                    <span key={id} className="qmt-compare-chip">
                      <strong>{q.agency?.agencyName ?? `Quote #${q.id}`}</strong>
                      <span style={{ color: '#FFDFB8' }}>
                        {q.currency} {Number(q.totalAmount ?? q.total ?? 0).toLocaleString()}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleCompare(id)}
                        aria-label={`Remove Quote #${q.id} from comparison`}
                        style={{ background: 'none', border: 'none', color: '#fff', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                      >
                        <FiX size={13} />
                      </button>
                    </span>
                  );
                })}
                {selectedIds.length < Math.min(4, quotations.length) && (
                  <span style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.75)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <FiPlus size={13} /> Select another
                  </span>
                )}
              </div>

              <button
                type="button"
                className="qmt-btn-orange"
                style={{ minHeight: '40px', padding: '8px 18px', fontSize: '0.86rem' }}
                onClick={() => matrixRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              >
                Compare Quotes
              </button>
            </div>
          )}

          {/* Detailed Side-by-Side Matrix */}
          <section
            ref={matrixRef}
            style={{
              overflowX: 'auto',
              background: '#ffffff',
              borderRadius: '18px',
              border: '1px solid var(--qmt-border)',
              boxShadow: 'var(--qmt-shadow-sm)',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: '720px', fontSize: '0.88rem' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid var(--qmt-border)', background: 'var(--qmt-cream)' }}>
                  <th style={{ padding: '1rem 1.25rem', textAlign: 'left', width: '200px', color: 'var(--qmt-muted)', textTransform: 'uppercase', fontSize: '0.72rem', letterSpacing: '0.06em' }}>
                    Comparison Feature
                  </th>
                  {matrixQuotes.map((q) => {
                    const isLowest = q.id === lowestTotalQuoteId;
                    return (
                      <th
                        key={q.id}
                        style={{
                          padding: '1rem',
                          textAlign: 'center',
                          background: isLowest ? '#E5F2EA' : '#ffffff',
                          borderLeft: '1px solid var(--qmt-border)',
                          minWidth: '210px',
                        }}
                      >
                        <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--qmt-emerald)' }}>
                          Quote #{q.id}
                        </div>
                        <div style={{ fontSize: '1rem', fontWeight: 800, color: 'var(--qmt-text)' }}>
                          {q.agency?.agencyName ?? 'Agency'}
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                <tr style={{ borderBottom: '1px solid #f1f5f2', background: hasDiff((q) => q.quotationType) ? '#FFF4E6' : 'transparent' }}>
                  <td style={{ padding: '0.9rem 1.25rem', fontWeight: 700 }}>Package Type</td>
                  {matrixQuotes.map((q) => (
                    <td key={q.id} style={{ padding: '0.9rem', textAlign: 'center', borderLeft: '1px solid #f1f5f2' }}>
                      {QUOTATION_TYPE_LABELS[q.quotationType] ?? q.quotationType}
                    </td>
                  ))}
                </tr>
                <tr style={{ borderBottom: '1px solid #f1f5f2', background: hasDiff((q) => q.totalAmount ?? q.total) ? '#FFF4E6' : '#fafcfb' }}>
                  <td style={{ padding: '0.9rem 1.25rem', fontWeight: 700 }}>Total Price</td>
                  {matrixQuotes.map((q) => (
                    <td key={q.id} style={{ padding: '0.9rem', textAlign: 'center', borderLeft: '1px solid #f1f5f2', fontWeight: 800, color: 'var(--qmt-emerald)' }}>
                      {q.currency} {Number(q.totalAmount ?? q.total ?? 0).toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr style={{ borderBottom: '1px solid #f1f5f2', background: hasDiff((q) => q.validUntil) ? '#FFF4E6' : 'transparent' }}>
                  <td style={{ padding: '0.9rem 1.25rem', fontWeight: 700 }}>Valid Until</td>
                  {matrixQuotes.map((q) => (
                    <td key={q.id} style={{ padding: '0.9rem', textAlign: 'center', borderLeft: '1px solid #f1f5f2', color: 'var(--qmt-muted)' }}>
                      {q.validUntil || '—'}
                    </td>
                  ))}
                </tr>
                {['hotel', 'vehicle', 'guide'].map((svc) => {
                  const checker = (q) =>
                    (q.items ?? []).some((item) =>
                      svc === 'vehicle'
                        ? ['vehicle', 'driver'].includes(item.itemType)
                        : item.itemType === svc,
                    );
                  const label = svc === 'hotel' ? 'Hotel Included' : svc === 'vehicle' ? 'Vehicle / Driver' : 'Guide Included';
                  return (
                    <tr
                      key={svc}
                      style={{
                        borderBottom: '1px solid #f1f5f2',
                        background: hasDiff(checker) ? '#FFF4E6' : 'transparent',
                      }}
                    >
                      <td style={{ padding: '0.9rem 1.25rem', fontWeight: 700 }}>{label}</td>
                      {matrixQuotes.map((q) => (
                        <td key={q.id} style={{ padding: '0.9rem', textAlign: 'center', borderLeft: '1px solid #f1f5f2' }}>
                          {checker(q) ? (
                            <span style={{ color: 'var(--qmt-emerald-mid)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              <FiCheck /> Yes
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>—</span>
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
                <tr>
                  <td style={{ padding: '0.9rem 1.25rem', fontWeight: 700 }}>Included Line Items</td>
                  {matrixQuotes.map((q) => (
                    <td key={q.id} style={{ padding: '0.9rem 1.1rem', textAlign: 'left', borderLeft: '1px solid #f1f5f2', verticalAlign: 'top' }}>
                      <ul style={{ paddingLeft: '1.1rem', margin: 0, fontSize: '0.82rem', color: 'var(--qmt-muted)' }}>
                        {(q.items ?? []).map((item, idx) => (
                          <li key={idx} style={{ marginBottom: '3px' }}>
                            <strong>{item.title}</strong> ({item.quantity}×)
                          </li>
                        ))}
                      </ul>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </section>
        </>
      )}
    </main>
  );
}
