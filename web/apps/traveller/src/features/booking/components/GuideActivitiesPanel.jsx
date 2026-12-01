import React from 'react';
import { FiMapPin, FiCalendar, FiGlobe, FiCheckSquare, FiSquare } from 'react-icons/fi';
import { DestinationAutocomplete } from '../../../components/DestinationAutocomplete.jsx';
import { useBookingRequest } from '../BookingRequestContext.jsx';

export const POPULAR_ACTIVITIES = [
  'Historical & Archaeological (Topkapi, Hagia Sophia, Ephesus)',
  'Hot Air Balloon Flight (Cappadocia)',
  'Bosphorus Sunset Yacht Cruise',
  'Turkish Culinary Walk & Wine Tasting',
  'Pamukkale Travertines & Hierapolis',
  'Whirling Dervishes Cultural Ceremony',
  'Jeep & ATV Valley Safari',
  'Scuba Diving & Paragliding',
];

export function GuideActivitiesPanel() {
  const { serviceData, updateServiceData, common } = useBookingRequest();
  const guide = serviceData.guide_activities || {};
  const selectedActivities = guide.activities || ['Historical & Archaeological'];

  const toggleActivity = (act) => {
    let updated;
    if (selectedActivities.includes(act)) {
      if (selectedActivities.length <= 1) return; // Keep at least 1
      updated = selectedActivities.filter((a) => a !== act);
    } else {
      updated = [...selectedActivities, act];
    }
    updateServiceData('guide_activities', { activities: updated });
  };

  const cardStyle = {
    backgroundColor: '#FFFFFF',
    borderRadius: '16px',
    border: '1.5px solid #FFEDD5',
    padding: '1.5rem',
    marginBottom: '1.5rem',
    boxShadow: '0 4px 6px -1px rgba(194, 65, 12, 0.05)',
  };

  const headerStyle = {
    fontSize: '1.15rem',
    fontWeight: 700,
    color: '#C2410C',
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
        <FiGlobe size={20} color="#C2410C" />
        Licensed Guide & Guided Excursions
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
            <FiMapPin style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            City / Region
          </label>
          <DestinationAutocomplete
            value={guide.city || 'Istanbul'}
            placeholder="Select city (e.g. Istanbul, Cappadocia, Ephesus)..."
            onSelect={(selected) => {
              if (selected && selected.name) {
                updateServiceData('guide_activities', { city: selected.name });
              }
            }}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiCalendar style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Activity / Tour Date
          </label>
          <input
            type="date"
            aria-label="Activity Date"
            value={guide.serviceDate || common.overallStartDate || ''}
            onChange={(e) => updateServiceData('guide_activities', { serviceDate: e.target.value })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>Preferred Guide Language</label>
          <select
            value={guide.language || 'English'}
            aria-label="Guide Language"
            onChange={(e) => updateServiceData('guide_activities', { language: e.target.value })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="English">English</option>
            <option value="Spanish">Spanish (Español)</option>
            <option value="German">German (Deutsch)</option>
            <option value="French">French (Français)</option>
            <option value="Italian">Italian (Italiano)</option>
            <option value="Portuguese">Portuguese (Português)</option>
            <option value="Russian">Russian (Русский)</option>
            <option value="Arabic">Arabic (العربية)</option>
            <option value="Chinese">Chinese (Mandarin)</option>
            <option value="Japanese">Japanese</option>
          </select>
        </div>
      </div>

      {/* Licensed Guide Requirement Toggle */}
      <div style={{ marginBottom: '1.25rem' }}>
        <label
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '0.88rem',
            fontWeight: 600,
            color: '#1E293B',
            cursor: 'pointer',
          }}
        >
          <input
            type="checkbox"
            checked={Boolean(guide.isLicensedOnly)}
            onChange={(e) => updateServiceData('guide_activities', { isLicensedOnly: e.target.checked })}
            style={{ width: '18px', height: '18px', accentColor: '#C2410C', cursor: 'pointer' }}
          />
          <span>Require Official Ministry of Tourism & Culture Licensed Historian Guide</span>
        </label>
      </div>

      {/* Activities Multi-select */}
      <div>
        <label style={fieldLabelStyle}>Select Activities & Desired Experiences</label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.6rem' }}>
          {POPULAR_ACTIVITIES.map((act) => {
            const isChecked = selectedActivities.some((a) => a.toLowerCase().includes(act.split(' ')[0].toLowerCase()));
            return (
              <button
                key={act}
                type="button"
                onClick={() => toggleActivity(act)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '0.6rem 0.85rem',
                  borderRadius: '10px',
                  border: '1.5px solid',
                  borderColor: isChecked ? '#C2410C' : '#E2E8F0',
                  backgroundColor: isChecked ? '#FFF7ED' : '#FFFFFF',
                  color: isChecked ? '#9A3412' : '#475569',
                  fontWeight: isChecked ? 600 : 500,
                  fontSize: '0.84rem',
                  textAlign: 'left',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {isChecked ? <FiCheckSquare size={16} color="#C2410C" /> : <FiSquare size={16} color="#94A3B8" />}
                <span>{act}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default GuideActivitiesPanel;
