import { useI18n } from '@troublefree/i18n';

export function AdminPagination({ pagination, onPageChange }) {
  const { t } = useI18n();
  if (!pagination) return null;

  const page = Number(pagination.page || 1);
  const totalPages = Number(pagination.totalPages || 1);
  const totalItems = pagination.totalItems ?? pagination.total ?? 0;

  if (totalPages <= 1) return null;

  return (
    <div
      className="admin-pagination"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '0.75rem',
        padding: '0.75rem 1rem',
        background: '#FFFFFF',
        borderRadius: '8px',
        border: '1px solid #E2E8F0',
      }}
    >
      <div style={{ fontSize: '0.85rem', color: '#4A5568' }}>
        {t('admin.common.paginationSummary', { page, totalPages, totalItems }) ||
          `Page ${page} of ${totalPages} (${totalItems} total)`}
      </div>
      <div style={{ display: 'flex', gap: '0.5rem' }}>
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(Math.max(1, page - 1))}
          style={{
            padding: '0.4rem 0.85rem',
            borderRadius: '6px',
            border: '1px solid #CBD5E1',
            background: page <= 1 ? '#F7FAFC' : '#FFFFFF',
            color: page <= 1 ? '#A0AEC0' : '#2D3748',
            cursor: page <= 1 ? 'not-allowed' : 'pointer',
            fontWeight: 600,
            fontSize: '0.85rem',
          }}
        >
          {t('common.previous', 'Previous')}
        </button>
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, page + 1))}
          style={{
            padding: '0.4rem 0.85rem',
            borderRadius: '6px',
            border: '1px solid #CBD5E1',
            background: page >= totalPages ? '#F7FAFC' : '#FFFFFF',
            color: page >= totalPages ? '#A0AEC0' : '#2D3748',
            cursor: page >= totalPages ? 'not-allowed' : 'pointer',
            fontWeight: 600,
            fontSize: '0.85rem',
          }}
        >
          {t('common.next', 'Next')}
        </button>
      </div>
    </div>
  );
}

export default AdminPagination;
