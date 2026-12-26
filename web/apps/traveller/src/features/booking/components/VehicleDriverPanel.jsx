import React from 'react';
import { FiTruck, FiCalendar, FiClock, FiMapPin, FiUsers } from 'react-icons/fi';
import { NumericInput } from '../../../components/NumericInput.jsx';
import { useBookingRequest } from '../BookingRequestContext.jsx';

export function VehicleDriverPanel() {
  const { serviceData, updateServiceData, common } = useBookingRequest();
  const vehicle = serviceData.vehicle_driver || {};

  const cardStyle = {
    backgroundColor: '#FFFFFF',
    borderRadius: '16px',
    border: '1.5px solid #DDD6FE',
    padding: '1.5rem',
    marginBottom: '1.5rem',
    boxShadow: '0 4px 6px -1px rgba(124, 58, 237, 0.05)',
  };

  const headerStyle = {
    fontSize: '1.15rem',
    fontWeight: 700,
    color: '#6D28D9',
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
        <FiTruck size={20} color="#7C3AED" />
        Vehicle with Private Chauffeur Requirements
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
          <label style={fieldLabelStyle}>Vehicle Class & Capacity</label>
          <select
            value={vehicle.vehicleType || 'vip_minivan'}
            aria-label="Vehicle Type"
            onChange={(e) => updateServiceData('vehicle_driver', { vehicleType: e.target.value })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value="vip_minivan">Mercedes-Benz Vito VIP (Up to 6 Passengers)</option>
            <option value="executive_sedan">Executive Sedan (Mercedes E-Class / Audi A6, 3 Pax)</option>
            <option value="luxury_sedan">Luxury S-Class / BMW 7 (VIP Chauffeur, 3 Pax)</option>
            <option value="minibus">Mercedes-Benz Sprinter Minibus (Up to 16 Passengers)</option>
            <option value="midibus">Midibus Coach (27–31 Passengers)</option>
          </select>
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiCalendar style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Service Date
          </label>
          <input
            type="date"
            aria-label="Service Date"
            value={vehicle.serviceDate || common.overallStartDate || ''}
            onChange={(e) => updateServiceData('vehicle_driver', { serviceDate: e.target.value })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiClock style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Service Duration (Hours / Day)
          </label>
          <select
            value={vehicle.durationHours || 8}
            aria-label="Duration Hours"
            onChange={(e) => updateServiceData('vehicle_driver', { durationHours: Number(e.target.value) })}
            style={{ ...inputStyle, cursor: 'pointer' }}
          >
            <option value={4}>Half-Day Disposal (4 Hours)</option>
            <option value={8}>Full-Day City Disposal (8 Hours / 100 km)</option>
            <option value={10}>Extended City & Outskirts (10 Hours)</option>
            <option value={12}>Intercity Regional Tour (12 Hours)</option>
            <option value={24}>Multi-Day Continuous Chauffeur Service</option>
          </select>
        </div>

        <div>
          <label style={fieldLabelStyle}>Pickup Time</label>
          <input
            type="time"
            aria-label="Pickup Time"
            value={vehicle.pickupTime || '09:00'}
            onChange={(e) => updateServiceData('vehicle_driver', { pickupTime: e.target.value })}
            style={inputStyle}
          />
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: '1rem',
          marginBottom: '1rem',
        }}
      >
        <div>
          <label style={fieldLabelStyle}>
            <FiMapPin style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Pickup Address / Hotel
          </label>
          <input
            type="text"
            placeholder="e.g. Four Seasons Bosphorus, or IST Airport"
            value={vehicle.pickupLocation || ''}
            onChange={(e) => updateServiceData('vehicle_driver', { pickupLocation: e.target.value })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>
            <FiMapPin style={{ verticalAlign: 'middle', marginRight: '4px' }} />
            Drop-off / Destination Route
          </label>
          <input
            type="text"
            placeholder="e.g. Historic Peninsula, Taksim, Sapanca Lake excursion"
            value={vehicle.dropoffLocation || ''}
            onChange={(e) => updateServiceData('vehicle_driver', { dropoffLocation: e.target.value })}
            style={inputStyle}
          />
        </div>

        <div>
          <label style={fieldLabelStyle}>Luggage Pieces</label>
          <NumericInput
            min={0}
            max={30}
            defaultValue={0}
            aria-label="Luggage Pieces"
            value={vehicle.luggageCount !== undefined ? vehicle.luggageCount : 2}
            onValueChange={(val) => updateServiceData('vehicle_driver', { luggageCount: val })}
            style={inputStyle}
          />
        </div>
      </div>
    </div>
  );
}

export default VehicleDriverPanel;
