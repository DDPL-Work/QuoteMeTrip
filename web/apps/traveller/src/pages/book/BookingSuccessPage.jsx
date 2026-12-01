import React from 'react';
import { useParams, Link } from 'react-router-dom';
import { FiCheckCircle, FiCopy, FiArrowRight, FiShield, FiClock, FiMail } from 'react-icons/fi';
import { MotionPage } from '../../components/motion/MotionPage.jsx';
import { toast } from '../../components/feedback/ToastProvider.jsx';

export function BookingSuccessPage() {
  const { referenceNo } = useParams();

  const copyReference = () => {
    if (referenceNo && navigator.clipboard) {
      navigator.clipboard.writeText(referenceNo);
      toast.success('Reference number copied to clipboard!');
    }
  };

  return (
    <MotionPage>
      <div
        style={{
          minHeight: '85vh',
          backgroundColor: '#F8FAFC',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2.5rem 1rem',
        }}
      >
        <div
          style={{
            maxWidth: '680px',
            width: '100%',
            backgroundColor: '#FFFFFF',
            borderRadius: '20px',
            border: '1.5px solid #D1FAE5',
            padding: '2.5rem',
            textAlign: 'center',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.01)',
          }}
        >
          {/* Success Check Icon */}
          <div
            style={{
              width: '72px',
              height: '72px',
              borderRadius: '50%',
              backgroundColor: '#ECFDF5',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 1.5rem',
              boxShadow: '0 0 0 8px #D1FAE5',
            }}
          >
            <FiCheckCircle size={38} />
          </div>

          <span
            style={{
              display: 'inline-block',
              backgroundColor: '#ECFDF5',
              color: '#047857',
              padding: '4px 14px',
              borderRadius: '20px',
              fontSize: '0.82rem',
              fontWeight: 700,
              textTransform: 'uppercase',
              marginBottom: '0.85rem',
            }}
          >
            Request Submitted Successfully
          </span>

          <h1
            style={{
              fontSize: 'clamp(1.5rem, 3vw, 2rem)',
              fontWeight: 800,
              color: '#0F172A',
              marginBottom: '0.75rem',
              lineHeight: 1.25,
            }}
          >
            We've Received Your Quote Request!
          </h1>

          <p style={{ color: '#64748B', fontSize: '0.96rem', lineHeight: 1.6, marginBottom: '1.75rem' }}>
            Your request has been registered in the QuoteMeTrip marketplace. Matching verified local agencies
            are reviewing your itinerary and will submit competitive tailored proposals shortly.
          </p>

          {/* Reference Pill */}
          <div
            style={{
              backgroundColor: '#F1F5F9',
              borderRadius: '12px',
              border: '1.5px solid #CBD5E1',
              padding: '1rem 1.25rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '12px',
              marginBottom: '2rem',
            }}
          >
            <div>
              <div style={{ fontSize: '0.74rem', color: '#64748B', fontWeight: 600, textTransform: 'uppercase' }}>
                Your Quotation Reference
              </div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0C4E28', letterSpacing: '0.5px' }}>
                {referenceNo || 'QMT-SUBMITTED'}
              </div>
            </div>
            <button
              type="button"
              onClick={copyReference}
              aria-label="Copy Reference"
              title="Copy Reference"
              style={{
                background: '#FFFFFF',
                border: '1px solid #CBD5E1',
                borderRadius: '8px',
                padding: '8px',
                color: '#475569',
                cursor: 'pointer',
                display: 'flex',
              }}
            >
              <FiCopy size={16} />
            </button>
          </div>

          {/* Next Steps Card */}
          <div
            style={{
              backgroundColor: '#F8FAFC',
              borderRadius: '14px',
              padding: '1.25rem',
              textAlign: 'left',
              border: '1px solid #E2E8F0',
              marginBottom: '2rem',
            }}
          >
            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0F172A', marginBottom: '0.75rem' }}>
              What happens next?
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', fontSize: '0.86rem', color: '#475569' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <FiMail size={16} color="#0C4E28" style={{ marginTop: '2px', flexShrink: 0 }} />
                <span>You will receive an email confirmation with your request summary.</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <FiClock size={16} color="#D96A00" style={{ marginTop: '2px', flexShrink: 0 }} />
                <span>Licensed agencies typically prepare detailed quotations within 12–24 hours.</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <FiShield size={16} color="#0284C7" style={{ marginTop: '2px', flexShrink: 0 }} />
                <span>You can compare offers, message agencies directly, and customize every day of your itinerary.</span>
              </div>
            </div>
          </div>

          {/* Action Navigation */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', justifyContent: 'center' }}>
            <Link
              to="/travel-requests"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                backgroundColor: '#0C4E28',
                color: '#FFFFFF',
                textDecoration: 'none',
                fontWeight: 700,
                fontSize: '0.92rem',
                padding: '0.75rem 1.5rem',
                borderRadius: '10px',
                boxShadow: '0 4px 12px rgba(12, 78, 40, 0.25)',
              }}
            >
              <span>View My Requests</span>
              <FiArrowRight size={16} />
            </Link>

            <Link
              to="/"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                backgroundColor: '#FFFFFF',
                color: '#475569',
                textDecoration: 'none',
                fontWeight: 700,
                fontSize: '0.92rem',
                padding: '0.75rem 1.5rem',
                borderRadius: '10px',
                border: '1.5px solid #E2E8F0',
              }}
            >
              <span>Return Home</span>
            </Link>
          </div>
        </div>
      </div>
    </MotionPage>
  );
}

export default BookingSuccessPage;
