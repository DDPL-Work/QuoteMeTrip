import React from 'react';
import { FiNavigation, FiCalendar, FiClock, FiMapPin } from 'react-icons/fi';
import { AdaptiveSelect } from '@troublefree/ui';
import { useBookingRequest } from '../BookingRequestContext.jsx';

const AIRPORT_OPTIONS = [
  { value: 'Istanbul Airport (IST)', label: 'Istanbul Airport (IST)', description: 'European Side · Main international hub' },
  { value: 'Istanbul Sabiha Gokcen (SAW)', label: 'Istanbul Sabiha Gökçen (SAW)', description: 'Asian Side · International & domestic' },
  { value: 'Antalya Airport (AYT)', label: 'Antalya Airport (AYT)', description: 'Mediterranean coast gateway' },
  { value: 'Milas-Bodrum Airport (BJV)', label: 'Milas-Bodrum Airport (BJV)', description: 'Bodrum Peninsula & Aegean resorts' },
  { value: 'Dalaman Airport (DLM)', label: 'Dalaman Airport (DLM)', description: 'Fethiye, Göcek & Marmaris gateway' },
  { value: 'Nevsehir Cappadocia (NAV)', label: 'Nevşehir Cappadocia (NAV)', description: 'Closest airport to Göreme & Ürgüp' },
  { value: 'Kayseri Cappadocia (ASR)', label: 'Kayseri Cappadocia (ASR)', description: 'Frequent daily flights to Cappadocia' },
  { value: 'Izmir Adnan Menderes (ADB)', label: 'Izmir Adnan Menderes (ADB)', description: 'Ephesus, Çeşme & Kuşadası gateway' },
];

const TRANSFER_DIRECTION_OPTIONS = [
  { value: 'arrival', label: 'Arrival', description: 'Airport → Hotel / Destination' },
  { value: 'departure', label: 'Departure', description: 'Hotel → Airport' },
  { value: 'round_trip', label: 'Round Trip', description: 'Both ways included' },
];

const TRANSFER_VEHICLE_OPTIONS = [
  { value: 'vip_minivan', label: 'VIP Minivan (Mercedes Vito)', description: '1–6 passengers · Spacious luggage room' },
  { value: 'sedan', label: 'Executive Sedan', description: '1–3 passengers · Business comfort' },
  { value: 'sprinter', label: 'Mercedes Sprinter', description: '7–16 passengers · Group airport transfer' },
];

export function AirportTransferPanel() {
  const { serviceData, updateServiceData, common } = useBookingRequest();
  const transfer = serviceData.airport_transfer || {};

  const cardStyle = {
    backgroundColor: '#FFFFFF',
    borderRadius: '16px',
    border: '1.5px solid #99F6E4',
    padding: '1.5rem',
    marginBottom: '1.5rem',
    boxShadow: '0 4px 6px -1px rgba(13, 148, 136, 0.05)',
  };

  const headerStyle = {
    fontSize: '1.15rem',
    fontWeight: 700,
    color: '#0F766E',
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
        <FiNavigation size={20} color="#0D9488" />
        Airport Transfer Details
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
          <label style={fieldLabelStyle}>Airport Hub</label>
          <AdaptiveSelect
            label="Select Airport Hub"
            aria-label="Airport Hub"
            value={transfer.airportName || 'Istanbul Airport (IST)'}
            options={AIRPORT_OPTIONS}
            onValueChange={(val) => updateServiceData('airport_transfer', { airportName: val })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>Transfer Direction</label>
          <AdaptiveSelect
            label="Transfer Direction"
            aria-label="Transfer Direction"
            value={transfer.transferDirection || 'arrival'}
            options={TRANSFER_DIRECTION_OPTIONS}
            onValueChange={(val) => updateServiceData('airport_transfer', { transferDirection: val })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiCalendar style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Transfer Date
          </label>
          <input
            type="date"
            aria-label="Transfer Date"
            value={transfer.transferDate || common.overallStartDate || ''}
            onChange={(e) => updateServiceData('airport_transfer', { transferDate: e.target.value })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiClock style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Flight Landing / Pickup Time
          </label>
          <input
            type="time"
            aria-label="Pickup Time"
            value={transfer.transferTime || '12:00'}
            onChange={(e) => updateServiceData('airport_transfer', { transferTime: e.target.value })}
            style={inputStyle}
          />
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <label style={fieldLabelStyle}>Flight Number (for live flight tracking)</label>
          <input
            type="text"
            placeholder="e.g. TK 1982, BA 676"
            value={transfer.flightNumber || ''}
            onChange={(e) => updateServiceData('airport_transfer', { flightNumber: e.target.value })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiMapPin style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Hotel Name or Drop-off Address
          </label>
          <input
            type="text"
            placeholder="e.g. Swissotel The Bosphorus, or Airbnb in Sultanahmet"
            value={transfer.hotelAddress || ''}
            onChange={(e) => updateServiceData('airport_transfer', { hotelAddress: e.target.value })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>Vehicle Size</label>
          <AdaptiveSelect
            label="Select Vehicle Size"
            aria-label="Vehicle Size"
            value={transfer.vehicleSize || 'vip_minivan'}
            options={TRANSFER_VEHICLE_OPTIONS}
            onValueChange={(val) => updateServiceData('airport_transfer', { vehicleSize: val })}
            style={inputStyle}
          />
        </div>
      </div>
    </div>
  );
}

export default AirportTransferPanel;
