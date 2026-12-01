import React from 'react';
import { FiCompass, FiCalendar, FiClock, FiAnchor } from 'react-icons/fi';
import { useBookingRequest } from '../BookingRequestContext.jsx';

export function BlueCruisePanel() {
  const { serviceData, updateServiceData, common } = useBookingRequest();
  const cruise = serviceData.blue_cruise || {};

  const cardStyle = {
    backgroundColor: '#FFFFFF',
    borderRadius: '16px',
    border: '1.5px solid #BAE6FD',
    padding: '1.5rem',
    marginBottom: '1.5rem',
    boxShadow: '0 4px 6px -1px rgba(2, 132, 199, 0.05)',
  };

  const headerStyle = {
    fontSize: '1.15rem',
    fontWeight: 700,
    color: '#0369A1',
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

  const PRESETS = [
    { label: '4 Days / 3 Nights', days: 4, nights: 3 },
    { label: '6 Days / 5 Nights', days: 6, nights: 5 },
    { label: '7 Days / 6 Nights', days: 7, nights: 6 },
    { label: 'Custom', days: cruise.days, nights: cruise.nights },
  ];

  return (
    <div style={cardStyle}>
      <h2 style={headerStyle}>
        <FiAnchor size={20} color="#0284C7" />
        Blue Cruise & Gulet Specifications
      </h2>

      {/* Preset Pills */}
      <div style={{ marginBottom: '1.25rem' }}>
        <label style={fieldLabelStyle}>Itinerary Duration Presets</label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
          {PRESETS.map((p) => {
            const isSelected =
              p.label !== 'Custom'
                ? cruise.days === p.days && cruise.nights === p.nights
                : !([4, 6, 7].includes(cruise.days));

            return (
              <button
                key={p.label}
                type="button"
                onClick={() => {
                  if (p.label !== 'Custom') {
                    updateServiceData('blue_cruise', { days: p.days, nights: p.nights });
                  }
                }}
                style={{
                  padding: '0.45rem 0.9rem',
                  borderRadius: '10px',
                  border: '1.5px solid',
                  borderColor: isSelected ? '#0284C7' : '#E2E8F0',
                  backgroundColor: isSelected ? '#E0F2FE' : '#FFFFFF',
                  color: isSelected ? '#0369A1' : '#475569',
                  fontWeight: isSelected ? 700 : 500,
                  fontSize: '0.84rem',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Days & Nights Inputs */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '1rem',
          marginBottom: '1.25rem',
        }}
      >
        <div>
          <label style={fieldLabelStyle}>
            <FiClock style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Cruise Days
          </label>
          <input
            type="number"
            min="1"
            max="30"
            aria-label="Cruise Days"
            value={cruise.days || 4}
            onChange={(e) => {
              const d = Math.max(1, parseInt(e.target.value, 10) || 1);
              updateServiceData('blue_cruise', { days: d, nights: Math.max(0, d - 1) });
            }}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiClock style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Cruise Nights
          </label>
          <input
            type="number"
            min="0"
            max="30"
            aria-label="Cruise Nights"
            value={cruise.nights !== undefined ? cruise.nights : 3}
            onChange={(e) => updateServiceData('blue_cruise', { nights: Math.max(0, parseInt(e.target.value, 10) || 0) })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiCalendar style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Cruise Embarkation Date (Optional override)
          </label>
          <input
            type="date"
            aria-label="Cruise Embarkation Date"
            value={cruise.startDate || common.overallStartDate || ''}
            onChange={(e) => updateServiceData('blue_cruise', { startDate: e.target.value })}
            style={inputStyle}
          />
        </div>
      </div>

      {/* Charter Type & Details */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <label style={fieldLabelStyle}>Charter / Cabin Type</label>
          <select
            value={cruise.charterType || 'standard_cabin'}
            aria-label="Charter Type"
            onChange={(e) => updateServiceData('blue_cruise', { charterType: e.target.value })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="standard_cabin">Cabin Charter (Double/Twin Stateroom)</option>
            <option value="private_gulet">Private Traditional Turkish Gulet</option>
            <option value="deluxe_gulet">Deluxe / VIP Air-Conditioned Gulet</option>
            <option value="custom">Custom Motor Yacht / Catamaran Specification</option>
          </select>
        </div>

        <div>
          <label style={fieldLabelStyle}>Preferred Coastal Route</label>
          <select
            value={cruise.routePref || 'Fethiye - Marmaris - Bodrum'}
            aria-label="Route Preference"
            onChange={(e) => updateServiceData('blue_cruise', { routePref: e.target.value })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="Fethiye - Marmaris - Bodrum">Fethiye – Göcek – Marmaris – Bodrum</option>
            <option value="Bodrum - Gokova Bay">Bodrum – Gökova Gulf & Cleopatra Island</option>
            <option value="Fethiye - Kekova - Kas">Fethiye – Ölüdeniz – Kaş – Kekova Sunken City</option>
            <option value="Marmaris - Datca - Symi">Marmaris – Datça Peninsula – Bozburun</option>
          </select>
        </div>
      </div>

      {cruise.charterType === 'custom' && (
        <div style={{ marginTop: '0.75rem' }}>
          <label style={fieldLabelStyle}>Custom Yacht Specifications (Cabins, crew, air conditioning, flybridge...)</label>
          <input
            type="text"
            placeholder="e.g. 5-cabin gulet with en-suite master stateroom, private chef, sea toys"
            value={cruise.customCabin || ''}
            onChange={(e) => updateServiceData('blue_cruise', { customCabin: e.target.value })}
            style={inputStyle}
          />
        </div>
      )}
    </div>
  );
}

export default BlueCruisePanel;
