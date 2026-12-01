/**
 * Centralized Reusable Booking Form Configuration & Options
 *
 * Ensures consistent options across Hotel Reservation, Multi-Service Quote 2.0,
 * and /plan-trip without hardcoding room or service types across multiple frontend files.
 */

export const ROOM_TYPE_OPTIONS = [
  { value: 'single', label: 'Single Room (1 Guest)' },
  { value: 'double', label: 'Double Room (1 Large Double Bed, 2 Guests)' },
  { value: 'twin', label: 'Twin Room (2 Separate Single Beds, 2 Guests)' },
  { value: 'triple', label: 'Triple Room (3 Guests)' },
  { value: 'family_room', label: 'Family Room (Spacious / 3–5 Guests)' },
  { value: 'suite', label: 'Executive / Deluxe Suite' },
  { value: 'connecting_rooms', label: 'Connecting Rooms (Interleading Doors)' },
  { value: 'other', label: 'Other / Custom Room Arrangement' },
];

export const BED_PREFERENCE_OPTIONS = [
  { value: 'king', label: 'King Bed' },
  { value: 'queen', label: 'Queen Bed' },
  { value: 'twin_beds', label: 'Separate Twin Beds' },
  { value: 'double_plus_single', label: '1 Double + 1 Single Bed' },
  { value: 'extra_bed_cot', label: 'Double Bed + Baby Cot / Crib' },
  { value: 'any', label: 'No Preference / Any' },
];

export const HOTEL_CATEGORY_OPTIONS = [
  { value: '3_star', label: '3-Star / Comfortable & Value-Oriented' },
  { value: '4_star', label: '4-Star / First Class & Prime Central Location' },
  { value: '5_star', label: '5-Star / Luxury Resort, Spa & Waterfront' },
  { value: 'boutique_cave', label: 'Authentic Cave Suite / Heritage Boutique' },
  { value: 'luxury_villa', label: 'Private Luxury Villa with Pool' },
  { value: 'serviced_apartment', label: 'Serviced Apartment / Aparthotel' },
];

export const BOARD_BASIS_OPTIONS = [
  { value: 'room_only', label: 'Room Only (RO)' },
  { value: 'bed_and_breakfast', label: 'Bed & Breakfast (BB)' },
  { value: 'half_board', label: 'Half Board (Breakfast + Dinner)' },
  { value: 'full_board', label: 'Full Board (All Meals Included)' },
  { value: 'all_inclusive', label: 'All Inclusive (Resorts)' },
];

export const ACCOMMODATION_TYPE_OPTIONS = [
  { value: 'hotel', label: 'City Hotel' },
  { value: 'boutique', label: 'Boutique Hotel' },
  { value: 'cave_hotel', label: 'Cappadocia Cave Hotel' },
  { value: 'resort', label: 'Beachfront Resort' },
  { value: 'villa', label: 'Private Luxury Villa' },
  { value: 'thermal_spa', label: 'Thermal & Wellness Spa Hotel' },
];

export const DATE_FLEXIBILITY_OPTIONS = [
  { value: 'exact', label: 'Exact Dates' },
  { value: 'plus_minus_1', label: '± 1 Day Flexible' },
  { value: 'plus_minus_2', label: '± 2 Days Flexible' },
  { value: 'plus_minus_3', label: '± 3 Days Flexible' },
  { value: 'flexible_month', label: 'Flexible within the Month' },
];

export const SPECIAL_OCCASION_OPTIONS = [
  { value: 'none', label: 'Standard Vacation / Leisure' },
  { value: 'honeymoon', label: 'Honeymoon Romantic Celebration' },
  { value: 'anniversary', label: 'Wedding Anniversary' },
  { value: 'birthday', label: 'Birthday Celebration' },
  { value: 'family_reunion', label: 'Family Reunion / Gathering' },
  { value: 'business', label: 'Corporate / Business Travel' },
];

export const ACCESSIBILITY_OPTIONS = [
  { value: 'none', label: 'No Special Accessibility Needs' },
  { value: 'wheelchair', label: 'Wheelchair Accessible Room Required' },
  { value: 'elevator_ground', label: 'Elevator Access or Ground Floor Only' },
  { value: 'roll_in_shower', label: 'Roll-in Shower / Grab Rails' },
];

export const DIETARY_OPTIONS = [
  { value: 'none', label: 'Standard / No Special Diet' },
  { value: 'halal', label: 'Halal Certified Dining' },
  { value: 'vegetarian', label: 'Vegetarian' },
  { value: 'vegan', label: 'Vegan' },
  { value: 'gluten_free', label: 'Gluten-Free' },
  { value: 'kosher', label: 'Kosher' },
];

export const CURRENCY_OPTIONS = [
  { value: 'EUR', label: 'EUR (€)', symbol: '€' },
  { value: 'USD', label: 'USD ($)', symbol: '$' },
  { value: 'GBP', label: 'GBP (£)', symbol: '£' },
  { value: 'TRY', label: 'TRY (₺)', symbol: '₺' },
  { value: 'AUD', label: 'AUD (A$)', symbol: 'A$' },
  { value: 'CAD', label: 'CAD (C$)', symbol: 'C$' },
];
