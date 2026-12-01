import React from 'react';
import { FiNavigation, FiCalendar, FiClock, FiMapPin } from 'react-icons/fi';
import { useBookingRequest } from '../BookingRequestContext.jsx';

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
          <select
            value={transfer.airportName || 'Istanbul Airport (IST)'}
            aria-label="Airport Hub"
            onChange={(e) => updateServiceData('airport_transfer', { airportName: e.target.value })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="Istanbul Airport (IST)">Istanbul Airport (IST)</option>
            <option value="Istanbul Sabiha Gokcen (SAW)">Istanbul Sabiha Gökçen (SAW)</option>
            <option value="Antalya Airport (AYT)">Antalya Airport (AYT)</option>
            <option value="Milas-Bodrum Airport (BJV)">Milas-Bodrum Airport (BJV)</option>
            <option value="Dalaman Airport (DLM)">Dalaman Airport (DLM)</option>
            <option value="Nevsehir Cappadocia (NAV)">Nevşehir Cappadocia (NAV)</option>
            <option value="Kayseri Cappadocia (ASR)">Kayseri Cappadocia (ASR)</option>
            <option value="Izmir Adnan Menderes (ADB)">Izmir Adnan Menderes (ADB)</option>
          </select>
        </div>

        <div>
          <label style={fieldLabelStyle}>Transfer Direction</label>
          <select
            value={transfer.transferDirection || 'arrival'}
            aria-label="Transfer Direction"
            onChange={(e) => updateServiceData('airport_transfer', { transferDirection: e.target.value })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="arrival">Arrival (Airport → Hotel / Destination)</option>
            <option value="departure">Departure (Hotel → Airport)</option>
            <option value="round_trip">Round Trip (Both Ways Included)</option>
          </select>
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
          <select
            value={transfer.vehicleSize || 'vip_minivan'}
            aria-label="Vehicle Size"
            onChange={(e) => updateServiceData('airport_transfer', { vehicleSize: e.target.value })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="vip_minivan">VIP Minivan (1–6 Pax, Mercedes Vito)</option>
            <option value="sedan">Executive Sedan (1–3 Pax)</option>
            <option value="sprinter">Mercedes Sprinter (7–16 Pax)</option>
          </select>
        </div>
      </div>
    </div>
  );
}

export default AirportTransferPanel;
