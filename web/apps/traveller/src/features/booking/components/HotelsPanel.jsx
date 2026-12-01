import React from 'react';
import {
  FiHome,
  FiCalendar,
  FiMapPin,
  FiCheckCircle,
  FiStar,
  FiHeart,
  FiShield,
  FiInfo,
} from 'react-icons/fi';
import { DestinationAutocomplete } from '../../../components/DestinationAutocomplete.jsx';
import { CountryAutocomplete } from '../../../components/CountryAutocomplete.jsx';
import { useBookingRequest } from '../BookingRequestContext.jsx';
import {
  ROOM_TYPE_OPTIONS,
  BED_PREFERENCE_OPTIONS,
  HOTEL_CATEGORY_OPTIONS,
  BOARD_BASIS_OPTIONS,
  ACCOMMODATION_TYPE_OPTIONS,
  DATE_FLEXIBILITY_OPTIONS,
  SPECIAL_OCCASION_OPTIONS,
  ACCESSIBILITY_OPTIONS,
  DIETARY_OPTIONS,
} from '../constants/bookingOptions.js';

const POPULAR_DESTINATION_COUNTRIES = [
  'Türkiye',
  'Greece',
  'Italy',
  'Spain',
  'France',
  'Egypt',
  'Other / Worldwide',
];

