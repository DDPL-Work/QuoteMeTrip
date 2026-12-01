/**
 * Search-to-Trip URL and State Mapping Utility
 *
 * Provides bidirectional translation between public homepage search panel
 * and authenticated Plan My Trip workflow.
 */

export const CANONICAL_SCOPES = [
  'blue_cruise',
  'full_package',
  'hotel_only',
  'vehicle_driver',
  'guide_activities',
];

export const CANONICAL_SCOPE_MAP = {
  BLUE_CRUISE: 'blue_cruise',
  FULL_PACKAGE: 'full_package',
  HOTEL_ONLY: 'hotel_only',
  VEHICLE_DRIVER: 'vehicle_driver',
  GUIDE_ACTIVITIES: 'guide_activities',
};

export const SCOPE_LABELS = {
  blue_cruise: 'Blue Cruise',
  full_package: 'Full Package',
  hotel_only: 'Hotel Only',
  vehicle_driver: 'Vehicle + Driver',
  guide_activities: 'Guide & Activities',
};

/**
 * Normalizes any category string (label, slug, query param, or variant)
 * into a canonical backend packageType enum value.
 */
export function normalizeScope(rawScope) {
  if (!rawScope || typeof rawScope !== 'string') return CANONICAL_SCOPE_MAP.FULL_PACKAGE;
  const s = rawScope.toLowerCase().trim();
  if (s === 'blue_cruise' || s.includes('cruise') || s.includes('blue')) {
    return CANONICAL_SCOPE_MAP.BLUE_CRUISE;
  }
  if (s === 'hotel_only' || s.includes('hotel')) {
    return CANONICAL_SCOPE_MAP.HOTEL_ONLY;
  }
  if (
    s === 'vehicle_driver' ||
    s === 'vehicle_+_driver' ||
    s.includes('vehicle') ||
    s.includes('driver')
  ) {
    return CANONICAL_SCOPE_MAP.VEHICLE_DRIVER;
  }
  if (
    s === 'guide_activities' ||
    s === 'guide_&_activities' ||
    s.includes('guide') ||
    s.includes('activit')
  ) {
    return CANONICAL_SCOPE_MAP.GUIDE_ACTIVITIES;
  }
  if (s === 'full_package' || s.includes('full') || s.includes('package')) {
    return CANONICAL_SCOPE_MAP.FULL_PACKAGE;
  }
  return CANONICAL_SCOPE_MAP.FULL_PACKAGE;
}

export function scopeToLabel(scope) {
  const canonical = normalizeScope(scope);
  return SCOPE_LABELS[canonical] || 'Full Package';
}

/**
 * Calculates end date in YYYY-MM-DD from start date and duration days.
 */
export function calculateEndDate(startDateStr, durationDays) {
  if (!startDateStr || !durationDays || durationDays < 1) return '';
  try {
    const d = new Date(startDateStr);
    if (isNaN(d.getTime())) return '';
    d.setDate(d.getDate() + (Number(durationDays) - 1));
    return d.toISOString().split('T')[0];
  } catch {
    return '';
  }
}

/**
 * Validates a YYYY-MM-DD date string.
 */
export function isValidDateStr(val) {
  if (!val || typeof val !== 'string') return false;
  const trimmed = val.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  return !Number.isNaN(Date.parse(trimmed));
}

/**
 * Safely resolves numeric duration days from diverse trip object representations.
 */
export function resolveDuration(trip = {}) {
  // 1. If explicit duration field is present and valid
  const candidates = [
    trip.cruiseDays,
    trip.chosenDuration,
    trip.daysCount,
    trip.duration,
    typeof trip.days === 'number' || (typeof trip.days === 'string' && /^\d+$/.test(trip.days.trim()))
      ? trip.days
      : null,
  ];

  for (const field of candidates) {
    if (field === null || field === undefined || field === '') continue;
    const num = Number(field);
    if (Number.isInteger(num) && num >= 1 && num <= 30) {
      return num;
    }
  }

  // 2. If trip.days is an array with multiple items
  if (Array.isArray(trip.days) && trip.days.length > 1 && trip.days.length <= 30) {
    return trip.days.length;
  }

  return 7;
}

export function resolveTravellers(trip = {}) {
  const candidates = [
    trip.travellers,
    trip.numberOfTravellers,
    trip.travellerCount,
  ];
  for (const field of candidates) {
    if (field === null || field === undefined || field === '') continue;
    const num = Number(field);
    if (Number.isInteger(num) && num >= 1 && num <= 100) {
      return num;
    }
  }
  return 2;
}

/**
 * Serializes public search state to query string for /plan-trip.
 */
