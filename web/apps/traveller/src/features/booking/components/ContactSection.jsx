import React from 'react';
import { FiUser, FiMail, FiPhone, FiMessageSquare, FiLock } from 'react-icons/fi';
import { useBookingRequest } from '../BookingRequestContext.jsx';

export function ContactSection() {
  const { common, updateCommon } = useBookingRequest();

  const cardStyle = {
    backgroundColor: '#FFFFFF',
    borderRadius: '16px',
    border: '1px solid #E2E8F0',
    padding: '1.5rem',
    marginBottom: '1.5rem',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.04)',
  };

  const headerStyle = {
    fontSize: '1.1rem',
    fontWeight: 700,
    color: '#0F172A',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '1.25rem',
  };

  const fieldLabelStyle = {
    display: 'block',
    fontSize: '0.82rem',
    fontWeight: 600,
    color: '#475569',
    marginBottom: '0.35rem',
  };

  const inputStyle = {
    width: '100%',
    padding: '0.65rem 0.85rem',
    fontSize: '0.92rem',
    borderRadius: '10px',
    border: '1.5px solid #CBD5E1',
    backgroundColor: '#F8FAFC',
    color: '#0F172A',
    outline: 'none',
    boxSizing: 'border-box',
  };

  return (
    <div style={cardStyle}>
      <h2 style={headerStyle}>
        <FiUser color="#0C4E28" size={20} />
        Lead Traveller Contact & Special Requirements
      </h2>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <label style={fieldLabelStyle}>
            <FiUser style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Full Name *
          </label>
          <input
            type="text"
            required
            aria-label="Full Name"
            placeholder="e.g. John Doe"
            value={common.contactName}
            onChange={(e) => updateCommon({ contactName: e.target.value })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiMail style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Email Address * (for quote delivery)
          </label>
          <input
            type="email"
            required
            aria-label="Email Address"
            placeholder="e.g. john@example.com"
            value={common.contactEmail}
            onChange={(e) => updateCommon({ contactEmail: e.target.value })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiPhone style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Phone / WhatsApp (Optional)
          </label>
          <input
            type="tel"
            aria-label="Phone Number"
            placeholder="e.g. +44 7700 900077"
            value={common.contactPhone}
            onChange={(e) => updateCommon({ contactPhone: e.target.value })}
            style={inputStyle}
          />
        </div>
      </div>

      <div>
        <label style={fieldLabelStyle}>
          <FiMessageSquare style={{ verticalAlign: 'middle', marginRight: '4px' }} />
          Special Requirements or Dietary / Accessibility Notes (Optional)
        </label>
        <textarea
          rows={3}
          aria-label="Special Requirements"
          placeholder="e.g. Vegetarian meals requested, wheelchair accessible van needed, honeymoon celebration setup..."
          value={common.specialRequirements}
          onChange={(e) => updateCommon({ specialRequirements: e.target.value })}
          style={{ ...inputStyle, resize: 'vertical' }}
        />
      </div>

      <div
        style={{
          marginTop: '1rem',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
          fontSize: '0.78rem',
          color: '#64748B',
        }}
      >
        <FiLock size={14} color="#16A34A" />
        <span>Your contact details are encrypted and only shared with verified bidding agencies. No spam guaranteed.</span>
      </div>
    </div>
  );
}

export default ContactSection;
