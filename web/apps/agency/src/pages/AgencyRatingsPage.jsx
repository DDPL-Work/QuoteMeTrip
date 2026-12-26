import { useEffect, useState } from 'react';
import { FiStar, FiRefreshCw, FiAlertCircle } from 'react-icons/fi';
import { AgencyAppLayout } from '../layouts/AgencyAppLayout.jsx';
import { apiClient } from '../lib/api.js';

export function AgencyRatingsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadRatings = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.http.get('/api/v1/agencies/me/ratings');
      const payload = res?.data?.data || res?.data || {};
      setData(payload);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Failed to load ratings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRatings();
  }, []);

  const summary = data?.summary || {
    averageRating: 0,
    ratingCount: 0,
    distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  };
  const ratings = Array.isArray(data?.ratings) ? data.ratings : [];

  return (
    <AgencyAppLayout activeItem="reviews">
      <div
        className="agency-page-header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}
      >
        <div>
          <h1 className="agency-page-title">Reviews &amp; Ratings</h1>
          <p className="agency-page-subtitle">
            Verified traveller ratings submitted after completed trips with your agency.
          </p>
        </div>
        <button
          type="button"
          className="agency-btn agency-btn-secondary"
          onClick={loadRatings}
          disabled={loading}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
        >
          <FiRefreshCw size={14} /> Refresh
        </button>
      </div>

      {error && (
        <div className="agency-error-state" role="alert" style={{ marginBottom: '1rem' }}>
          <FiAlertCircle /> <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <section className="agency-kpi-grid" aria-label="Agency rating summary">
        <div className="agency-kpi-card">
          <div className="agency-kpi-top">
            <span className="agency-kpi-label">Average Rating</span>
            <div className="agency-kpi-icon-wrap agency-kpi-icon-orange"><FiStar /></div>
          </div>
          <div className="agency-kpi-value">{summary.ratingCount > 0 ? summary.averageRating.toFixed(1) : '—'}</div>
          <div className="agency-kpi-subtitle">Out of 5.0 stars</div>
        </div>
        <div className="agency-kpi-card">
          <div className="agency-kpi-top">
            <span className="agency-kpi-label">Total Reviews</span>
            <div className="agency-kpi-icon-wrap agency-kpi-icon-green"><FiStar /></div>
          </div>
          <div className="agency-kpi-value">{summary.ratingCount}</div>
          <div className="agency-kpi-subtitle">Verified completed trips</div>
        </div>
        <div className="agency-kpi-card">
          <div className="agency-kpi-top">
            <span className="agency-kpi-label">5-Star Reviews</span>
            <div className="agency-kpi-icon-wrap agency-kpi-icon-orange"><FiStar /></div>
          </div>
          <div className="agency-kpi-value">{summary.distribution?.[5] || 0}</div>
          <div className="agency-kpi-subtitle">Excellent ratings</div>
        </div>
        <div className="agency-kpi-card">
          <div className="agency-kpi-top">
            <span className="agency-kpi-label">Under 3 Stars</span>
            <div className="agency-kpi-icon-wrap agency-kpi-icon-green"><FiAlertCircle /></div>
          </div>
          <div className="agency-kpi-value">
            {(summary.distribution?.[1] || 0) + (summary.distribution?.[2] || 0)}
          </div>
          <div className="agency-kpi-subtitle">Follow-up recommended</div>
        </div>
      </section>

      {/* Distribution Breakdown */}
      <section className="agency-section-card" aria-label="Rating distribution">
        <h2 className="agency-section-title" style={{ marginBottom: '1rem' }}>Score Breakdown</h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {[5, 4, 3, 2, 1].map((star) => {
            const count = summary.distribution?.[star] || 0;
            const pct = summary.ratingCount > 0 ? Math.round((count / summary.ratingCount) * 100) : 0;
            return (
              <div key={star} style={{ display: 'grid', gridTemplateColumns: '56px 1fr 78px', alignItems: 'center', gap: '10px', fontSize: '0.85rem' }}>
                <span style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  {star} <FiStar size={13} style={{ fill: '#FC7C00', stroke: '#FC7C00' }} />
                </span>
                <div style={{ height: '10px', borderRadius: '999px', background: '#EFECE3', overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${pct}%`,
                      background: star >= 4 ? '#147D43' : star === 3 ? '#FC7C00' : '#DC2626',
                      borderRadius: '999px',
                    }}
                  />
                </div>
                <span style={{ textAlign: 'right', color: '#56625B', fontWeight: 600 }}>
                  {count} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* Ratings List */}
      <section className="agency-section-card">
        <h2 className="agency-section-title" style={{ marginBottom: '1rem' }}>Received Ratings</h2>
        {loading ? (
          <div className="agency-skeleton" style={{ height: '120px', borderRadius: '12px' }} />
        ) : ratings.length === 0 ? (
          <div className="agency-empty-state">
            <FiStar className="agency-empty-icon" />
            <h3 className="agency-empty-title">No ratings received yet</h3>
            <p className="agency-empty-subtitle">
              Once travellers rate their completed trips with your agency, their scores will appear here.
            </p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {ratings.map((r) => (
              <article
                key={r.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '10px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  background: '#FFFDF8',
                  border: '1px solid #E8E2D6',
                }}
              >
                <div style={{ flex: '1 1 260px', minWidth: 0 }}>
                  <div style={{ fontWeight: 800, color: '#173526' }}>
                    {r.traveller?.name || 'Verified Traveller'}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#56625B', marginTop: '2px' }}>
                    {r.bookingId ? `Booking #${r.bookingId} · ` : ''}Trip #{r.job?.id || r.jobId} · Submitted{' '}
                    {r.createdAt ? new Date(r.createdAt).toLocaleDateString() : '—'}
                  </div>
                  {r.title && (
                    <div style={{ fontWeight: 700, color: '#0C4E28', marginTop: '8px', fontSize: '0.9rem' }}>
                      {r.title}
                    </div>
                  )}
                  {r.comment && (
                    <p style={{ margin: '4px 0 0', color: '#334155', fontSize: '0.86rem', lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                      {r.comment}
                    </p>
                  )}
                </div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 800, color: '#0C4E28', background: '#EAF5ED', padding: '5px 12px', borderRadius: '999px' }}>
                  <FiStar size={14} style={{ fill: '#FC7C00', stroke: '#FC7C00' }} /> {r.rating} / 5
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </AgencyAppLayout>
  );
}

export default AgencyRatingsPage;
