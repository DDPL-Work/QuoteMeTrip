/**
 * Phase B3 Helpers: Canonical Service Mapping, Draft Hydration, Payload Building & Validation.
 */

export const UI_TO_CANONICAL_SERVICE = {
  blue_cruise: 'blue_cruise',
  full_package: 'full_turkey_package',
  full_turkey_package: 'full_turkey_package',
  hotel_only: 'hotel_reservation',
  hotel_reservation: 'hotel_reservation',
  vehicle_driver: 'vehicle_with_driver',
  vehicle_with_driver: 'vehicle_with_driver',
  guide_activities: 'guide_activities',
  airport_transfer: 'airport_transfer',
};

export const CANONICAL_TO_UI_SERVICE = {
  blue_cruise: 'blue_cruise',
  full_turkey_package: 'full_package',
  hotel_reservation: 'hotel_only',
  vehicle_with_driver: 'vehicle_driver',
  guide_activities: 'guide_activities',
  airport_transfer: 'airport_transfer',
};

export const SERVICE_DISPLAY_NAMES = {
  blue_cruise: 'Blue Cruise Charter',
  full_package: 'Full Turkey Tour Package',
  full_turkey_package: 'Full Turkey Tour Package',
  hotel_only: 'Hotel Reservation',
  hotel_reservation: 'Hotel Reservation',
  vehicle_driver: 'Vehicle with Private Driver',
  vehicle_with_driver: 'Vehicle with Private Driver',
  guide_activities: 'Guide & Activities',
  airport_transfer: 'Airport Transfer',
};

export const QUOTE_REQUEST_STATUS_META = {
  draft: { label: 'Draft', bg: '#F1F5F9', color: '#475569' },
  submitted: { label: 'Submitted', bg: '#EFF6FF', color: '#1D4ED8' },
  under_review: { label: 'Under Review', bg: '#FEF3C7', color: '#B45309' },
  partner_assigned: { label: 'Partner Assigned', bg: '#F3E8FF', color: '#7E22CE' },
  waiting_for_offers: { label: 'Waiting for Offers', bg: '#FEF9C3', color: '#A16207' },
  offers_ready: { label: 'Offers Ready', bg: '#DCFCE7', color: '#15803D' },
  customer_selected: { label: 'Offer Selected', bg: '#CCFBF1', color: '#0F766E' },
  booking_handoff: { label: 'Booking Handoff', bg: '#E0E7FF', color: '#4338CA' },
  closed: { label: 'Closed', bg: '#E2E8F0', color: '#334155' },
  cancelled: { label: 'Cancelled', bg: '#FEE2E2', color: '#B91C1C' },
  matching: { label: 'Matching Partners', bg: '#F3E8FF', color: '#7E22CE' },
  quoted: { label: 'Offers Ready', bg: '#DCFCE7', color: '#15803D' },
  accepted: { label: 'Accepted', bg: '#CCFBF1', color: '#0F766E' },
  completed: { label: 'Completed', bg: '#E2E8F0', color: '#334155' },
};

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function extractServiceRequirements(svcCode, data = {}, common = {}) {
  const requirements = {};

  if (svcCode === 'blue_cruise') {
    requirements.charterType = data.charterType;
    requirements.customCabin = data.customCabin;
    requirements.routePref = data.routePref;
    requirements.days = data.days;
    requirements.nights = data.nights;
  } else if (svcCode === 'full_package') {
    requirements.packageTier = data.packageTier;
    requirements.pace = data.pace;
    requirements.accommodationClass = data.accommodationClass;
  } else if (svcCode === 'hotel_only') {
    requirements.city = data.city;
    requirements.country = data.country;
    requirements.checkInDate = data.checkInDate || common.overallStartDate || '';
    requirements.checkOutDate = data.checkOutDate || common.overallEndDate || '';
    requirements.roomType = data.roomType;
    requirements.roomCount = data.roomCount;
    requirements.bedPreference = data.bedPreference;
    requirements.hotelCategory = data.hotelCategory;
    requirements.accommodationType = data.accommodationType;
    requirements.boardBasis = data.boardBasis;
    requirements.hotelArea = data.hotelArea;
    requirements.hotelNamePreference = data.hotelNamePreference;
    requirements.dateFlexibility = data.dateFlexibility;
    requirements.specialOccasion = data.specialOccasion;
    requirements.accessibilityNeeds = data.accessibilityNeeds;
    requirements.dietaryPreference = data.dietaryPreference;
    requirements.preferences = data.preferences;
  } else if (svcCode === 'vehicle_driver') {
    requirements.vehicleType = data.vehicleType;
    requirements.pickupLocation = data.pickupLocation;
    requirements.dropoffLocation = data.dropoffLocation;
    requirements.durationHours = data.durationHours;
    requirements.pickupTime = data.pickupTime;
    requirements.luggageCount = data.luggageCount;
    requirements.passengerCount = data.passengerCount;
  } else if (svcCode === 'guide_activities') {
    requirements.city = data.city;
    requirements.language = data.language;
    requirements.isLicensedOnly = data.isLicensedOnly;
    requirements.activities = data.activities;
    requirements.groupSize = data.groupSize;
  } else if (svcCode === 'airport_transfer') {
    requirements.airportName = data.airportName;
    requirements.transferDirection = data.transferDirection;
    requirements.flightNumber = data.flightNumber;
    requirements.hotelAddress = data.hotelAddress;
    requirements.vehicleSize = data.vehicleSize;
    requirements.transferTime = data.transferTime;
    requirements.passengerCount = data.passengerCount;
    requirements.luggageCount = data.luggageCount;
  }

  return requirements;
}