export function serializeSearchToQuery(trip = {}, scope = 'Full package') {
  const params = new URLSearchParams();

  const country = (trip.country || '').trim();
  if (country) {
    params.set('country', country);
  }

  const startDate = trip.startDate || trip.days?.[0]?.date || trip.travelStartDate || '';
  if (isValidDateStr(startDate)) {
    params.set('startDate', startDate.trim());
  }

  const days = resolveDuration(trip);
  params.set('days', String(days));

  const travellers = resolveTravellers(trip);
  params.set('travellers', String(travellers));

  const canonicalScope = normalizeScope(scope);
  params.set('scope', canonicalScope);

  if (Boolean(trip.flexible || trip.isFlexibleDates)) {
    params.set('flexible', 'true');
  }

  if (Boolean(trip.suggest || trip.suggestRoute)) {
    params.set('suggest', 'true');
  }

  // Preserve service-specific parameters
  if (trip.cruiseDuration) {
    params.set('cruiseDuration', trip.cruiseDuration);
  }
  if (trip.cruiseDays) {
    params.set('cruiseDays', String(trip.cruiseDays));
  }
  if (trip.cruiseNights) {
    params.set('cruiseNights', String(trip.cruiseNights));
  }
  if (trip.cruiseCabinType) {
    params.set('cruiseCabinType', trip.cruiseCabinType);
  }
  if (trip.activityCategory) {
    params.set('activityCategory', trip.activityCategory);
  }
  if (trip.accommodationType) {
    params.set('accommodationType', trip.accommodationType);
  }
  if (trip.specialRequests) {
    params.set('specialRequests', trip.specialRequests);
  }

  return params.toString();
}

/**
 * Safely parses and validates search query parameters from URL string or URLSearchParams.
 */
export function parseSearchParams(searchStringOrParams) {
  const params =
    searchStringOrParams instanceof URLSearchParams
      ? searchStringOrParams
      : new URLSearchParams(searchStringOrParams || '');

  // 1. Country / Destination
  const rawCountry = params.get('country') || params.get('destination') || 'Türkiye';
  const country =
    typeof rawCountry === 'string' && rawCountry.trim().length <= 100
      ? rawCountry.trim()
      : 'Türkiye';

  // 2. Start Date
  const rawStartDate = params.get('startDate') || params.get('travelStartDate') || '';
  const startDate = isValidDateStr(rawStartDate) ? rawStartDate.trim() : '';

  // 3. Duration Days
  const rawDays =
    params.get('days') ||
    params.get('chosenDuration') ||
    params.get('cruiseDays') ||
    params.get('duration') ||
    params.get('daysCount') ||
    '7';
  const parsedDays = parseInt(rawDays, 10);
  const days =
    Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 30 ? parsedDays : 7;

  // 4. Travellers
  const rawTravellers =
    params.get('travellers') || params.get('numberOfTravellers') || '2';
  const parsedTravellers = parseInt(rawTravellers, 10);
  const travellers =
    Number.isInteger(parsedTravellers) && parsedTravellers >= 1 && parsedTravellers <= 100
      ? parsedTravellers
      : 2;

  // 5. Scope
  const rawScope = params.get('scope') || params.get('packageType') || 'full_package';
  const scope = normalizeScope(rawScope);

  // 6. Preferences
  const rawFlexible =
    params.get('flexible') || params.get('flexibleDates') || params.get('isFlexibleDates');
  const flexible = rawFlexible === 'true' || rawFlexible === '1';

  const rawSuggest = params.get('suggest') || params.get('suggestRoute');
  const suggest = rawSuggest === 'true' || rawSuggest === '1';

  // Computed End Date
  const travelEndDate = startDate ? calculateEndDate(startDate, days) : '';

  // Category-specific service defaults
  let hotelRequired = true;
  let driverRequired = true;
  let guideRequired = true;

  if (scope === CANONICAL_SCOPE_MAP.HOTEL_ONLY) {
    hotelRequired = true;
    driverRequired = false;
    guideRequired = false;
  } else if (scope === CANONICAL_SCOPE_MAP.VEHICLE_DRIVER) {
    hotelRequired = false;
    driverRequired = true;
    guideRequired = false;
  } else if (scope === CANONICAL_SCOPE_MAP.GUIDE_ACTIVITIES) {
    hotelRequired = false;
    driverRequired = false;
    guideRequired = true;
  } else if (scope === CANONICAL_SCOPE_MAP.BLUE_CRUISE) {
    hotelRequired = true;
    driverRequired = false;
    guideRequired = false;
  }

  const cruiseDuration =
    params.get('cruiseDuration') ||
    (scope === CANONICAL_SCOPE_MAP.BLUE_CRUISE ? (days >= 6 ? '6d_5n' : '4d_3n') : undefined);
  const cruiseDays = params.get('cruiseDays') ? parseInt(params.get('cruiseDays'), 10) : undefined;
  const cruiseNights = params.get('cruiseNights') ? parseInt(params.get('cruiseNights'), 10) : undefined;
  const cruiseCabinType = params.get('cruiseCabinType') || undefined;
  const activityCategory = params.get('activityCategory') || undefined;

  const accommodationType = params.get('accommodationType') || undefined;
  const specialRequests = params.get('specialRequests') || undefined;

  return {
    country,
    startDate,
    days,
    travellers,
    scope,
    flexible,
    suggest,
    travelEndDate,
    hotelRequired,
    driverRequired,
    guideRequired,
    cruiseDuration,
    cruiseDays,
    cruiseNights,
    cruiseCabinType,
    activityCategory,
    accommodationType,
    specialRequests,
  };
}
