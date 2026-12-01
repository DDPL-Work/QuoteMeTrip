import React from 'react';
import { Link } from 'react-router-dom';
import {
  FiShield,
  FiAward,
  FiCheckCircle,
  FiClock,
  FiArrowLeft,
  FiHelpCircle,
} from 'react-icons/fi';
import { MotionPage } from '../../../components/motion/MotionPage.jsx';

export function BookingPageLayout({
  title,
  subtitle,
  badgeText = 'Direct Agency Quotation',
  badgeColor = '#0C4E28',
  children,
}) {
  return (
    <MotionPage>
      <div style={{ backgroundColor: '#F8FAFC', minHeight: '100vh', paddingBottom: '4rem' }}>
        {/* Top Header Hero */}
        <section
          style={{
            background: 'linear-gradient(135deg, #13291C 0%, #0C4E28 100%)',
            color: '#FFFFFF',
            padding: '3rem 1.5rem 3.5rem',
            position: 'relative',
          }}
        >
          <div
            style={{
              maxWidth: '1080px',
              margin: '0 auto',
            }}
          >
            <div style={{ marginBottom: '1.25rem' }}>
              <Link
                to="/travel-services"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  color: '#A7F3D0',
                  textDecoration: 'none',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  transition: 'color 0.15s ease',
                }}
              >
                <FiArrowLeft size={16} /> Back to Travel Services
              </Link>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', marginBottom: '0.85rem' }}>
              <span
                style={{
                  display: 'inline-block',
                  backgroundColor: 'rgba(255, 255, 255, 0.15)',
                  backdropFilter: 'blur(8px)',
                  color: '#FFFFFF',
                  padding: '4px 12px',
                  borderRadius: '20px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                  border: '1px solid rgba(255, 255, 255, 0.25)',
                }}
              >
                {badgeText}
              </span>
              <span style={{ color: '#D1FAE5', fontSize: '0.82rem', fontWeight: 500 }}>
                • Free Multiple Agency Quotes • 0% Booking Fee
              </span>
            </div>

            <h1
              style={{
                fontSize: 'clamp(1.75rem, 3.5vw, 2.6rem)',
                fontWeight: 800,
                color: '#FFFFFF',
                lineHeight: 1.2,
                marginBottom: '0.75rem',
                letterSpacing: '-0.02em',
              }}
            >
              {title}
            </h1>

            <p
              style={{
                fontSize: 'clamp(0.95rem, 1.8vw, 1.15rem)',
                color: '#E2E8F0',
                maxWidth: '750px',
                lineHeight: 1.55,
                margin: 0,
              }}
            >
              {subtitle}
            </p>
          </div>
        </section>

        {/* Trust Badges Strip */}
        <div
          style={{
            backgroundColor: '#FFFFFF',
            borderBottom: '1px solid #E2E8F0',
            padding: '0.85rem 1.5rem',
            boxShadow: '0 2px 4px rgba(0, 0, 0, 0.02)',
          }}
        >
          <div
            style={{
              maxWidth: '1080px',
              margin: '0 auto',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '1rem',
              fontSize: '0.84rem',
              color: '#475569',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FiShield color="#0C4E28" size={18} />
              <span><strong>100% Verified</strong> TURSAB Licensed Agencies</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FiAward color="#D96A00" size={18} />
              <span><strong>Best Rate Guarantee</strong> Direct Local Pricing</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FiClock color="#0284C7" size={18} />
              <span><strong>Fast Response</strong> Quotes in 24 Hours</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FiCheckCircle color="#16A34A" size={18} />
              <span><strong>No Obligation</strong> Free Itinerary Comparison</span>
            </div>
          </div>
        </div>

        {/* Content Container */}
        <main
          style={{
            maxWidth: '1080px',
            margin: '2rem auto 0',
            padding: '0 1rem',
          }}
        >
          {children}
        </main>
      </div>
    </MotionPage>
  );
}

export default BookingPageLayout;
