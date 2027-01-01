import React from 'react';
import {
  FiMapPin,
  FiCalendar,
  FiUsers,
  FiDollarSign,
  FiPlus,
  FiTrash2,
  FiClock,
} from 'react-icons/fi';
import { DestinationAutocomplete } from '../../../components/DestinationAutocomplete.jsx';
import { CountryAutocomplete } from '../../../components/CountryAutocomplete.jsx';
import { AdaptiveSelect } from '@troublefree/ui';
import { DateRangePicker } from '../../../components/DateRangePicker.jsx';
import { NumericInput } from '../../../components/NumericInput.jsx';
import { useBookingRequest } from '../BookingRequestContext.jsx';

const CURRENCY_OPTIONS = [
  { value: 'EUR', label: 'EUR (€)', description: 'Euro' },
  { value: 'USD', label: 'USD ($)', description: 'US Dollar' },
  { value: 'GBP', label: 'GBP (£)', description: 'British Pound' },
  { value: 'TRY', label: 'TRY (₺)', description: 'Turkish Lira' },
];

export function CommonDetailsSection({ showDestinations = true, showDates = true }) {
  const { common, updateCommon, addDestination, removeDestination } = useBookingRequest();

  const handleChildrenCountChange = (count) => {
    const nextCount = Math.max(0, Math.min(10, count));
    const currentAges = [...common.childrenAges];
    if (nextCount > currentAges.length) {
      while (currentAges.length < nextCount) currentAges.push(5);
    } else {
      currentAges.length = nextCount;
    }
    updateCommon({ childrenCount: nextCount, childrenAges: currentAges });
  };

  const handleAgeChange = (index, age) => {
    const updated = [...common.childrenAges];
    updated[index] = Math.max(0, Math.min(17, Number(age) || 0));
    updateCommon({ childrenAges: updated });
  };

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
        <FiUsers color="#0C4E28" size={20} />
        Trip Schedule & Travellers
      </h2>

      {/* 1. Destinations Selection */}
      {showDestinations && (
        <div style={{ marginBottom: '1.5rem' }}>
          {/* Destination Country (Google Connected) */}
          <div style={{ marginBottom: '1rem', maxWidth: '450px' }}>
            <label style={fieldLabelStyle}>
              Destination Country (Google Connected)
            </label>
            <CountryAutocomplete
              value={common.destinationCountry || common.destinations?.[0]?.country || 'Türkiye'}
              onChange={(val) => {
                const current = common.destinations || [];
                const updated = current.map((d) => ({ ...d, country: val }));
                updateCommon({ destinationCountry: val, destinations: updated });
              }}
              onSelect={(countryObj) => {
                if (countryObj?.name) {
                  const current = common.destinations || [];
                  const updated = current.map((d) => ({ ...d, country: countryObj.name }));
                  updateCommon({ destinationCountry: countryObj.name, destinations: updated });
                }
              }}
            />
          </div>

          <label style={fieldLabelStyle}>
            Destinations & Cities to Include
          </label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginBottom: '0.75rem' }}>
            {common.destinations.map((dest, idx) => (
              <span
                key={dest.cityName}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  backgroundColor: '#E6F4EA',
                  color: '#0C4E28',
                  padding: '6px 12px',
                  borderRadius: '20px',
                  fontSize: '0.86rem',
                  fontWeight: 600,
                  border: '1px solid #C4E5CE',
                }}
              >
                <FiMapPin size={14} />
                <span>{idx + 1}. {dest.cityName}</span>
                <button
                  type="button"
                  onClick={() => removeDestination(dest.cityName)}
                  aria-label={`Remove ${dest.cityName}`}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    padding: 0,
                    color: '#0C4E28',
                    display: 'flex',
                  }}
                >
                  <FiTrash2 size={13} />
                </button>
              </span>
            ))}
          </div>

          <div style={{ maxWidth: '450px' }}>
            <DestinationAutocomplete
              placeholder="Type to add another city (e.g. Cappadocia, Antalya, Bodrum)..."
              onSelect={(selected) => {
                if (selected && selected.name) {
                  addDestination({
                    cityName: selected.name,
                    country: common.destinationCountry || common.destinations?.[0]?.country || 'Türkiye',
                    placeId: selected.placeId,
                    latitude: selected.latitude ?? selected.lat ?? null,
                    longitude: selected.longitude ?? selected.lng ?? null,
                  });
                }
              }}
            />
          </div>
        </div>
      )}

      {/* 2. Dates & Duration */}
      {showDates && (
        <div style={{ marginBottom: '1.5rem' }}>
          <DateRangePicker
            startDate={common.overallStartDate}
            endDate={common.overallEndDate}
            onRangeChange={({ startDate, endDate }) =>
              updateCommon({ overallStartDate: startDate, overallEndDate: endDate })
            }
          />
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '1rem',
            }}
          >
          <div>
            <label style={fieldLabelStyle}>
              <FiCalendar style={{ verticalAlign: 'middle', marginRight: '4px' }} />
              Start Date / Arrival
            </label>
            <input
              type="date"
              aria-label="Start Date"
              value={common.overallStartDate}
              onChange={(e) => updateCommon({ overallStartDate: e.target.value })}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={fieldLabelStyle}>
              <FiCalendar style={{ verticalAlign: 'middle', marginRight: '4px' }} />
              End Date / Departure
            </label>
            <input
              type="date"
              aria-label="End Date"
              value={common.overallEndDate}
              min={common.overallStartDate || undefined}
              onChange={(e) => updateCommon({ overallEndDate: e.target.value })}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={fieldLabelStyle}>
              <FiClock style={{ verticalAlign: 'middle', marginRight: '4px' }} />
              Total Duration (Days)
            </label>
            <NumericInput
              min={1}
              max={60}
              defaultValue={1}
              aria-label="Total Duration"
              value={common.totalDays}
              onValueChange={(val) => updateCommon({ totalDays: val })}
              style={inputStyle}
            />
          </div>
          </div>
        </div>
      )}

      {/* 3. Travellers & Children Ages */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '1rem',
          marginBottom: common.childrenCount > 0 ? '1rem' : '1.5rem',
        }}
      >
        <div>
          <label style={fieldLabelStyle}>Adults (Age 18+)</label>
          <NumericInput
            min={1}
            max={50}
            defaultValue={1}
            aria-label="Adults Count"
            value={common.adultsCount}
            onValueChange={(val) => updateCommon({ adultsCount: val })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>Children (Age 0-17)</label>
          <NumericInput
            min={0}
            max={10}
            defaultValue={0}
            aria-label="Children Count"
            value={common.childrenCount}
            onValueChange={(val) => handleChildrenCountChange(val)}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>Currency</label>
          <AdaptiveSelect
            label="Preferred Currency"
            aria-label="Preferred Currency"
            value={common.preferredCurrency}
            options={CURRENCY_OPTIONS}
            onValueChange={(val) => updateCommon({ preferredCurrency: val, budgetCurrency: val })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>Approx. Budget (Optional)</label>
          <input
            type="number"
            min="0"
            placeholder="e.g. 2500"
            aria-label="Approximate Budget"
            value={common.estimatedBudget}
            onChange={(e) => updateCommon({ estimatedBudget: e.target.value ? Number(e.target.value) : '' })}
            style={inputStyle}
          />
        </div>
      </div>

      {/* Children Ages (Conditional) */}
      {common.childrenCount > 0 && (
        <div
          style={{
            backgroundColor: '#F1F5F9',
            padding: '1rem',
            borderRadius: '12px',
            marginBottom: '1rem',
          }}
        >
          <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#334155', marginBottom: '0.65rem' }}>
            Children Ages (needed for hotel room bedding & cruise child rates)
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
            {common.childrenAges.map((age, idx) => (
              <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '0.8rem', color: '#64748B' }}>Child {idx + 1}:</span>
                <NumericInput
                  min={0}
                  max={17}
                  defaultValue={0}
                  aria-label={`Child ${idx + 1} Age`}
                  value={age}
                  onValueChange={(val) => handleAgeChange(idx, val)}
                  style={{
                    width: '65px',
                    padding: '0.4rem 0.5rem',
                    borderRadius: '8px',
                    border: '1.5px solid #CBD5E1',
                    fontSize: '0.88rem',
                    textAlign: 'center',
                  }}
                />
                <span style={{ fontSize: '0.78rem', color: '#64748B' }}>yrs</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default CommonDetailsSection;
