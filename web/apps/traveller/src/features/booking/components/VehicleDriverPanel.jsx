import React from 'react';
import { FiTruck, FiCalendar, FiClock, FiMapPin, FiUsers } from 'react-icons/fi';
import { AdaptiveSelect } from '@troublefree/ui';
import { NumericInput } from '../../../components/NumericInput.jsx';
import { useBookingRequest } from '../BookingRequestContext.jsx';

const VEHICLE_TYPE_OPTIONS = [
  { value: 'vip_minivan', label: 'Mercedes-Benz Vito VIP', description: 'Up to 6 passengers · Luxury private van' },
  { value: 'executive_sedan', label: 'Executive Sedan', description: 'Up to 3 passengers · Mercedes E-Class / Audi A6' },
  { value: 'luxury_sedan', label: 'Luxury S-Class / BMW 7', description: 'Up to 3 passengers · VIP chauffeur class' },
  { value: 'minibus', label: 'Mercedes-Benz Sprinter Minibus', description: 'Up to 16 passengers · Spacious group transfer' },
  { value: 'midibus', label: 'Midibus Coach', description: '27–31 passengers · Full tour group coach' },
];

const DURATION_OPTIONS = [
  { value: 4, label: 'Half-Day Disposal (4 Hours)', description: 'Quick city transfers & short sightseeing' },
  { value: 8, label: 'Full-Day City Disposal (8 Hours)', description: 'Includes up to 100 km city driving' },
  { value: 10, label: 'Extended City & Outskirts (10 Hours)', description: 'Full sightseeing plus nearby highlights' },
  { value: 12, label: 'Intercity Regional Tour (12 Hours)', description: 'Long-distance day trip with private driver' },
  { value: 24, label: 'Multi-Day Continuous Chauffeur', description: 'Dedicated driver throughout your itinerary' },
];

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
          <AdaptiveSelect
            label="Vehicle Class & Capacity"
            aria-label="Vehicle Type"
            value={vehicle.vehicleType || 'vip_minivan'}
            options={VEHICLE_TYPE_OPTIONS}
            onValueChange={(val) => updateServiceData('vehicle_driver', { vehicleType: val })}
            style={inputStyle}
          />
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
          <AdaptiveSelect
            label="Service Duration"
            aria-label="Duration Hours"
            value={vehicle.durationHours || 8}
            options={DURATION_OPTIONS}
            onValueChange={(val) => updateServiceData('vehicle_driver', { durationHours: Number(val) })}
            style={inputStyle}
          />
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