export function HotelsPanel() {
  const { serviceData, updateServiceData, common, updateCommon } = useBookingRequest();
  const hotel = serviceData.hotel_only || {};

  const cardStyle = {
    backgroundColor: '#FFFFFF',
    borderRadius: '16px',
    border: '1.5px solid #FDE68A',
    padding: '1.75rem',
    marginBottom: '1.5rem',
    boxShadow: '0 4px 6px -1px rgba(180, 83, 9, 0.05)',
  };

  const sectionHeaderStyle = {
    fontSize: '1.15rem',
    fontWeight: 700,
    color: '#B45309',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '1.25rem',
  };

  const subHeaderStyle = {
    fontSize: '0.95rem',
    fontWeight: 700,
    color: '#334155',
    marginBottom: '0.85rem',
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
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
    transition: 'border-color 0.2s ease',
  };

  const handleCountryChange = (countryName) => {
    updateServiceData('hotel_only', {
      country: countryName,
      countryCode: countryName === 'Türkiye' ? 'tr' : countryName === 'Greece' ? 'gr' : null,
    });
  };

  const handleDatesChange = (field, value) => {
    updateServiceData('hotel_only', { [field]: value });
    if (field === 'checkInDate') {
      updateCommon({ overallStartDate: value });
    } else if (field === 'checkOutDate') {
      updateCommon({ overallEndDate: value });
    }
  };

  return (
    <div style={cardStyle}>
      <h2 style={sectionHeaderStyle}>
        <FiHome size={22} color="#B45309" />
        Hotel Reservation & Accommodation Requirements
      </h2>

      {/* SECTION A: DESTINATION INFORMATION */}
      <div style={{ marginBottom: '1.75rem' }}>
        <h3 style={subHeaderStyle}>
          <FiMapPin size={16} color="#B45309" />
          A. Destination & Location Information
        </h3>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '1rem',
          }}
        >
          <div>
            <label style={fieldLabelStyle}>
              Destination Country (Google Connected) *
            </label>
            <CountryAutocomplete
              aria-label="Hotel Country"
              value={hotel.country || 'Türkiye'}
              onChange={(val) => updateServiceData('hotel_only', { country: val })}
              onSelect={(countryObj) => {
                if (countryObj) {
                  updateServiceData('hotel_only', {
                    country: countryObj.name,
                    countryCode: countryObj.countryCode?.toLowerCase() || null,
                  });
                }
              }}
            />
          </div>

          <div>
            <label style={fieldLabelStyle}>
              City / Destination (Google Places Connected) *
            </label>
            <DestinationAutocomplete
              value={hotel.city || 'Istanbul'}
              placeholder="Search city (e.g. Istanbul, Göreme, Bodrum, Antalya)..."
              countryCode={hotel.country === 'Türkiye' ? 'tr' : hotel.country === 'Greece' ? 'gr' : null}
              onSelect={(selected) => {
                if (selected && (selected.city || selected.name)) {
                  updateServiceData('hotel_only', {
                    city: selected.city || selected.name,
                    country: selected.country || hotel.country || 'Türkiye',
                    countryCode: selected.countryCode || 'TR',
                    placeId: selected.placeId,
                    latitude: selected.latitude,
                    longitude: selected.longitude,
                    formattedAddress: selected.formattedAddress,
                  });
                }
              }}
            />
          </div>

          <div>
            <label style={fieldLabelStyle}>Preferred District / Area (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Sultanahmet, Bosphorus, Taksim, Goreme Valley"
              value={hotel.hotelArea || ''}
              onChange={(e) => updateServiceData('hotel_only', { hotelArea: e.target.value })}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={fieldLabelStyle}>Specific Hotel Name (Optional)</label>
            <input
              type="text"
              placeholder="e.g. Four Seasons Bosphorus, Museum Hotel"
              value={hotel.hotelNamePreference || ''}
              onChange={(e) => updateServiceData('hotel_only', { hotelNamePreference: e.target.value })}
              style={inputStyle}
            />
          </div>
        </div>
      </div>

      {/* SECTION B: TRAVEL DATES & FLEXIBILITY */}
      <div style={{ marginBottom: '1.75rem', borderTop: '1px solid #FEF3C7', paddingTop: '1.25rem' }}>
        <h3 style={subHeaderStyle}>
          <FiCalendar size={16} color="#B45309" />
          B. Stay Dates & Date Flexibility
        </h3>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '1rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <label style={fieldLabelStyle}>Check-In Date *</label>
            <input
              type="date"
              aria-label="Check-In Date"
              value={hotel.checkInDate || common.overallStartDate || ''}
              onChange={(e) => handleDatesChange('checkInDate', e.target.value)}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={fieldLabelStyle}>Check-Out Date *</label>
            <input
              type="date"
              aria-label="Check-Out Date"
              value={hotel.checkOutDate || common.overallEndDate || ''}
              min={hotel.checkInDate || common.overallStartDate || undefined}
              onChange={(e) => handleDatesChange('checkOutDate', e.target.value)}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={fieldLabelStyle}>Date Flexibility</label>
            <select
              value={hotel.dateFlexibility || 'exact'}
              aria-label="Date Flexibility"
              onChange={(e) => updateServiceData('hotel_only', { dateFlexibility: e.target.value })}
              style={{ ...inputStyle, cursor: 'pointer' }}
            >
              {DATE_FLEXIBILITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* SECTION C: ROOM & ACCOMMODATION REQUIREMENTS */}
      <div style={{ marginBottom: '1.75rem', borderTop: '1px solid #FEF3C7', paddingTop: '1.25rem' }}>
        <h3 style={subHeaderStyle}>
          <FiStar size={16} color="#B45309" />
          C. Accommodation & Room Specifications
        </h3>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '1rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <label style={fieldLabelStyle}>Hotel Rating / Category *</label>
            <select
              value={hotel.hotelCategory || '4_star'}
              aria-label="Hotel Category"
              onChange={(e) => updateServiceData('hotel_only', { hotelCategory: e.target.value })}
              style={{ ...inputStyle, cursor: 'pointer' }}
            >
              {HOTEL_CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={fieldLabelStyle}>Accommodation Style</label>
            <select
              value={hotel.accommodationType || 'hotel'}
              aria-label="Accommodation Type"
              onChange={(e) => updateServiceData('hotel_only', { accommodationType: e.target.value })}
              style={{ ...inputStyle, cursor: 'pointer' }}
            >
              {ACCOMMODATION_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={fieldLabelStyle}>Number of Rooms *</label>
            <input
              type="number"
              min="1"
              max="20"
              aria-label="Number of Rooms"
              value={hotel.roomCount || 1}
              onChange={(e) =>
                updateServiceData('hotel_only', {
                  roomCount: Math.max(1, parseInt(e.target.value, 10) || 1),
                })
              }
              style={inputStyle}
            />
          </div>

          <div>
            <label style={fieldLabelStyle}>Room Type Preference *</label>
            <select
              value={hotel.roomType || 'double'}
              aria-label="Room Type"
              onChange={(e) => updateServiceData('hotel_only', { roomType: e.target.value })}
              style={{ ...inputStyle, cursor: 'pointer' }}
            >
              {ROOM_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={fieldLabelStyle}>Bed Preference</label>
            <select
              value={hotel.bedPreference || 'king'}
              aria-label="Bed Preference"
              onChange={(e) => updateServiceData('hotel_only', { bedPreference: e.target.value })}
              style={{ ...inputStyle, cursor: 'pointer' }}
            >
              {BED_PREFERENCE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={fieldLabelStyle}>Board Basis</label>
            <select
              value={hotel.boardBasis || 'bed_and_breakfast'}
              aria-label="Board Basis"
              onChange={(e) => updateServiceData('hotel_only', { boardBasis: e.target.value })}
              style={{ ...inputStyle, cursor: 'pointer' }}
            >
              {BOARD_BASIS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* SECTION D: SPECIAL OCCASION, ACCESSIBILITY & DIETARY */}
      <div style={{ borderTop: '1px solid #FEF3C7', paddingTop: '1.25rem' }}>
        <h3 style={subHeaderStyle}>
          <FiHeart size={16} color="#B45309" />
          D. Special Occasion & Stay Requirements
        </h3>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '1rem',
            marginBottom: '1rem',
          }}
        >
          <div>
            <label style={fieldLabelStyle}>Special Occasion</label>
            <select
              value={hotel.specialOccasion || 'none'}
              aria-label="Special Occasion"
              onChange={(e) => updateServiceData('hotel_only', { specialOccasion: e.target.value })}
              style={{ ...inputStyle, cursor: 'pointer' }}
            >
              {SPECIAL_OCCASION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={fieldLabelStyle}>Accessibility Needs</label>
            <select
              value={hotel.accessibilityNeeds || 'none'}
              aria-label="Accessibility Needs"
              onChange={(e) => updateServiceData('hotel_only', { accessibilityNeeds: e.target.value })}
              style={{ ...inputStyle, cursor: 'pointer' }}
            >
              {ACCESSIBILITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={fieldLabelStyle}>Dietary Preference</label>
            <select
              value={hotel.dietaryPreference || 'none'}
              aria-label="Dietary Preference"
              onChange={(e) => updateServiceData('hotel_only', { dietaryPreference: e.target.value })}
              style={{ ...inputStyle, cursor: 'pointer' }}
            >
              {DIETARY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label style={fieldLabelStyle}>
            Additional Accommodation Preferences & Special Requests
          </label>
          <textarea
            rows="2"
            placeholder="e.g. High floor with panoramic Bosphorus view, quiet courtyard side, connecting room for children, non-smoking room."
            value={hotel.preferences || ''}
            onChange={(e) => updateServiceData('hotel_only', { preferences: e.target.value })}
            style={{ ...inputStyle, resize: 'vertical' }}
          />
        </div>
      </div>
    </div>
  );
}

export default HotelsPanel;
