import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../auth/auth-context.js';
import { calculateEndDate } from '../trip/search-trip-mapping.js';
import { hydrateFromServerQuoteRequest, CANONICAL_TO_UI_SERVICE } from './quoteRequestHelpers.js';

const STORAGE_KEY = 'qmt_booking_request_v2';

function diffDaysInclusive(startStr, endStr) {
  if (!startStr || !endStr) return null;
  const s = new Date(`${startStr}T00:00:00Z`);
  const e = new Date(`${endStr}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
  return Math.round((e - s) / 86400000) + 1;
}

const DEFAULT_DESTINATIONS = [];

const DEFAULT_COMMON = {
  destinationCountry: 'Türkiye',
  destinations: DEFAULT_DESTINATIONS,
  overallStartDate: '',
  overallEndDate: '',
  totalDays: 7,
  adultsCount: 2,
  childrenCount: 0,
  childrenAges: [],
  preferredCurrency: 'EUR',
  estimatedBudget: '',
  budgetCurrency: 'EUR',
  specialRequirements: '',
  contactName: '',
  contactEmail: '',
  contactPhone: '',
};

const DEFAULT_SERVICES = {
  blue_cruise: {
    startDate: '',
    endDate: '',
    days: 4,
    nights: 3,
    charterType: 'standard_cabin',
    customCabin: '',
    routePref: 'Fethiye - Marmaris - Bodrum',
    specialRequests: '',
  },
  full_package: {
    startDate: '',
    endDate: '',
    days: 7,
    packageTier: 'first_class',
    pace: 'moderate',
    accommodationClass: '4_star',
    specialRequests: '',
  },
  hotel_only: {
    city: 'Istanbul',
    country: 'Türkiye',
    checkInDate: '',
    checkOutDate: '',
    roomType: 'double',
    roomCount: 1,
    adults: 2,
    children: 0,
    childrenAges: [],
    hotelCategory: '4_star',
    boardBasis: 'bed_and_breakfast',
    preferences: '',
    specialRequests: '',
  },
  vehicle_driver: {
    serviceDate: '',
    pickupLocation: 'Istanbul Airport / Central Hotel',
    dropoffLocation: 'City Center / Historic Peninsula',
    vehicleType: 'vip_minivan',
    durationHours: 8,
    pickupTime: '09:00',
    passengerCount: 2,
    luggageCount: 2,
    specialRequests: '',
  },
  guide_activities: {
    serviceDate: '',
    city: 'Istanbul',
    language: 'English',
    isLicensedOnly: true,
    activities: ['Historical & Archaeological'],
    groupSize: 2,
    specialRequests: '',
  },
  airport_transfer: {
    transferDate: '',
    transferTime: '12:00',
    airportName: 'Istanbul Airport (IST)',
    transferDirection: 'arrival',
    flightNumber: '',
    hotelAddress: '',
    vehicleSize: 'vip_minivan',
    passengerCount: 2,
    luggageCount: 2,
    specialRequests: '',
  },
};

const BookingRequestContext = createContext(null);

export function BookingRequestProvider({ children }) {
  const { user } = useAuth();

  // Load initial state from sessionStorage or fallback
  const [common, setCommon] = useState(() => {
    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.common) return { ...DEFAULT_COMMON, ...parsed.common };
      }
    } catch {
      // ignore json parse error
    }
    return DEFAULT_COMMON;
  });

  const [selectedServices, setSelectedServices] = useState(() => {
    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed.selectedServices) && parsed.selectedServices.length > 0) {
          return parsed.selectedServices;
        }
      }
    } catch {
      // ignore
    }
    return ['full_package'];
  });

  const [serviceData, setServiceData] = useState(() => {
    try {
      const stored = sessionStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed.serviceData) {
          return {
            ...DEFAULT_SERVICES,
            ...parsed.serviceData,
          };
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_SERVICES;
  });

  const [draftMeta, setDraftMeta] = useState({
    id: null,
    referenceNo: null,
    status: null,
    existingServiceIds: {},
    removedServiceIds: [],
  });

  // Autofill user contact details if logged in and not already filled.
  // Returns `prev` unchanged when no field updates to prevent infinite render
  // loops if a caller or test mock returns a new `user` object reference.
  useEffect(() => {
    if (!user) return;
    setCommon((prev) => {
      const nextName = prev.contactName || user.name || '';
      const nextEmail = prev.contactEmail || user.email || '';
      const nextPhone = prev.contactPhone || user.phone || prev.contactPhone;
      if (
        nextName === prev.contactName &&
        nextEmail === prev.contactEmail &&
        nextPhone === prev.contactPhone
      ) {
        return prev;
      }
      return {
        ...prev,
        contactName: nextName,
        contactEmail: nextEmail,
        contactPhone: nextPhone,
      };
    });
  }, [user]);

  // Persist state to sessionStorage whenever it changes
  useEffect(() => {
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ common, selectedServices, serviceData }),
      );
    } catch {
      // storage unavailable
    }
  }, [common, selectedServices, serviceData]);

  // Update common field with Start Date / End Date / Total Duration (Days) bidirectional sync
  const updateCommon = useCallback((updates) => {
    setCommon((prev) => {
      const next = { ...prev, ...updates };
      const hasStart = Object.prototype.hasOwnProperty.call(updates, 'overallStartDate');
      const hasEnd = Object.prototype.hasOwnProperty.call(updates, 'overallEndDate');
      const hasDays = Object.prototype.hasOwnProperty.call(updates, 'totalDays');

      if (hasStart && hasEnd) {
        const diff = diffDaysInclusive(next.overallStartDate, next.overallEndDate);
        if (diff && diff >= 1) next.totalDays = diff;
      } else if (hasEnd) {
        const diff = diffDaysInclusive(next.overallStartDate, next.overallEndDate);
        if (diff && diff >= 1) {
          next.totalDays = diff;
        }
      } else if (hasStart || hasDays) {
        if (next.overallStartDate && next.totalDays >= 1) {
          next.overallEndDate = calculateEndDate(next.overallStartDate, next.totalDays);
        }
      }

      // Invariant: Changing common travel dates does NOT overwrite service-specific dates
      return next;
    });
  }, []);

  // Toggle or set selected services (tracking persisted draft removals safely)
  const toggleService = useCallback(
    (serviceCode) => {
      setSelectedServices((prev) => {
        if (prev.includes(serviceCode)) {
          if (prev.length <= 1) return prev; // Keep at least one service
          const persistedId = draftMeta.existingServiceIds?.[serviceCode];
          if (persistedId) {
            setDraftMeta((m) => ({
              ...m,
              removedServiceIds: m.removedServiceIds.includes(persistedId)
                ? m.removedServiceIds
                : [...m.removedServiceIds, persistedId],
            }));
          }
          return prev.filter((s) => s !== serviceCode);
        }
        const persistedId = draftMeta.existingServiceIds?.[serviceCode];
        if (persistedId) {
          setDraftMeta((m) => ({
            ...m,
            removedServiceIds: m.removedServiceIds.filter((id) => id !== persistedId),
          }));
        }
        return [...prev, serviceCode];
      });
    },
    [draftMeta.existingServiceIds],
  );

  const loadDraftFromServer = useCallback((serverQr) => {
    const hydrated = hydrateFromServerQuoteRequest(serverQr, DEFAULT_COMMON, DEFAULT_SERVICES);
    if (!hydrated) return;
    setCommon(hydrated.common);
    setSelectedServices(hydrated.selectedServices);
    setServiceData(hydrated.serviceData);
    setDraftMeta(hydrated.draftMeta);
  }, []);

  const syncDraftMetaFromServer = useCallback((serverQr) => {
    if (!serverQr) return;
    const existingServiceIds = {};
    for (const srv of serverQr.services || []) {
      const uiCode = CANONICAL_TO_UI_SERVICE[srv.serviceType] || srv.serviceType;
      if (srv.id) existingServiceIds[uiCode] = srv.id;
    }
    setDraftMeta({
      id: serverQr.id ?? null,
      referenceNo: serverQr.referenceNo ?? null,
      status: serverQr.status ?? 'draft',
      existingServiceIds,
      removedServiceIds: [],
    });
  }, []);

  const resetDraft = useCallback(() => {
    setDraftMeta({
      id: null,
      referenceNo: null,
      status: null,
      existingServiceIds: {},
      removedServiceIds: [],
    });
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage error
    }
  }, []);

  const setServices = useCallback((services) => {
    if (Array.isArray(services) && services.length > 0) {
      setSelectedServices(services);
    }
  }, []);

  // Update specific service configuration
  const updateServiceData = useCallback((serviceCode, patch) => {
    setServiceData((prev) => ({
      ...prev,
      [serviceCode]: {
        ...(prev[serviceCode] || {}),
        ...patch,
      },
    }));
  }, []);

  // Add a destination stop
  const addDestination = useCallback((cityObj) => {
    setCommon((prev) => {
      const existing = prev.destinations || [];
      if (existing.some((d) => d.cityName.toLowerCase() === cityObj.cityName.toLowerCase())) {
        return prev;
      }
      const nextDest = [
        ...existing,
        {
          cityName: cityObj.cityName,
          country: cityObj.country || prev.destinationCountry || 'Türkiye',
          orderIndex: existing.length,
          placeId: cityObj.placeId || null,
          latitude: cityObj.latitude ?? cityObj.lat ?? null,
          longitude: cityObj.longitude ?? cityObj.lng ?? null,
        },
      ];
      return { ...prev, destinations: nextDest };
    });
  }, []);

  // Remove a destination stop
  const removeDestination = useCallback((cityName) => {
    setCommon((prev) => {
      const existing = prev.destinations || [];
      const filtered = existing
        .filter((d) => d.cityName !== cityName)
        .map((d, idx) => ({ ...d, orderIndex: idx }));
      return { ...prev, destinations: filtered };
    });
  }, []);

  // Bidirectional synchronization with Plan Trip & Home search
  const syncFromPlanTrip = useCallback((tripState) => {
    if (!tripState) return;
    const targetCountry = tripState.destinationCountry || tripState.country;
    setCommon((prev) => {
      const next = { ...prev };
      const fallbackCountry =
        targetCountry || prev.destinationCountry || prev.destinations?.[0]?.country || 'Türkiye';

      if (targetCountry) {
        next.destinationCountry = targetCountry;
      }

      if (tripState.stops && tripState.stops.length > 0) {
        next.destinations = tripState.stops.map((s, idx) => ({
          cityName: s.name,
          country: s.country || fallbackCountry,
          orderIndex: idx,
          placeId: s.placeId || null,
          latitude: s.latitude ?? s.lat ?? null,
          longitude: s.longitude ?? s.lng ?? null,
        }));
      } else if (targetCountry && prev.destinations?.length) {
        next.destinations = prev.destinations.map((d) => ({ ...d, country: targetCountry }));
      }

      if (tripState.startDate !== undefined) {
        next.overallStartDate = tripState.startDate;
      }
      if (tripState.endDate !== undefined) {
        next.overallEndDate = tripState.endDate;
      }
      if (tripState.daysCount) {
        next.totalDays = tripState.daysCount;
      }

      if (next.overallStartDate && next.overallEndDate && tripState.endDate && !tripState.daysCount) {
        const diff = diffDaysInclusive(next.overallStartDate, next.overallEndDate);
        if (diff && diff >= 1) next.totalDays = diff;
      } else if (next.overallStartDate && next.totalDays && !tripState.endDate) {
        next.overallEndDate = calculateEndDate(next.overallStartDate, next.totalDays);
      }

      if (tripState.travellers) next.adultsCount = tripState.travellers;
      return next;
    });
  }, []);

  const value = useMemo(
    () => ({
      common,
      updateCommon,
      addDestination,
      removeDestination,
      selectedServices,
      toggleService,
      setServices,
      serviceData,
      updateServiceData,
      syncFromPlanTrip,
      draftMeta,
      loadDraftFromServer,
      syncDraftMetaFromServer,
      resetDraft,
    }),
    [
      common,
      updateCommon,
      addDestination,
      removeDestination,
      selectedServices,
      toggleService,
      setServices,
      serviceData,
      updateServiceData,
      syncFromPlanTrip,
      draftMeta,
      loadDraftFromServer,
      syncDraftMetaFromServer,
      resetDraft,
    ],
  );

  return (
    <BookingRequestContext.Provider value={value}>
      {children}
    </BookingRequestContext.Provider>
  );
}

export function useBookingRequest() {
  const ctx = useContext(BookingRequestContext);
  if (!ctx) {
    throw new Error('useBookingRequest must be used within a BookingRequestProvider');
  }
  return ctx;
}

export function useOptionalBookingRequest() {
  return useContext(BookingRequestContext);
}
