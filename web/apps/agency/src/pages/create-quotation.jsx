import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { FiArrowLeft, FiAlertCircle } from 'react-icons/fi';
import { AgencyAppLayout } from '../layouts/AgencyAppLayout.jsx';
import { agencyQuotationApi, agencyRequestApi } from '../lib/api.js';
import { QuotationForm } from '../components/QuotationForm.jsx';

export function CreateQuotationPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [request, setRequest] = useState(null);
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await agencyRequestApi.getById(id);
        if (!cancelled) setRequest(data.request ?? data);
      } catch {
        // Soft fail on context load: form works regardless
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  async function handleSaveDraft(payload) {
    setError(null);
    setIsSubmitting(true);
    try {
      const data = await agencyQuotationApi.createForRequest(id, payload);
      const quotation = data.quotation ?? data;
      navigate(`/quotations/${quotation.id}`);
    } catch (e) {
      const msg = e?.message ?? 'Failed to save quotation.';
      setError(msg);
      throw e;
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleSubmitQuotation(payload) {
    setError(null);
    setIsSubmitting(true);
    let createdQuotation = null;
    try {
      const data = await agencyQuotationApi.createForRequest(id, payload);
      createdQuotation = data.quotation ?? data;
      const submittedData = await agencyQuotationApi.submit(createdQuotation.id);
      const submitted = submittedData?.quotation ?? submittedData ?? createdQuotation;
      navigate(`/quotations/${submitted.id ?? createdQuotation.id}`);
    } catch (e) {
      const baseMsg = e?.message ?? 'Failed to submit quotation.';
      if (createdQuotation?.id) {
        const msg = `Draft saved (#${createdQuotation.id}), but submission failed: ${baseMsg}`;
        setError(msg);
        navigate(`/quotations/${createdQuotation.id}`);
        throw new Error(msg);
      }
      setError(baseMsg);
      throw e;
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AgencyAppLayout activeItem="quotations">
      <Link
        to={`/requests/${id}`}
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
        <FiArrowLeft /> Back to Request #{id}
      </Link>

      <div className="agency-page-header" style={{ marginBottom: '1.25rem' }}>
        <div>
          <h1 className="agency-page-title" style={{ fontSize: '1.65rem' }}>
            New quotation for request #{id}
          </h1>
          <p className="agency-page-subtitle">
            Craft an official customized proposal with itemized services, pricing, and validity
            terms.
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

      <div className="agency-card">
        <QuotationForm
          travelRequest={request}
          onSaveDraft={handleSaveDraft}
          onSubmit={handleSubmitQuotation}
          isSubmitting={isSubmitting}
          submitLabel="Save draft"
        />
      </div>
    </AgencyAppLayout>
  );
}