export function getResolvedStartDate(common = {}, serviceData = {}) {
  return (
    common.overallStartDate ||
    serviceData.hotel_only?.checkInDate ||
    serviceData.blue_cruise?.startDate ||
    serviceData.full_package?.startDate ||
    serviceData.vehicle_driver?.serviceDate ||
    serviceData.guide_activities?.serviceDate ||
    serviceData.airport_transfer?.transferDate ||
    ''
  );
}

/**
 * Builds a B2-compatible payload using canonical backend service types.
 * When `preserveLegacySingleType` is true (single-service legacy pages),
 * keeps `singleServiceCode` as `serviceType` for backward compatibility.
 */
export function buildQuoteRequestPayload({
  common,
  selectedServices,
  serviceData,
  draftMeta = null,
  singleServiceCode = null,
  isDraft = false,
  isPatch = false,
  idempotencyKey = null,
}) {
  const activeServices = singleServiceCode ? [singleServiceCode] : selectedServices;
  const existingIds = draftMeta?.existingServiceIds || {};
  const defaultPax = Math.max(1, (Number(common.adultsCount) || 1) + (Number(common.childrenCount) || 0));

  const servicesPayload = activeServices.map((svcCode) => {
    const data = serviceData[svcCode] || {};
    const requirements = extractServiceRequirements(svcCode, data, common);
    const serviceType = singleServiceCode
      ? svcCode
      : UI_TO_CANONICAL_SERVICE[svcCode] || svcCode;

    const startDate =
      data.startDate ||
      data.checkInDate ||
      data.serviceDate ||
      data.transferDate ||
      common.overallStartDate ||
      null;
    const endDate = data.endDate || data.checkOutDate || common.overallEndDate || null;

    const entry = {
      serviceType,
      startDate,
      endDate,
      durationDays: data.days || common.totalDays || null,
      destinationCity:
        data.city ||
        common.destinations?.[0]?.cityName ||
        common.destinations?.[0]?.city ||
        null,
      passengerCount: Number(data.passengerCount || data.groupSize || defaultPax),
      requirements,
      serviceData: requirements,
      notes: data.specialRequests || common.specialRequirements || null,
      specialRequests: data.specialRequests || common.specialRequirements || '',
    };

    if (isPatch && existingIds[svcCode]) {
      entry.id = existingIds[svcCode];
    }

    return entry;
  });

  const effectiveDestinations =
    singleServiceCode === 'hotel_only' && serviceData.hotel_only?.city
      ? [
          {
            cityName: serviceData.hotel_only.city,
            country: serviceData.hotel_only.country || 'Türkiye',
            placeId: serviceData.hotel_only.placeId || null,
          },
        ]
      : common.destinations || [];

  const resolvedStartDate = getResolvedStartDate(common, serviceData) || null;

  const payload = {
    title: common.title || null,
    startDate: resolvedStartDate,
    endDate: common.overallEndDate || null,
    overallStartDate: resolvedStartDate,
    overallEndDate: common.overallEndDate || null,
    totalDays: common.totalDays ? Number(common.totalDays) : null,
    adultsCount: Number(common.adultsCount) || 1,
    childrenCount: Number(common.childrenCount) || 0,
    childrenAges: Array.isArray(common.childrenAges) ? common.childrenAges : [],
    preferredCurrency: common.preferredCurrency || 'EUR',
    estimatedBudget: common.estimatedBudget ? Number(common.estimatedBudget) : null,
    budgetCurrency: common.preferredCurrency || 'EUR',
    specialRequirements: common.specialRequirements || '',
    contactName: common.contactName?.trim() || (isDraft ? null : ''),
    contactEmail: common.contactEmail?.trim() || (isDraft ? null : ''),
    contactPhone: common.contactPhone?.trim() || null,
    destinations: effectiveDestinations
      .filter((d) => d.cityName || d.city)
      .map((d, idx) => ({
        city: d.cityName || d.city,
        cityName: d.cityName || d.city,
        country: d.country || 'Türkiye',
        placeId: d.placeId || null,
        orderIndex: idx,
      })),
    services: servicesPayload,
  };

  if (isPatch) {
    if (Array.isArray(draftMeta?.removedServiceIds) && draftMeta.removedServiceIds.length > 0) {
      payload.removeServiceIds = draftMeta.removedServiceIds;
    }
    return payload;
  }

  if (idempotencyKey) {
    payload.idempotencyKey = idempotencyKey;
  }

  return payload;
}

