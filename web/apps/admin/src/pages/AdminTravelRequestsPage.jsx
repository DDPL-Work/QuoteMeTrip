import { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useI18n, formatDate } from '@troublefree/i18n';
import { adminApi, quoteRequestApi } from '../services/api.js';
import { StatusBadge } from '@troublefree/ui';
import { AdminPagination } from '../components/AdminPagination.jsx';

export function AdminTravelRequestsPage() {
  const { t } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState('quote_requests_2'); // 'quote_requests_2' | 'classic'

  // Classic Requests State
  const [requests, setRequests] = useState([]);
  const [classicPagination, setClassicPagination] = useState({ page: 1, pageSize: 15, totalItems: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Quote Requests 2.0 State
  const [quoteRequests, setQuoteRequests] = useState([]);
  const [qrPagination, setQrPagination] = useState({ page: 1, pageSize: 15, totalItems: 0, totalPages: 1 });
  const [qrLoading, setQrLoading] = useState(true);
  const [qrError, setQrError] = useState(null);
  const [qrTotal, setQrTotal] = useState(0);

  const status = searchParams.get('status') || '';
  const page = searchParams.get('page') || '1';

  const handlePageChange = (nextPage) => {
    setSearchParams((prev) => {
      const p = new URLSearchParams(prev);
      p.set('page', String(nextPage));
      return p;
    });
  };

  // Fetch Quote Requests 2.0
  const fetchQuoteRequests = () => {
    setQrLoading(true);
    setQrError(null);
    adminApi
      .listQuoteRequests({ status, page, pageSize: 15 })
      .then((data) => {
        const items = data.items || [];
        const totalItems = data.pagination?.totalItems ?? data.pagination?.total ?? data.total ?? items.length;
        const totalPages = data.pagination?.totalPages ?? data.totalPages ?? 1;
        setQuoteRequests(items);
        setQrTotal(totalItems);
        setQrPagination({
          page: Number(data.pagination?.page ?? data.page ?? page),
          pageSize: Number(data.pagination?.pageSize ?? data.pageSize ?? 15),
          totalItems,
          totalPages,
        });
        setQrLoading(false);
      })
      .catch((err) => {
        setQrError(err.message || 'Failed to load quote requests');
        setQrLoading(false);
      });
  };

  useEffect(() => {
    fetchQuoteRequests();
  }, [status, page]);

  // Fetch Classic Requests
  useEffect(() => {
    let isMounted = true;
    setLoading(true);
    adminApi
      .listTravelRequests({ status, page, pageSize: 15 })
      .then((data) => {
        if (isMounted) {
          const items = data.items || [];
          setRequests(items);
          setClassicPagination(
            data.pagination || { page: Number(page), pageSize: 15, totalItems: items.length, totalPages: 1 },
          );
          setLoading(false);
        }
      })
      .catch((err) => {
        if (isMounted) {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => {
      isMounted = false;
    };
  }, [status, page]);

  const handleStatusChange = async (requestId, nextStatus) => {
    try {
      await adminApi.updateQuoteRequestStatus(requestId, {
        status: nextStatus,
        notes: `Status changed to ${nextStatus} via Admin Console`,
      });
      fetchQuoteRequests();
    } catch (err) {
      alert(`Status update failed: ${err.message}`);
    }
  };

  const SERVICE_LABELS = {
    blue_cruise: 'Blue Cruise',
    full_package: 'Full Turkey Package',
    hotel_only: 'Hotel Reservation',
    vehicle_driver: 'Vehicle + Chauffeur',
    guide_activities: 'Guide & Activities',
    airport_transfer: 'Airport Transfer',
  };

  return (
    <div
      className="admin-requests-page"
      style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}
    >
      <div>
        <h1 style={{ fontSize: '1.75rem', color: '#23272B', margin: 0 }}>
          {t('admin.travelRequests.title', 'Travel & Quote Requests')}
        </h1>
        <p style={{ color: '#718096', marginTop: '0.25rem' }}>
          {t('admin.travelRequests.subtitle', 'Manage incoming multi-service quote requests 2.0 and route requests.')}
        </p>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '2px solid #E2E8F0' }}>
        <button
          type="button"
          onClick={() => setActiveTab('quote_requests_2')}
          style={{
            padding: '0.75rem 1.25rem',
            border: 'none',
            background: 'none',
            fontWeight: 700,
            fontSize: '0.95rem',
            color: activeTab === 'quote_requests_2' ? '#0C4E28' : '#718096',
            borderBottom: activeTab === 'quote_requests_2' ? '3px solid #0C4E28' : '3px solid transparent',
            cursor: 'pointer',
            marginBottom: '-2px',
          }}
        >
          Multi-Service Quote Requests 2.0 {qrTotal > 0 && `(${qrTotal})`}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('classic')}
          style={{
            padding: '0.75rem 1.25rem',
            border: 'none',
            background: 'none',
            fontWeight: 700,
            fontSize: '0.95rem',
            color: activeTab === 'classic' ? '#0C4E28' : '#718096',
            borderBottom: activeTab === 'classic' ? '3px solid #0C4E28' : '3px solid transparent',
            cursor: 'pointer',
            marginBottom: '-2px',
          }}
        >
          Classic Route Requests ({classicPagination.totalItems ?? requests.length})
        </button>
      </div>

      {/* Toolbar */}
      <div className="admin-toolbar-card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          <label style={{ fontSize: '0.85rem', fontWeight: 600, color: '#4A5568' }}>Filter Status:</label>
          <select
            value={status}
            onChange={(e) => setSearchParams({ status: e.target.value, page: '1' })}
            className="admin-form-select"
            style={{ width: 'auto', minWidth: '180px' }}
          >
            <option value="">{t('admin.travelRequests.allStatuses', 'All Statuses')}</option>
            <option value="submitted">Submitted</option>
            <option value="matching">Matching Agencies</option>
            <option value="quoted">Quoted</option>
            <option value="accepted">Accepted</option>
            <option value="cancelled">Cancelled</option>
            <option value="completed">Completed</option>
          </select>
        </div>
      </div>

      {/* Tab 1: Multi-Service Quote Requests 2.0 */}
      {activeTab === 'quote_requests_2' && (
        <>
          {qrLoading ? (
            <div>Loading Multi-Service Quote Requests...</div>
          ) : qrError ? (
            <div style={{ color: '#E53E3E' }}>Error: {qrError}</div>
          ) : quoteRequests.length === 0 ? (
            <div
              style={{
                background: '#FFFFFF',
                padding: '2.5rem',
                textAlign: 'center',
                color: '#718096',
                borderRadius: '8px',
                border: '1px solid #E2E8F0',
              }}
            >
              No multi-service quote requests match the selected filter.
            </div>
          ) : (
            <div className="admin-table-container">
              <table className="admin-table">
                <thead>
                  <tr style={{ background: '#EDF2F7', borderBottom: '1px solid #E2E8F0' }}>
                    <th style={{ padding: '0.75rem 1rem' }}>Reference #</th>
                    <th style={{ padding: '0.75rem 1rem' }}>Contact / Lead Traveller</th>
                    <th style={{ padding: '0.75rem 1rem' }}>Requested Services</th>
                    <th style={{ padding: '0.75rem 1rem' }}>Dates & Party</th>
                    <th style={{ padding: '0.75rem 1rem' }}>Destinations</th>
                    <th style={{ padding: '0.75rem 1rem' }}>Budget</th>
                    <th style={{ padding: '0.75rem 1rem' }}>Status & Action</th>
                  </tr>
                </thead>
                <tbody>
                  {quoteRequests.map((qr) => (
                    <tr key={qr.id} style={{ borderBottom: '1px solid #E2E8F0' }}>
                      <td style={{ padding: '0.75rem 1rem', fontWeight: 700, color: '#0C4E28' }}>
                        {qr.referenceNo}
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ fontWeight: 600 }}>{qr.contactName}</div>
                        <div style={{ fontSize: '0.78rem', color: '#718096' }}>{qr.contactEmail}</div>
                        {qr.contactPhone && (
                          <div style={{ fontSize: '0.75rem', color: '#A0AEC0' }}>{qr.contactPhone}</div>
                        )}
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                          {(qr.services || []).map((s) => (
                            <span
                              key={s.id || s.serviceType}
                              style={{
                                display: 'inline-block',
                                background: '#E6F4EA',
                                color: '#0C4E28',
                                padding: '2px 8px',
                                borderRadius: '12px',
                                fontSize: '0.75rem',
                                fontWeight: 600,
                              }}
                            >
                              {SERVICE_LABELS[s.serviceType] || s.serviceType}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div>{qr.overallStartDate ? formatDate(qr.overallStartDate) : '—'}</div>
                        <div style={{ fontSize: '0.78rem', color: '#718096' }}>
                          {qr.totalDays} Days • {qr.adultsCount} Adults{qr.childrenCount > 0 ? `, ${qr.childrenCount} Ch` : ''}
                        </div>
                      </td>
                      <td style={{ padding: '0.75rem 1rem', fontSize: '0.84rem' }}>
                        {(qr.destinations || []).map((d) => d.cityName).join(', ') || 'Türkiye'}
                      </td>
                      <td style={{ padding: '0.75rem 1rem', fontSize: '0.84rem' }}>
                        {qr.estimatedBudget ? `${qr.estimatedBudget} ${qr.preferredCurrency}` : 'Flexible'}
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          <StatusBadge status={qr.status} label={qr.status} />
                          <select
                            value={qr.status}
                            onChange={(e) => handleStatusChange(qr.id, e.target.value)}
                            style={{
                              fontSize: '0.75rem',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              border: '1px solid #CBD5E1',
                              backgroundColor: '#FFFFFF',
                              cursor: 'pointer',
                            }}
                          >
                            <option value="submitted">Submitted</option>
                            <option value="matching">Matching</option>
                            <option value="quoted">Quoted</option>
                            <option value="accepted">Accepted</option>
                            <option value="cancelled">Cancelled</option>
                            <option value="completed">Completed</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!qrLoading && <AdminPagination pagination={qrPagination} onPageChange={handlePageChange} />}
        </>
      )}

      {/* Tab 2: Classic Route Requests */}
      {activeTab === 'classic' && (
        <>
          {loading ? (
            <div>{t('admin.travelRequests.loadingRequests', 'Loading requests...')}</div>
          ) : error ? (
            <div style={{ color: '#E53E3E' }}>{t('admin.common.error', 'Error')}: {error}</div>
          ) : requests.length === 0 ? (
            <div
              style={{
                background: '#FFFFFF',
                padding: '2rem',
                textAlign: 'center',
                color: '#718096',
                borderRadius: '8px',
              }}
            >
              {t('admin.travelRequests.noRequests', 'No requests found.')}
            </div>
          ) : (
            <div className="admin-table-container">
              <table className="admin-table">
                <thead>
                  <tr style={{ background: '#EDF2F7', borderBottom: '1px solid #E2E8F0' }}>
                    <th style={{ padding: '0.75rem 1rem' }}>{t('admin.travelRequests.colRequestId', 'ID')}</th>
                    <th style={{ padding: '0.75rem 1rem' }}>{t('admin.travelRequests.colTraveller', 'Traveller')}</th>
                    <th style={{ padding: '0.75rem 1rem' }}>{t('admin.travelRequests.colDates', 'Dates')}</th>
                    <th style={{ padding: '0.75rem 1rem' }}>{t('admin.travelRequests.colPartySize', 'Party')}</th>
                    <th style={{ padding: '0.75rem 1rem' }}>{t('admin.travelRequests.colPackage', 'Package')}</th>
                    <th style={{ padding: '0.75rem 1rem' }}>{t('admin.travelRequests.colQuotes', 'Quotes')}</th>
                    <th style={{ padding: '0.75rem 1rem' }}>{t('admin.travelRequests.colStatus', 'Status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((req) => (
                    <tr key={req.id} style={{ borderBottom: '1px solid #E2E8F0' }}>
                      <td style={{ padding: '0.75rem 1rem', fontWeight: 600 }}>#{req.id}</td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <div>{req.traveller?.name || t('admin.travelRequests.colTraveller', 'Traveller')}</div>
                        <div style={{ fontSize: '0.75rem', color: '#718096' }}>
                          {req.traveller?.email}
                        </div>
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        {req.travelStartDate ? formatDate(req.travelStartDate) : '—'}
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        {t('admin.travelRequests.travellerCount', { count: req.numberOfTravellers })}
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>{req.packageType}</td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        {t('admin.travelRequests.quotesCount', { count: req.quotations?.length || 0 })}
                      </td>
                      <td style={{ padding: '0.75rem 1rem' }}>
                        <StatusBadge status={req.status} label={t(`status.${req.status}`, req.status)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!loading && <AdminPagination pagination={classicPagination} onPageChange={handlePageChange} />}
        </>
      )}
    </div>
  );
}

export default AdminTravelRequestsPage;
