import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { FiArrowLeft, FiAlertCircle } from 'react-icons/fi';
import { toast, ConfirmDialog } from '@troublefree/ui';
import { AgencyAppLayout } from '../layouts/AgencyAppLayout.jsx';
import { jobApi } from '../lib/api.js';
import { JobDetailView } from '../components/Phase6.jsx';

const STATUS_CONFIRM_COPY = {
  in_progress: {
    title: 'Start this trip?',
    message: 'Are you sure you want to mark this job as in progress?',
    confirmLabel: 'Confirm Start',
    variant: 'primary',
  },
  completed: {
    title: 'Complete this trip?',
    message: 'Are you sure you want to mark this job as completed? This enables the traveller to leave a review.',
    confirmLabel: 'Confirm Complete',
    variant: 'primary',
  },
  cancelled: {
    title: 'Cancel this job?',
    message: 'Are you sure you want to cancel this job? This action cannot be undone.',
    confirmLabel: 'Confirm Cancel',
    variant: 'danger',
  },
};

export function JobDetailPage() {
  const { id } = useParams();
  const [job, setJob] = useState(null);
  const [error, setError] = useState(null);
  const [pendingStatus, setPendingStatus] = useState(null);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await jobApi.getById(id);
        if (!cancelled) setJob(data.job ?? data);
      } catch (e) {
        const msg = e?.message ?? 'Failed to load job.';
        if (!cancelled) {
          setError(msg);
          toast.error(msg);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  function requestStatusChange(status) {
    if (!status) return;
    setPendingStatus(status);
  }

  async function confirmStatusChange() {
    if (!pendingStatus || updating) return;
    const targetStatus = pendingStatus;
    setUpdating(true);
    try {
      const data = await jobApi.updateStatus(id, targetStatus);
      setJob(data.job ?? data);
      toast.success(`Job status updated to ${targetStatus}`);
      setPendingStatus(null);
    } catch (e) {
      const msg = e?.message ?? 'Failed to update job.';
      setError(msg);
      toast.error(msg);
    } finally {
      setUpdating(false);
    }
  }

  const confirmCopy = pendingStatus ? STATUS_CONFIRM_COPY[pendingStatus] : null;

  return (
    <AgencyAppLayout activeItem="jobs">
      <Link
        to="/jobs"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.4rem',
          color: 'var(--agency-secondary)',
          fontWeight: 600,
          fontSize: '0.9rem',
          marginBottom: '1rem',
          textDecoration: 'none',
        }}
      >
        <FiArrowLeft /> Back to Jobs
      </Link>

      <div className="agency-page-header" style={{ marginBottom: '1.25rem' }}>
        <div>
          <h1 className="agency-page-title" style={{ fontSize: '1.65rem' }}>
            Job #{id}
          </h1>
          <p className="agency-page-subtitle">
            Operational trip execution and confirmed booking details.
          </p>
        </div>
      </div>

      {error && (
        <div className="agency-error-state" role="alert" style={{ marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <FiAlertCircle style={{ fontSize: '1.4rem' }} />
            <span>{error}</span>
          </div>
        </div>
      )}

      <JobDetailView job={job} onStatusChange={requestStatusChange} />

      <ConfirmDialog
        isOpen={Boolean(pendingStatus)}
        title={confirmCopy?.title ?? 'Confirm action'}
        message={confirmCopy?.message ?? 'Are you sure you want to perform this action?'}
        confirmText={confirmCopy?.confirmLabel ?? 'Confirm'}
        cancelText="Cancel"
        variant={confirmCopy?.variant ?? 'primary'}
        loading={updating}
        onConfirm={confirmStatusChange}
        onClose={() => {
          if (!updating) setPendingStatus(null);
        }}
      />
    </AgencyAppLayout>
  );
}