/**
 * Client-side validation aligned with B2 backend rules, returning both
 * master errors and per-service errors for clear inline feedback.
 */
export function validateMultiServiceForSubmit({ common, selectedServices, serviceData }) {
  const globalErrors = [];
  const serviceErrors = {};

  const addServiceError = (svcCode, msg) => {
    if (!serviceErrors[svcCode]) serviceErrors[svcCode] = [];
    serviceErrors[svcCode].push(msg);
  };

  if (!Array.isArray(selectedServices) || selectedServices.length === 0) {
    globalErrors.push('Please select at least one travel service.');
  }

  if (!common.contactName?.trim()) {
    globalErrors.push('Please enter your full name.');
  }
  if (!common.contactEmail?.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(common.contactEmail.trim())) {
    globalErrors.push('Please provide a valid email address so agencies can send you quotes.');
  }

  const adultsCount = Number(common.adultsCount);
  if (Number.isNaN(adultsCount) || adultsCount < 1) {
    globalErrors.push('At least 1 adult traveller is required.');
  }

  const childrenCount = Number(common.childrenCount) || 0;
  if (childrenCount < 0) {
    globalErrors.push('Children count cannot be negative.');
  }
  if (
    childrenCount > 0 &&
    (!Array.isArray(common.childrenAges) || common.childrenAges.length !== childrenCount)
  ) {
    globalErrors.push('Please specify the age for each child.');
  }

  const resolvedStartDate = getResolvedStartDate(common, serviceData);
  if (!resolvedStartDate) {
    globalErrors.push('Please specify an arrival or start date for your travel.');
  }

  if (
    common.overallStartDate &&
    common.overallEndDate &&
    DATE_REGEX.test(common.overallStartDate) &&
    DATE_REGEX.test(common.overallEndDate) &&
    common.overallEndDate < common.overallStartDate
  ) {
    globalErrors.push('Overall departure date cannot be before arrival date.');
  }

  for (const svcCode of selectedServices || []) {
    const data = serviceData[svcCode] || {};
    const sStart = data.startDate || data.checkInDate || data.serviceDate || data.transferDate || '';
    const sEnd = data.endDate || data.checkOutDate || '';

    if (sStart && sEnd && DATE_REGEX.test(sStart) && DATE_REGEX.test(sEnd) && sEnd < sStart) {
      addServiceError(svcCode, 'End date cannot be before start date.');
    }

    if (
      common.overallStartDate &&
      common.overallEndDate &&
      DATE_REGEX.test(common.overallStartDate) &&
      DATE_REGEX.test(common.overallEndDate)
    ) {
      if (sStart && DATE_REGEX.test(sStart) && sStart < common.overallStartDate) {
        addServiceError(svcCode, 'Service start date cannot precede overall arrival date.');
      }
      if (sEnd && DATE_REGEX.test(sEnd) && sEnd > common.overallEndDate) {
        addServiceError(svcCode, 'Service end date cannot exceed overall departure date.');
      }
    }

    if (svcCode === 'hotel_only') {
      const hasCity =
        Boolean(data.city?.trim()) ||
        (Array.isArray(common.destinations) && common.destinations.some((d) => d.cityName || d.city));
      if (!hasCity) {
        addServiceError(svcCode, 'Hotel reservation requires a destination city.');
      }
    }

    if (svcCode === 'airport_transfer') {
      if (!data.airportName?.trim()) {
        addServiceError(svcCode, 'Airport transfer requires an airport selection.');
      }
    }

    if (svcCode === 'vehicle_driver') {
      const pax = Number(data.passengerCount ?? (adultsCount || 1) + childrenCount);
      if (Number.isNaN(pax) || pax < 1) {
        addServiceError(svcCode, 'Passenger count must be at least 1.');
      }
    }
  }

  const hasServiceErrors = Object.keys(serviceErrors).length > 0;
  return {
    isValid: globalErrors.length === 0 && !hasServiceErrors,
    globalErrors,
    serviceErrors,
  };
}

