import React from 'react';
import { Link } from 'react-router-dom';
import {
  FiShield,
  FiAward,
  FiCheckCircle,
  FiClock,
  FiArrowLeft,
} from 'react-icons/fi';
import { MotionPage } from '../../../components/motion/MotionPage.jsx';
import { TripSummarySidebar } from './TripSummarySidebar.jsx';
import './BookingPageLayout.css';

export function BookingPageLayout({
  title,
  subtitle,
  badgeText = 'Direct Agency Quotation',
  showSummary = true,
  children,
}) {
  return (
    <MotionPage>
      <div className="qmt-booking-shell">
        {/* Premium Emerald Hero */}
        <section className="qmt-booking-hero">
          <div className="qmt-booking-hero-orb qmt-booking-hero-orb-1" aria-hidden="true" />
          <div className="qmt-booking-hero-orb qmt-booking-hero-orb-2" aria-hidden="true" />

          <div style={{ maxWidth: '1220px', margin: '0 auto', position: 'relative', zIndex: 1 }}>
            <div style={{ marginBottom: '1rem' }}>
              <Link
                to="/travel-services"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  color: '#A7F3D0',
                  textDecoration: 'none',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                }}
              >
                <FiArrowLeft size={15} /> Back to Travel Services
              </Link>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', marginBottom: '0.75rem' }}>
              <span
                style={{
                  display: 'inline-block',
                  backgroundColor: 'rgba(252, 124, 0, 0.24)',
                  border: '1px solid rgba(255, 179, 102, 0.5)',
                  color: '#FFDFB8',
                  padding: '4px 12px',
                  borderRadius: '999px',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.06em',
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
                fontSize: 'clamp(1.55rem, 3.2vw, 2.45rem)',
                fontWeight: 800,
                color: '#FFFFFF',
                lineHeight: 1.2,
                margin: '0 0 0.6rem',
                letterSpacing: '-0.02em',
              }}
            >
              {title}
            </h1>

            <p
              style={{
                fontSize: 'clamp(0.9rem, 1.6vw, 1.08rem)',
                color: 'rgba(236, 253, 245, 0.9)',
                maxWidth: '720px',
                lineHeight: 1.55,
                margin: 0,
              }}
            >
              {subtitle}
            </p>
          </div>
        </section>

        {/* Trust Badges Strip */}
        <div className="qmt-booking-trust-strip">
          <div className="qmt-booking-trust-inner">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FiShield color="#0C4E28" size={17} style={{ flexShrink: 0 }} />
              <span><strong>100% Verified</strong> Local Agencies</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FiAward color="#D96A00" size={17} style={{ flexShrink: 0 }} />
              <span><strong>Best Rate</strong> Direct Local Pricing</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FiClock color="#147D33" size={17} style={{ flexShrink: 0 }} />
              <span><strong>Fast Response</strong> Quotes in 24h</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FiCheckCircle color="#16A34A" size={17} style={{ flexShrink: 0 }} />
              <span><strong>No Obligation</strong> Free Comparison</span>
            </div>
          </div>
        </div>

        {/* 2-Column Booking Shell (Wizard + Live Sticky Trip Summary) */}
        <main className={showSummary ? 'qmt-booking-layout-grid' : 'qmt-booking-layout-grid qmt-booking-single'} style={showSummary ? undefined : { gridTemplateColumns: '1fr' }}>
          <div className="qmt-booking-main-col">{children}</div>
          {showSummary && <TripSummarySidebar />}
        </main>
      </div>
    </MotionPage>
  );
}

export default BookingPageLayout;
