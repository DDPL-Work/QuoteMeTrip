import { useState } from 'react';
import {
  FiAlertTriangle,
  FiCheckCircle,
  FiMail,
  FiRefreshCw,
  FiShield,
  FiTrash2,
  FiX,
} from 'react-icons/fi';
import { adminApi } from '../lib/api.js';

/**
 * Super Admin Agency Lifecycle Governance Panel:
 * ACTIVE → SUSPENDED (mandatory reason + email notification) → DELETION REVIEW → ARCHIVE-FIRST DELETE
 * Supports Reactivation (with reason + email notification) and Lifecycle Email retry.
 */
export function AgencyLifecyclePanel({ agency, onUpdated }) {
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [suspendReason, setSuspendReason] = useState('');
  const [suspendNotes, setSuspendNotes] = useState('');

  const [reactivateOpen, setReactivateOpen] = useState(false);
  const [reactivateReason, setReactivateReason] = useState('');

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteCheck, setDeleteCheck] = useState(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteAck, setDeleteAck] = useState(false);
  const [deleteStep, setDeleteStep] = useState(1);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  if (!agency) return null;

  const status = String(agency.status || 'pending').toLowerCase();
  const isSuspended = status === 'suspended';
  const isArchived = agency.user?.status === 'inactive';

  const openDeleteReview = async () => {
    setError(null);
    setNotice(null);
    setDeleteReason('');
    setDeleteAck(false);
    setDeleteStep(1);
    setDeleteOpen(true);
    try {
      const check = await adminApi.getAgencyDeletionCheck(agency.id);
      setDeleteCheck(check);
    } catch (err) {
      setError(err?.message || 'Unable to inspect agency dependencies.');
    }
  };

  const handleSuspend = async (e) => {
    e.preventDefault();
    if (suspendReason.trim().length < 3 || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.suspendAgency(
        agency.id,
        suspendReason.trim(),
        suspendNotes.trim() || null,
      );
      setSuspendOpen(false);
      setSuspendReason('');
      setSuspendNotes('');
      setNotice(
        `Agency suspended. Notification email status: ${res?.notificationStatus || 'queued'}.`,
      );
      onUpdated?.();
    } catch (err) {
      setError(err?.message || 'Failed to suspend agency.');
    } finally {
      setBusy(false);
    }
  };

  const handleReactivate = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.reactivateAgency(agency.id, reactivateReason.trim() || null);
      setReactivateOpen(false);
      setReactivateReason('');
      setNotice(
        `Agency reactivated. Notification email status: ${res?.notificationStatus || 'queued'}.`,
      );
      onUpdated?.();
    } catch (err) {
      setError(err?.message || 'Failed to reactivate agency.');
    } finally {
      setBusy(false);
    }
  };

  const handleResendEmail = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await adminApi.resendAgencyLifecycleEmail(agency.id);
      setNotice(`Lifecycle email re-queued (${res?.eventType || 'notification'}).`);
    } catch (err) {
      setError(err?.message || 'Unable to resend lifecycle notification email.');
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveDelete = async () => {
    if (busy || !deleteAck || deleteReason.trim().length < 3) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await adminApi.deleteAgency(agency.id, {
        reason: deleteReason.trim(),
        confirmed: true,
      });
      setDeleteOpen(false);
      setNotice(
        'Agency archived and account deactivated. Historical bookings, quotations, payments, and audit logs remain preserved.',
      );
      onUpdated?.();
    } catch (err) {
      setError(err?.message || 'Failed to archive/delete agency.');
    } finally {
      setBusy(false);
    }
  };

  const agencyName = agency.agencyName || agency.companyName || `Agency #${agency.id}`;
  const agencyEmail = agency.businessEmail || agency.email || agency.user?.email || '—';

  return (
    <section className="qmt-lifecycle-card" aria-label="Agency Lifecycle Governance">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800, color: '#172B22', display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            <FiShield color="#0C4E28" /> Agency Lifecycle &amp; Archive-First Deletion
          </h3>
          <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: '#68756D' }}>
            Active agencies must be suspended (with automatic email notification) before archive-first deletion is permitted.
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
          {!isSuspended && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setSuspendOpen(true);
              }}
              style={{
                padding: '8px 14px',
                borderRadius: '10px',
                border: '1px solid #FC7C00',
                background: '#FFF4E6',
                color: '#C2410C',
                fontWeight: 800,
                fontSize: '0.82rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <FiAlertTriangle size={14} /> Suspend Agency
            </button>
          )}

          {isSuspended && !isArchived && (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setReactivateOpen(true);
              }}
              style={{
                padding: '8px 14px',
                borderRadius: '10px',
                border: 'none',
                background: 'linear-gradient(135deg, #147D33 0%, #0C4E28 100%)',
                color: '#FFFFFF',
                fontWeight: 800,
                fontSize: '0.82rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <FiCheckCircle size={14} /> Reactivate Agency
            </button>
          )}

          {(isSuspended || status === 'approved') && (
            <button
              type="button"
              onClick={handleResendEmail}
              disabled={busy}
              style={{
                padding: '8px 14px',
                borderRadius: '10px',
                border: '1px solid #E5E7E1',
                background: '#FFFFFF',
                color: '#172B22',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <FiMail size={14} /> Resend Notification
            </button>
          )}

          <button
            type="button"
            onClick={openDeleteReview}
            disabled={!isSuspended || isArchived || busy}
            title={
              !isSuspended
                ? 'Suspend this agency first before deleting'
                : isArchived
                  ? 'Agency is already archived'
                  : 'Open deletion review'
            }
            style={{
              padding: '8px 14px',
              borderRadius: '10px',
              border: '1px solid',
              borderColor: !isSuspended || isArchived ? '#E5E7E1' : '#FCA5A5',
              background: !isSuspended || isArchived ? '#F3F4F6' : '#FEF2F2',
              color: !isSuspended || isArchived ? '#9CA3AF' : '#B91C1C',
              fontWeight: 800,
              fontSize: '0.82rem',
              cursor: !isSuspended || isArchived ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            <FiTrash2 size={14} /> {isArchived ? 'Archived' : 'Delete Agency'}
          </button>
        </div>
      </div>

      {/* Lifecycle Step Indicator */}
      <div className="qmt-lifecycle-steps">
        <div className={`qmt-lifecycle-step ${status === 'approved' ? 'is-active' : ''}`}>
          1. Active / Approved
        </div>
        <div className={`qmt-lifecycle-step ${isSuspended ? 'is-warn' : ''}`}>
          2. Suspended
        </div>
        <div className={`qmt-lifecycle-step ${isSuspended ? 'is-warn' : ''}`}>
          3. Email Notification
        </div>
        <div className={`qmt-lifecycle-step ${isArchived ? 'is-danger' : ''}`}>
          4. {isArchived ? 'Archived & Deactivated' : 'Deletion Review'}
        </div>
      </div>

      {notice && (
        <div style={{ padding: '10px 14px', borderRadius: '10px', background: '#EAF5ED', border: '1px solid #86EFAC', color: '#0C4E28', fontSize: '0.84rem', fontWeight: 600 }}>
          {notice}
        </div>
      )}
      {error && (
        <div role="alert" style={{ padding: '10px 14px', borderRadius: '10px', background: '#FEF2F2', border: '1px solid #FCA5A5', color: '#991B1B', fontSize: '0.84rem', fontWeight: 600 }}>
          {error}
        </div>
      )}

      {/* Suspend Modal */}
      {suspendOpen && (
        <div className="qmt-modal-backdrop" role="dialog" aria-modal="true" aria-label="Suspend Agency">
          <form className="qmt-modal-panel" onSubmit={handleSuspend}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#C2410C' }}>Suspend Agency Account</h2>
              <button type="button" onClick={() => !busy && setSuspendOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><FiX size={20} /></button>
            </div>
            <p style={{ fontSize: '0.86rem', color: '#475569', margin: '0 0 12px' }}>
              <strong>{agencyName}</strong> (#{agency.id}) · {agencyEmail} — An automatic suspension notice email will be queued after suspension succeeds.
            </p>
            <label style={{ display: 'block', fontWeight: 700, fontSize: '0.82rem', marginBottom: '4px' }}>Suspension Reason *</label>
            <textarea
              required
              minLength={3}
              rows={3}
              value={suspendReason}
              onChange={(e) => setSuspendReason(e.target.value)}
              placeholder="Explain the policy or compliance reason (sent to the agency)..."
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '10px', border: '1px solid #E5E7E1', marginBottom: '10px' }}
            />
            <label style={{ display: 'block', fontWeight: 700, fontSize: '0.82rem', marginBottom: '4px' }}>Internal Notes (optional)</label>
            <textarea
              rows={2}
              value={suspendNotes}
              onChange={(e) => setSuspendNotes(e.target.value)}
              placeholder="Internal admin note (not included in email)"
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '10px', border: '1px solid #E5E7E1', marginBottom: '16px' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => !busy && setSuspendOpen(false)} style={{ padding: '9px 16px', borderRadius: '10px', border: '1px solid #E5E7E1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}>Keep Agency Active</button>
              <button type="submit" disabled={busy || suspendReason.trim().length < 3} style={{ padding: '9px 18px', borderRadius: '10px', border: 'none', background: '#FC7C00', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>
                {busy ? 'Suspending...' : 'Confirm Suspension'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reactivate Modal */}
      {reactivateOpen && (
        <div className="qmt-modal-backdrop" role="dialog" aria-modal="true" aria-label="Reactivate Agency">
          <form className="qmt-modal-panel" onSubmit={handleReactivate}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0C4E28' }}>Reactivate Agency</h2>
              <button type="button" onClick={() => !busy && setReactivateOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><FiX size={20} /></button>
            </div>
            <p style={{ fontSize: '0.86rem', color: '#475569', margin: '0 0 12px' }}>
              Restore marketplace access for <strong>{agencyName}</strong> (#{agency.id}) and queue a reactivation notification email.
            </p>
            <label style={{ display: 'block', fontWeight: 700, fontSize: '0.82rem', marginBottom: '4px' }}>Reactivation Reason</label>
            <textarea
              rows={3}
              value={reactivateReason}
              onChange={(e) => setReactivateReason(e.target.value)}
              placeholder="Compliance issue resolved, documents verified..."
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '10px', border: '1px solid #E5E7E1', marginBottom: '16px' }}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => !busy && setReactivateOpen(false)} style={{ padding: '9px 16px', borderRadius: '10px', border: '1px solid #E5E7E1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}>Cancel</button>
              <button type="submit" disabled={busy} style={{ padding: '9px 18px', borderRadius: '10px', border: 'none', background: '#0C4E28', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>
                {busy ? 'Reactivating...' : 'Confirm Reactivation'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* High-Severity Two-Step Archive-First Delete Modal */}
      {deleteOpen && (
        <div className="qmt-modal-backdrop" role="dialog" aria-modal="true" aria-label="Delete Agency Review">
          <div className="qmt-modal-panel">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
              <h2 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#991B1B' }}>Archive-First Agency Deletion</h2>
              <button type="button" onClick={() => !busy && setDeleteOpen(false)} style={{ background: 'none', border: 'none', cursor: 'pointer' }}><FiX size={20} /></button>
            </div>

            <p style={{ fontSize: '0.86rem', color: '#475569', margin: '0 0 10px' }}>
              <strong>{agencyName}</strong> (#{agency.id}) is suspended. Archiving deactivates login access and revokes all active sessions while preserving bookings, quotations, payments, commissions, and audit logs.
            </p>

            {deleteCheck?.dependencies ? (
              <div className="qmt-dep-grid">
                <div className="qmt-dep-box">
                  <strong style={{ fontSize: '1.1rem', color: '#0C4E28' }}>{deleteCheck.dependencies.quotations}</strong>
                  <div style={{ fontSize: '0.7rem', color: '#68756D' }}>Quotations</div>
                </div>
                <div className="qmt-dep-box">
                  <strong style={{ fontSize: '1.1rem', color: '#0C4E28' }}>{deleteCheck.dependencies.bookings}</strong>
                  <div style={{ fontSize: '0.7rem', color: '#68756D' }}>Bookings</div>
                </div>
                <div className="qmt-dep-box">
                  <strong style={{ fontSize: '1.1rem', color: '#0C4E28' }}>{deleteCheck.dependencies.memberships}</strong>
                  <div style={{ fontSize: '0.7rem', color: '#68756D' }}>Memberships</div>
                </div>
                <div className="qmt-dep-box">
                  <strong style={{ fontSize: '1.1rem', color: '#0C4E28' }}>{deleteCheck.dependencies.documents}</strong>
                  <div style={{ fontSize: '0.7rem', color: '#68756D' }}>Documents</div>
                </div>
              </div>
            ) : (
              <div style={{ fontSize: '0.82rem', color: '#68756D', display: 'flex', alignItems: 'center', gap: '6px', margin: '8px 0' }}>
                <FiRefreshCw size={13} /> Inspecting historical dependencies...
              </div>
            )}

            <label style={{ display: 'block', fontWeight: 700, fontSize: '0.82rem', marginBottom: '4px' }}>Deletion Reason *</label>
            <textarea
              required
              minLength={3}
              rows={3}
              value={deleteReason}
              onChange={(e) => setDeleteReason(e.target.value)}
              placeholder="Mandatory reason for archival / deletion audit trail..."
              style={{ width: '100%', boxSizing: 'border-box', padding: '10px', borderRadius: '10px', border: '1px solid #FCA5A5', marginBottom: '12px' }}
            />

            <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '0.82rem', color: '#334155', marginBottom: '16px', cursor: 'pointer' }}>
              <input type="checkbox" checked={deleteAck} onChange={(e) => setDeleteAck(e.target.checked)} style={{ marginTop: '2px' }} />
              <span>I understand this will deactivate the agency account, revoke all sessions, and preserve legally required historical records in the audit archive.</span>
            </label>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
              <button type="button" onClick={() => !busy && setDeleteOpen(false)} style={{ padding: '9px 16px', borderRadius: '10px', border: '1px solid #E5E7E1', background: '#fff', fontWeight: 700, cursor: 'pointer' }}>Cancel</button>
              {deleteStep === 1 ? (
                <button
                  type="button"
                  disabled={!deleteAck || deleteReason.trim().length < 3}
                  onClick={() => setDeleteStep(2)}
                  style={{ padding: '9px 18px', borderRadius: '10px', border: 'none', background: '#DC2626', color: '#fff', fontWeight: 800, cursor: !deleteAck || deleteReason.trim().length < 3 ? 'not-allowed' : 'pointer', opacity: !deleteAck || deleteReason.trim().length < 3 ? 0.55 : 1 }}
                >
                  Continue to Final Confirmation
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleArchiveDelete}
                  style={{ padding: '9px 18px', borderRadius: '10px', border: 'none', background: '#991B1B', color: '#fff', fontWeight: 800, cursor: 'pointer' }}
                >
                  {busy ? 'Archiving...' : 'Confirm Archive & Deactivate'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default AgencyLifecyclePanel;