/**
 * Hydrates BookingRequestContext state from a backend QuoteRequest record.
 */
export function hydrateFromServerQuoteRequest(serverQr, defaultCommon, defaultServices) {
  if (!serverQr) return null;

  const destinations =
    Array.isArray(serverQr.destinations) && serverQr.destinations.length > 0
      ? serverQr.destinations.map((d, idx) => ({
          cityName: d.city || d.cityName || 'Istanbul',
          country: d.country || 'Türkiye',
          placeId: d.placeId || null,
          orderIndex: Number.isInteger(d.orderIndex) ? d.orderIndex : idx,
        }))
      : defaultCommon.destinations;

  const common = {
    ...defaultCommon,
    title: serverQr.title || '',
    destinations,
    overallStartDate: serverQr.overallStartDate || '',
    overallEndDate: serverQr.overallEndDate || '',
    totalDays: serverQr.totalDays || defaultCommon.totalDays,
    adultsCount: serverQr.adultsCount ?? defaultCommon.adultsCount,
    childrenCount: serverQr.childrenCount ?? 0,
    childrenAges: Array.isArray(serverQr.childrenAges) ? serverQr.childrenAges : [],
    preferredCurrency: serverQr.preferredCurrency || 'EUR',
    estimatedBudget: serverQr.estimatedBudget ?? '',
    budgetCurrency: serverQr.budgetCurrency || serverQr.preferredCurrency || 'EUR',
    specialRequirements: serverQr.specialRequirements || '',
    contactName: serverQr.contactName || '',
    contactEmail: serverQr.contactEmail || '',
    contactPhone: serverQr.contactPhone || '',
  };

  const selectedServices = [];
  const nextServiceData = { ...defaultServices };
  const existingServiceIds = {};

  for (const srv of serverQr.services || []) {
    const uiCode = CANONICAL_TO_UI_SERVICE[srv.serviceType] || srv.serviceType;
    if (!selectedServices.includes(uiCode)) {
      selectedServices.push(uiCode);
    }
    if (srv.id) {
      existingServiceIds[uiCode] = srv.id;
    }
    const sData = srv.serviceData && typeof srv.serviceData === 'object' ? srv.serviceData : {};
    nextServiceData[uiCode] = {
      ...(defaultServices[uiCode] || {}),
      ...sData,
      ...(srv.startDate
        ? uiCode === 'hotel_only'
          ? { checkInDate: srv.startDate }
          : uiCode === 'vehicle_driver' || uiCode === 'guide_activities'
            ? { serviceDate: srv.startDate }
            : uiCode === 'airport_transfer'
              ? { transferDate: srv.startDate }
              : { startDate: srv.startDate }
        : {}),
      ...(srv.endDate
        ? uiCode === 'hotel_only'
          ? { checkOutDate: srv.endDate }
          : { endDate: srv.endDate }
        : {}),
      ...(srv.destinationCity && (uiCode === 'hotel_only' || uiCode === 'guide_activities')
        ? { city: srv.destinationCity }
        : {}),
      ...(srv.specialRequests ? { specialRequests: srv.specialRequests } : {}),
    };
  }

  return {
    common,
    selectedServices: selectedServices.length > 0 ? selectedServices : ['full_package'],
    serviceData: nextServiceData,
    draftMeta: {
      id: serverQr.id,
      referenceNo: serverQr.referenceNo,
      status: serverQr.status,
      existingServiceIds,
      removedServiceIds: [],
    },
  };
}
