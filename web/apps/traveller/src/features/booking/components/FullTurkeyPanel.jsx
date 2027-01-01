import React from 'react';
import { FiBriefcase, FiCalendar, FiClock, FiStar, FiActivity } from 'react-icons/fi';
import { AdaptiveSelect } from '@troublefree/ui';
import { useBookingRequest } from '../BookingRequestContext.jsx';

const PACKAGE_TIER_OPTIONS = [
  { value: 'comfort', label: 'Comfort Value', description: 'Quality 3/4-star hotels + small group tours' },
  { value: 'first_class', label: 'First Class', description: '4-star hotels + small group or private options' },
  { value: 'luxury', label: 'Luxury Elite', description: '5-star & luxury cave hotels + 100% private' },
  { value: 'custom', label: 'Fully Tailor-Made', description: 'Custom hand-crafted itinerary' },
];

const PACE_OPTIONS = [
  { value: 'relaxed', label: 'Relaxed & Leisurely', description: '2+ nights per destination' },
  { value: 'moderate', label: 'Balanced & Comprehensive', description: 'Essential highlights at steady pace' },
  { value: 'fast', label: 'Fast-Paced Explorer', description: 'Maximum destinations covered' },
];

const ACCOMMODATION_CLASS_OPTIONS = [
  { value: '4_star', label: '4 Star & Boutique', description: 'Character-rich boutique properties' },
  { value: '5_star', label: '5 Star Luxury', description: 'Luxury resorts & international brands' },
  { value: 's_class', label: 'Special Class & Cave Suites', description: 'Historic cave & heritage stays' },
  { value: '3_star', label: '3 Star Comfort', description: 'Clean, central, budget-friendly stays' },
];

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
          <AdaptiveSelect
            label="Tour Tier & Inclusions"
            aria-label="Package Tier"
            value={pkg.packageTier || 'first_class'}
            options={PACKAGE_TIER_OPTIONS}
            onValueChange={(val) => updateServiceData('full_package', { packageTier: val })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiActivity style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Itinerary Pace
          </label>
          <AdaptiveSelect
            label="Itinerary Pace"
            aria-label="Itinerary Pace"
            value={pkg.pace || 'moderate'}
            options={PACE_OPTIONS}
            onValueChange={(val) => updateServiceData('full_package', { pace: val })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>Accommodation Style</label>
          <AdaptiveSelect
            label="Accommodation Style"
            aria-label="Accommodation Class"
            value={pkg.accommodationClass || '4_star'}
            options={ACCOMMODATION_CLASS_OPTIONS}
            onValueChange={(val) => updateServiceData('full_package', { accommodationClass: val })}
            style={inputStyle}
          />
        </div>
      </div>
    </div>
  );
}

export default FullTurkeyPanel;
