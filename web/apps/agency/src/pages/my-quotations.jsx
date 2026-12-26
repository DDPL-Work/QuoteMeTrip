import { useEffect, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { FiFileText, FiAlertCircle, FiCheckCircle, FiClock, FiInbox, FiLayers } from 'react-icons/fi';
import { toast } from '@troublefree/ui';
import { AgencyAppLayout } from '../layouts/AgencyAppLayout.jsx';
import { agencyQuotationApi } from '../lib/api.js';
import { AgencyQuotationList } from '../components/AgencyQuotationList.jsx';

export function MyQuotationsPage() {
  const [quotations, setQuotations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const data = await agencyQuotationApi.list();
        if (!cancelled) setQuotations(data.quotations ?? data ?? []);
      } catch (e) {
        const msg = e?.message ?? 'Failed to load quotations.';
        if (!cancelled) {
          setError(msg);
          toast.error(msg);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const counts = useMemo(() => {
    const total = quotations.length;
    const submitted = quotations.filter((q) => String(q.status || '').toLowerCase() === 'submitted').length;
    const draft = quotations.filter((q) => String(q.status || '').toLowerCase() === 'draft').length;
    const accepted = quotations.filter((q) => String(q.status || '').toLowerCase() === 'accepted').length;
    return { total, submitted, draft, accepted };
  }, [quotations]);

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return quotations;
    return quotations.filter((q) => String(q.status || '').toLowerCase() === statusFilter);
  }, [quotations, statusFilter]);

  return (
    <AgencyAppLayout activeItem="quotations">
      <div
        className="agency-page-header"
        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}
      >
        <div>
          <h1 className="agency-page-title">My Quotations</h1>
          <p className="agency-page-subtitle">
            Track and manage your submitted proposals, pricing structures, and draft offers for
            client travel requests.
          </p>
        </div>
        <Link to="/requests" className="qmt-agency-btn-orange">
          <FiInbox size={15} /> Create from Request
        </Link>
      </div>

      {/* KPI Strip */}
      <section className="agency-kpi-grid" aria-label="Quotation metrics">
        <div className="agency-kpi-card">
          <div className="agency-kpi-top">
            <span className="agency-kpi-label">Total Quotations</span>
            <div className="agency-kpi-icon-wrap agency-kpi-icon-green"><FiLayers /></div>
          </div>
          <div className="agency-kpi-value">{counts.total}</div>
          <div className="agency-kpi-subtitle">All agency proposals</div>
        </div>
        <div className="agency-kpi-card">
          <div className="agency-kpi-top">
            <span className="agency-kpi-label">Submitted</span>
            <div className="agency-kpi-icon-wrap agency-kpi-icon-orange"><FiFileText /></div>
          </div>
          <div className="agency-kpi-value">{counts.submitted}</div>
          <div className="agency-kpi-subtitle">Awaiting traveller decision</div>
        </div>
        <div className="agency-kpi-card">
          <div className="agency-kpi-top">
            <span className="agency-kpi-label">Drafts</span>
            <div className="agency-kpi-icon-wrap agency-kpi-icon-green"><FiClock /></div>
          </div>
          <div className="agency-kpi-value">{counts.draft}</div>
          <div className="agency-kpi-subtitle">In progress</div>
        </div>
        <div className="agency-kpi-card">
          <div className="agency-kpi-top">
            <span className="agency-kpi-label">Accepted</span>
            <div className="agency-kpi-icon-wrap agency-kpi-icon-green"><FiCheckCircle /></div>
          </div>
          <div className="agency-kpi-value">{counts.accepted}</div>
          <div className="agency-kpi-subtitle">Won proposals</div>
        </div>
      </section>

      {/* Filter Pills */}
      <div className="qmt-filter-pills" role="group" aria-label="Quotation status filters">
        {[
          { key: 'all', label: `All (${counts.total})` },
          { key: 'submitted', label: `Submitted (${counts.submitted})` },
          { key: 'draft', label: `Draft (${counts.draft})` },
          { key: 'accepted', label: `Accepted (${counts.accepted})` },
          { key: 'rejected', label: 'Rejected' },
        ].map((pill) => (
          <button
            key={pill.key}
            type="button"
            className={`qmt-filter-pill ${statusFilter === pill.key ? 'is-active' : ''}`}
            onClick={() => setStatusFilter(pill.key)}
          >
            {pill.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="agency-error-state" role="alert" style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <FiAlertCircle style={{ fontSize: '1.4rem' }} />
            <span>{error}</span>
          </div>
        </div>
      )}

      {loading ? (
        <div className="agency-skeleton" style={{ height: '180px', borderRadius: '0.75rem' }} />
      ) : filtered.length === 0 ? (
        <div className="agency-empty-state">
          <FiFileText className="agency-empty-icon" />
          <h3 className="agency-empty-title">
            {quotations.length === 0 ? 'No quotations yet' : 'No quotations match this filter'}
          </h3>
          <p className="agency-empty-subtitle">
            {quotations.length === 0
              ? "You haven't submitted any quotations to travel requests. Select an incoming request from your inbox to craft your first proposal."
              : 'Try selecting All to view your other proposals.'}
          </p>
        </div>
      ) : (
        <AgencyQuotationList quotations={filtered} />
      )}
    </AgencyAppLayout>
  );
}
