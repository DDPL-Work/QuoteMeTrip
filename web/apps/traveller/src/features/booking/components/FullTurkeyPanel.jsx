import React from 'react';
import { FiBriefcase, FiCalendar, FiClock, FiStar, FiActivity } from 'react-icons/fi';
import { useBookingRequest } from '../BookingRequestContext.jsx';

export function FullTurkeyPanel() {
  const { serviceData, updateServiceData, common } = useBookingRequest();
  const pkg = serviceData.full_package || {};

  const cardStyle = {
    backgroundColor: '#FFFFFF',
    borderRadius: '16px',
    border: '1.5px solid #BBF7D0',
    padding: '1.5rem',
    marginBottom: '1.5rem',
    boxShadow: '0 4px 6px -1px rgba(22, 101, 52, 0.05)',
  };

  const headerStyle = {
    fontSize: '1.15rem',
    fontWeight: 700,
    color: '#15803D',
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
        <FiBriefcase size={20} color="#15803D" />
        Full Turkey Tour Package Preferences
      </h2>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <label style={fieldLabelStyle}>
            <FiStar style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Tour Tier & Inclusions
          </label>
          <select
            value={pkg.packageTier || 'first_class'}
            aria-label="Package Tier"
            onChange={(e) => updateServiceData('full_package', { packageTier: e.target.value })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="comfort">Comfort Value (Quality 3/4-star + Group Tours)</option>
            <option value="first_class">First Class (4-star + Small Group / Private)</option>
            <option value="luxury">Luxury Elite (5-star & Luxury Cave + 100% Private)</option>
            <option value="custom">Fully Tailor-Made Itinerary</option>
          </select>
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiActivity style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Itinerary Pace
          </label>
          <select
            value={pkg.pace || 'moderate'}
            aria-label="Itinerary Pace"
            onChange={(e) => updateServiceData('full_package', { pace: e.target.value })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="relaxed">Relaxed & Leisurely (2+ nights per destination)</option>
            <option value="moderate">Balanced & Comprehensive (Essential highlights)</option>
            <option value="fast">Fast-Paced Explorer (Maximum destinations visited)</option>
          </select>
        </div>

        <div>
          <label style={fieldLabelStyle}>Accommodation Style</label>
          <select
            value={pkg.accommodationClass || '4_star'}
            aria-label="Accommodation Class"
            onChange={(e) => updateServiceData('full_package', { accommodationClass: e.target.value })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="4_star">4 Star & Character Boutique Hotels</option>
            <option value="5_star">5 Star Luxury Resorts & International Brands</option>
            <option value="s_class">Special Class & Historic Cave Suites</option>
            <option value="3_star">3 Star Clean & Central Comfort</option>
          </select>
        </div>
      </div>
    </div>
  );
}

export default FullTurkeyPanel;
