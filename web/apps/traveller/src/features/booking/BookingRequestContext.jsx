import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../auth/auth-context.js';
import { calculateEndDate } from '../trip/search-trip-mapping.js';
import { hydrateFromServerQuoteRequest, CANONICAL_TO_UI_SERVICE } from './quoteRequestHelpers.js';

const STORAGE_KEY = 'qmt_booking_request_v2';

const DEFAULT_DESTINATIONS = [{ cityName: 'Istanbul', country: 'Türkiye', orderIndex: 0 }];

const DEFAULT_COMMON = {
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

  // Autofill user contact details if logged in and not already filled
  useEffect(() => {
    if (user) {
      setCommon((prev) => ({
        ...prev,
        contactName: prev.contactName || user.name || '',
        contactEmail: prev.contactEmail || user.email || '',
        contactPhone: prev.contactPhone || user.phone || prev.contactPhone,
      }));
    }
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

  // Update common field with date safety invariant
  const updateCommon = useCallback((updates) => {
    setCommon((prev) => {
      const next = { ...prev, ...updates };

      // Compute totalDays if both dates provided
      if (updates.overallStartDate && updates.overallEndDate) {
        try {
          const s = new Date(updates.overallStartDate);
          const e = new Date(updates.overallEndDate);
          const diff = Math.round((e - s) / (1000 * 60 * 60 * 24)) + 1;
          if (diff >= 1) next.totalDays = diff;
        } catch {
          // ignore date error
        }
      } else if (updates.overallStartDate && updates.totalDays && !updates.overallEndDate) {
        next.overallEndDate = calculateEndDate(updates.overallStartDate, updates.totalDays);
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
          country: cityObj.country || 'Türkiye',
          orderIndex: existing.length,
          placeId: cityObj.placeId || null,
        },
      ];
      return { ...prev, destinations: nextDest };
    });
  }, []);

  // Remove a destination stop
  const removeDestination = useCallback((cityName) => {
    setCommon((prev) => {
      const existing = prev.destinations || [];
      if (existing.length <= 1) return prev; // Keep at least one
      const filtered = existing
        .filter((d) => d.cityName !== cityName)
        .map((d, idx) => ({ ...d, orderIndex: idx }));
      return { ...prev, destinations: filtered };
    });
  }, []);

  // Bidirectional synchronization with Plan Trip
  const syncFromPlanTrip = useCallback((tripState) => {
    if (!tripState) return;
    setCommon((prev) => {
      const next = { ...prev };
      if (tripState.stops && tripState.stops.length > 0) {
        next.destinations = tripState.stops.map((s, idx) => ({
          cityName: s.name,
          country: prev.destinations?.[0]?.country || 'Türkiye',
          orderIndex: idx,
          placeId: s.placeId || null,
        }));
      }
      if (tripState.startDate) next.overallStartDate = tripState.startDate;
      if (tripState.daysCount) {
        next.totalDays = tripState.daysCount;
        if (next.overallStartDate) {
          next.overallEndDate = calculateEndDate(next.overallStartDate, tripState.daysCount);
        }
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
