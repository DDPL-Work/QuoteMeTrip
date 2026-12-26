import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useI18n } from '@troublefree/i18n';
import { useTrip } from '../features/trip/useTrip.js';
import { useAuth } from '../features/auth/auth-context.js';
import { useOptionalBookingRequest } from '../features/booking/BookingRequestContext.jsx';
import { travelRequestApi, travellerApi } from '../lib/api.js';
import { parseSearchParams, scopeToLabel } from '../features/trip/search-trip-mapping.js';
import { RoutePlanner } from '../components/RoutePlanner.jsx';
import { RouteSummaryCard } from '../components/RouteSummaryCard.jsx';
import { TravelRequestForm } from '../components/TravelRequestForm.jsx';
import { DayPlanner } from '../components/DayPlanner.jsx';
import { RequestReview } from '../components/RequestReview.jsx';
import { WeatherCard } from '../components/WeatherCard.jsx';
import {
  FiMapPin,
  FiCalendar,
  FiClock,
  FiUsers,
  FiTag,
  FiCheckCircle,
  FiArrowRight,
  FiCheck,
  FiCompass,
} from 'react-icons/fi';

import { MotionPage } from '../components/motion/MotionPage.jsx';
import { toast } from '../components/feedback/ToastProvider.jsx';

/**
 * PlanTripPage (Phase 4 — Route-First Master Planning Engine)
 *
 * Flow:
 * 1. Step 1: Design & Calculate Route
 * 2. Step 2: Trip Details & Preferences
 * 3. Step 3: Day-by-Day Itinerary Planning
 * 4. Step 4: Final Review & Submission
 */
export function PlanTripPage() {
  const { t } = useI18n();
  const trip = useTrip();
  const { user } = useAuth();
  const bookingCtx = useOptionalBookingRequest();
  const navigate = useNavigate();
  const location = useLocation();

  const [activeStep, setActiveStep] = useState(1);
  const [notice, setNoticeState] = useState(null);
  const [errorNotice, setErrorNoticeState] = useState(null);
  const [profile, setProfile] = useState(null);
  const [requestDraftId, setRequestDraftId] = useState(null);

  const setNotice = (msg) => {
    setNoticeState(msg);
    if (msg) toast.success(msg);
  };

  const setErrorNotice = (msg) => {
    setErrorNoticeState(msg);
    if (msg) toast.error(msg);
  };

  // Parse & validate URL search params from Public Homepage search
  const initialSearchState = useMemo(() => {
    return parseSearchParams(location.search);
  }, [location.search]);

  const hasSearchQuery = Boolean(location.search && location.search !== '?');
  const bookingCommon = bookingCtx?.common;
  const bookingCountry = bookingCommon?.destinationCountry || bookingCommon?.destinations?.[0]?.country;

  const [requestForm, setRequestForm] = useState(() => ({
    destinationCountry:
      (hasSearchQuery ? initialSearchState.country : bookingCountry) || initialSearchState.country,
    travelStartDate:
      (hasSearchQuery ? initialSearchState.startDate : bookingCommon?.overallStartDate) ||
      initialSearchState.startDate,
    travelEndDate:
      (hasSearchQuery ? initialSearchState.travelEndDate : bookingCommon?.overallEndDate) ||
      initialSearchState.travelEndDate,
    chosenDuration:
      (hasSearchQuery ? initialSearchState.days : bookingCommon?.totalDays) ||
      initialSearchState.days,
    numberOfTravellers:
      (hasSearchQuery ? initialSearchState.travellers : bookingCommon?.adultsCount) ||
      initialSearchState.travellers,
    luggageCount: Math.max(
      1,
      (hasSearchQuery ? initialSearchState.travellers : bookingCommon?.adultsCount) ||
        initialSearchState.travellers,
    ),
    accommodationType: initialSearchState.accommodationType || '4_star',
    hotelRequired: initialSearchState.hotelRequired,
    guideRequired: initialSearchState.guideRequired,
    driverRequired: initialSearchState.driverRequired,
    packageType: initialSearchState.scope,
    cruiseDuration: initialSearchState.cruiseDuration,
    isFlexibleDates: initialSearchState.flexible,
    suggestRoute: initialSearchState.suggest,
    specialRequests:
      initialSearchState.specialRequests ||
      (!hasSearchQuery ? bookingCommon?.specialRequirements : '') ||
      '',
  }));

  const appliedSearchRef = useRef('');
  const lastBookingSyncRef = useRef('');
  const hydratedBookingStopsRef = useRef(false);

  // Hydrate TripContext stops from BookingRequestContext destinations when arriving from /book/* forms
  useEffect(() => {
    if (hydratedBookingStopsRef.current) return;
    const bookingDests = bookingCommon?.destinations;
    if (Array.isArray(bookingDests) && bookingDests.length > 0 && (!trip.stops || trip.stops.length === 0)) {
      hydratedBookingStopsRef.current = true;
      bookingDests.forEach((d, idx) => {
        if (!d?.cityName || !trip.addStop) return;
        const stopType = idx === 0 ? 'start' : idx === bookingDests.length - 1 ? 'final' : 'intermediate';
        trip.addStop({
          name: d.cityName,
          placeId: d.placeId || null,
          latitude: d.latitude ?? null,
          longitude: d.longitude ?? null,
          country: d.country || bookingCountry || 'Türkiye',
          type: stopType,
        });
      });
    }
  }, [bookingCommon?.destinations, bookingCountry, trip]);

  // Synchronize search params (or shared BookingRequestContext) to TripContext and form state
  useEffect(() => {
    if (appliedSearchRef.current === location.search) return;
    appliedSearchRef.current = location.search;

    const effectiveCountry = hasSearchQuery
      ? initialSearchState.country
      : bookingCountry || initialSearchState.country;
    const effectiveDays = hasSearchQuery
      ? initialSearchState.days
      : bookingCommon?.totalDays || initialSearchState.days;

    if (effectiveCountry && trip.setDestinationCountry) {
      trip.setDestinationCountry(effectiveCountry);
    }
    if (initialSearchState.suggest !== undefined && trip.setSuggestRoute) {
      trip.setSuggestRoute(initialSearchState.suggest);
    }
    if (initialSearchState.flexible !== undefined && trip.setIsFlexibleDates) {
      trip.setIsFlexibleDates(initialSearchState.flexible);
    }
    if (initialSearchState.scope && trip.setPackageScope) {
      trip.setPackageScope(initialSearchState.scope);
    }
    if (effectiveDays && trip.setOverriddenDays) {
      trip.setOverriddenDays(effectiveDays);
    }

    if (hasSearchQuery) {
      setRequestForm((prev) => ({
        ...prev,
        destinationCountry: initialSearchState.country || prev.destinationCountry,
        travelStartDate: initialSearchState.startDate || prev.travelStartDate,
        travelEndDate: initialSearchState.travelEndDate || prev.travelEndDate,
        chosenDuration: initialSearchState.days || prev.chosenDuration,
        numberOfTravellers: initialSearchState.travellers || prev.numberOfTravellers,
        luggageCount: Math.max(1, initialSearchState.travellers || prev.numberOfTravellers),
        packageType: initialSearchState.scope || prev.packageType,
        cruiseDuration: initialSearchState.cruiseDuration || prev.cruiseDuration,
        isFlexibleDates: initialSearchState.flexible !== undefined ? initialSearchState.flexible : prev.isFlexibleDates,
        suggestRoute: initialSearchState.suggest !== undefined ? initialSearchState.suggest : prev.suggestRoute,
        specialRequests: initialSearchState.specialRequests || prev.specialRequests,
      }));
    }
  }, [initialSearchState, location.search, hasSearchQuery, bookingCountry, bookingCommon?.totalDays, trip]);

  // Keep BookingRequestContext synchronized with PlanTripPage form & stops
  useEffect(() => {
    if (!bookingCtx?.syncFromPlanTrip) return;
    const payload = {
      destinationCountry: requestForm.destinationCountry,
      startDate: requestForm.travelStartDate || '',
      endDate: requestForm.travelEndDate || '',
      daysCount: requestForm.chosenDuration,
      travellers: requestForm.numberOfTravellers,
      stops: trip.stops?.length ? trip.stops : undefined,
    };
    const key = JSON.stringify(payload);
    if (lastBookingSyncRef.current === key) return;
    lastBookingSyncRef.current = key;
    bookingCtx.syncFromPlanTrip(payload);
  }, [
    bookingCtx,
    requestForm.destinationCountry,
    requestForm.travelStartDate,
    requestForm.travelEndDate,
    requestForm.chosenDuration,
    requestForm.numberOfTravellers,
    trip.stops,
  ]);

  const [days, setDays] = useState([]);

  // Fetch traveller profile info on mount for autofill
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await travellerApi.me();
        if (active && res.user) {
          setProfile(res.user);
        }
      } catch {
        // Fallback to auth user
        if (active && user) setProfile(user);
      }
    })();
    return () => {
      active = false;
    };
  }, [user]);

  // Step 1: Calculate Route
  async function handleCalculateRoute() {
    setErrorNotice(null);
    try {
      await trip.calculateRoute();
    } catch (e) {
      setErrorNotice(e?.message ?? 'Route calculation failed.');
    }
  }

  // Step 2: Save Route & Create/Update Request Draft
  async function handleSaveTripDetails(formData) {
    setErrorNotice(null);
    setNotice(null);
    trip.setRequestLoading(true);
    try {
      let routeId = trip.currentRoute?.id;
      if (!routeId) {
        const savedRoute = await trip.saveRoute({});
        routeId = savedRoute.route?.id ?? savedRoute.id;
      }

      const payload = {
        routeId,
        ...formData,
        numberOfTravellers: Number(formData.numberOfTravellers),
        luggageCount: Number(formData.luggageCount),
      };

      let req;
      if (!requestDraftId) {
        const created = await travelRequestApi.create(payload);
        req = created.request ?? created;
        setRequestDraftId(req.id);
        trip.setRequestDraft(req);
      } else {
        const updated = await travelRequestApi.update(requestDraftId, payload);
        req = updated.request ?? updated;
        trip.setRequestDraft(req);
      }

      setRequestForm(formData);
      setDays(req.days ?? []);
      setActiveStep(3);
    } catch (e) {
      setErrorNotice(e?.message ?? 'Failed to save travel details.');
    } finally {
      trip.setRequestLoading(false);
    }
  }

  // Step 3 Day Operations
  async function handleAddDay(dayInput) {
    if (!requestDraftId) return;
    try {
      const created = await travelRequestApi.addDay(requestDraftId, dayInput);
      const newDay = created.day ?? created;
      setDays((prev) => [...prev, newDay]);
    } catch (e) {
      setErrorNotice(e?.message ?? 'Failed to add day.');
    }
  }

  async function handleUpdateDay(dayId, dayInput) {
    if (!requestDraftId) return;
    try {
      const updated = await travelRequestApi.updateDay(requestDraftId, dayId, dayInput);
      const d = updated.day ?? updated;
      setDays((prev) => prev.map((x) => (x.id === dayId || x.dayNumber === dayId ? d : x)));
    } catch (e) {
      setErrorNotice(e?.message ?? 'Failed to update day.');
    }
  }

  async function handleDeleteDay(dayId) {
    if (!requestDraftId) return;
    try {
      await travelRequestApi.deleteDay(requestDraftId, dayId);
      setDays((prev) => prev.filter((x) => x.id !== dayId && x.dayNumber !== dayId));
    } catch (e) {
      setErrorNotice(e?.message ?? 'Failed to delete day.');
    }
  }

  // Step 4: Final Submission
  async function handleSubmitRequest() {
    if (!requestDraftId) return;
    setErrorNotice(null);
    trip.setRequestLoading(true);
    try {
      const result = await travelRequestApi.submit(requestDraftId);
      const req = result.request ?? result;
      trip.setRequestDraft(req);
      trip.setSubmissionState('submitted');
      navigate(`/travel-requests/${req.id}`);
    } catch (e) {
      setErrorNotice(e?.message ?? 'Failed to submit request.');
    } finally {
      trip.setRequestLoading(false);
    }
  }

  // Manual Save Draft
  async function handleSaveDraft() {
    if (!requestDraftId) return;
    try {
      await travelRequestApi.update(requestDraftId, requestForm);
      setNotice('Draft saved successfully.');
    } catch (e) {
      setErrorNotice(e?.message ?? 'Failed to save draft.');
    }
  }

  return (
    <MotionPage>
      <main className="qmt-plan-page">
        {/* Compact Cinematic Journey Hero */}
        <section className="qmt-journey-hero" aria-label="Plan your journey">
          <img
            src="/images/route1.avif"
            alt=""
            aria-hidden="true"
            className="qmt-journey-hero-bg"
          />
          <div className="qmt-journey-hero-scrim" aria-hidden="true" />
          <div className="qmt-journey-hero-content">
            <div style={{ minWidth: 0, flex: '1 1 320px' }}>
              <span className="qmt-journey-eyebrow">
                <FiCompass size={12} /> Plan Your Journey
              </span>
              <h1 className="qmt-journey-title">
                {t('planTrip.title', 'Plan Your Next Adventure')}
              </h1>
              <p className="qmt-journey-desc">
                Design your route, add scenic stops, and get tailored offers from verified local travel agencies — all in one guided workspace.
              </p>
            </div>

            <div className="qmt-journey-progress-pill" aria-live="polite">
              <div style={{ fontSize: '0.68rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: '#FFDFB8' }}>
                Step {activeStep} of 4
              </div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#FFFFFF', lineHeight: 1.15 }}>
                {activeStep * 25}%
              </div>
              <div style={{ height: '5px', borderRadius: '999px', background: 'rgba(255,255,255,0.22)', marginTop: '6px', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${activeStep * 25}%`,
                    background: 'linear-gradient(90deg, #FF9A36 0%, #FC7C00 100%)',
                    borderRadius: '999px',
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Connected 4-Step Journey Progress Stepper */}
        <nav className="qmt-journey-stepper" aria-label="Trip planning steps">
          {[
            { num: 1, title: t('planTrip.step1', 'Route') },
            { num: 2, title: t('planTrip.step2', 'Details') },
            { num: 3, title: t('planTrip.step3', 'Day Plan') },
            { num: 4, title: t('planTrip.step4', 'Review') },
          ].map((s, idx, arr) => {
            const isActive = activeStep === s.num;
            const isCompleted = activeStep > s.num;
            const isLast = idx === arr.length - 1;
            return (
              <button
                key={s.num}
                type="button"
                className={`qmt-js-btn ${isActive ? 'is-active' : ''} ${isCompleted ? 'is-done is-clickable' : ''}`}
                onClick={() => isCompleted && setActiveStep(s.num)}
                disabled={!isCompleted && !isActive}
                aria-current={isActive ? 'step' : undefined}
              >
                <div className="qmt-js-track">
                  <span className="qmt-js-circle">
                    {isCompleted ? <FiCheck size={15} strokeWidth={3} /> : s.num}
                  </span>
                  {!isLast && <span className={`qmt-js-line ${isCompleted ? 'is-done' : ''}`} aria-hidden="true" />}
                </div>
                <span className="qmt-js-label">{s.title}</span>
              </button>
            );
          })}
        </nav>

        {/* Search Preferences Summary Strip */}
        {Boolean(
          initialSearchState.country ||
            initialSearchState.startDate ||
            initialSearchState.days ||
            bookingCommon?.overallStartDate ||
            bookingCountry,
        ) && (
          <div data-testid="search-preferences-strip" className="qmt-prefill-strip">
            <span
              style={{
                fontWeight: 800,
                color: '#0C4E28',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
              }}
            >
              <FiCheckCircle size={15} /> {t('planTrip.searchPrefApplied', 'Search Prefilled:')}
            </span>
            {(requestForm.packageType || initialSearchState.scope) && (
              <span className="qmt-prefill-chip is-primary">
                <FiTag size={12} /> {scopeToLabel(requestForm.packageType || initialSearchState.scope)}
              </span>
            )}
            {(requestForm.destinationCountry || initialSearchState.country) && (
              <span className="qmt-prefill-chip">
                <FiMapPin size={13} color="#0C4E28" /> {requestForm.destinationCountry || initialSearchState.country}
              </span>
            )}
            {(requestForm.travelStartDate || initialSearchState.startDate) && (
              <span className="qmt-prefill-chip">
                <FiCalendar size={13} color="#0C4E28" /> {requestForm.travelStartDate || initialSearchState.startDate}
                {requestForm.isFlexibleDates || initialSearchState.flexible
                  ? ` (${t('planTrip.flexible', '±3 days flexible')})`
                  : ''}
              </span>
            )}
            {(requestForm.chosenDuration || initialSearchState.days) && (
              <span className="qmt-prefill-chip">
                <FiClock size={13} color="#0C4E28" /> {requestForm.chosenDuration || initialSearchState.days}{' '}
                {t('planTrip.days', 'Days')}
              </span>
            )}
            {(requestForm.numberOfTravellers || initialSearchState.travellers) && (
              <span className="qmt-prefill-chip">
                <FiUsers size={13} color="#0C4E28" /> {requestForm.numberOfTravellers || initialSearchState.travellers}{' '}
                {t('planTrip.travellers', 'Travellers')}
              </span>
            )}
            {initialSearchState.suggest && (
              <span
                className="qmt-prefill-chip"
                style={{ background: '#FFF3E0', color: '#E06D00', borderColor: '#FFD6A5' }}
              >
                {t('planTrip.agencySuggestRoute', 'Agencies Suggest Route')}
              </span>
            )}
          </div>
        )}

        {/* Global Alerts */}
        {(trip.apiError || errorNotice) && (
          <div
            role="alert"
            style={{
              background: '#FCE8E6',
              color: '#D93025',
              padding: '12px 16px',
              borderRadius: '10px',
              marginBottom: '16px',
              fontSize: '14px',
              fontWeight: '500',
            }}
          >
            {trip.apiError || errorNotice}
          </div>
        )}
        {notice && (
          <div
            role="status"
            style={{
              background: '#E5F2EA',
              color: '#0C4E28',
              padding: '12px 16px',
              borderRadius: '10px',
              marginBottom: '16px',
              fontSize: '14px',
              fontWeight: '600',
            }}
          >
            {notice}
          </div>
        )}

        {/* STEP 1: Route Planner */}
        {activeStep === 1 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
            {requestForm.suggestRoute && (
              <div
                data-testid="suggest-route-banner"
                style={{
                  padding: '14px 18px',
                  background: '#FFF9E6',
                  border: '1px solid #FFE082',
                  borderRadius: '12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '12px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <span style={{ fontSize: '20px' }}>🧭</span>
                  <div>
                    <div style={{ fontWeight: '700', color: '#8D6E63', fontSize: '13.5px' }}>
                      {t('planTrip.agencySuggestRouteTitle', 'Letting agencies suggest the route')}
                    </div>
                    <div style={{ fontSize: '13px', color: '#5D4037' }}>
                      {t(
                        'planTrip.agencySuggestRouteDesc',
                        'You can customize stops on the map below, or jump directly to Trip Details & Services.'
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveStep(2)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '8px 16px',
                    background: '#0C4E28',
                    color: '#FFFFFF',
                    border: 'none',
                    borderRadius: '8px',
                    fontWeight: '700',
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                >
                  {t('planTrip.skipToStep2', 'Skip to Trip Details (Step 2)')} <FiArrowRight size={14} />
                </button>
              </div>
            )}
            <RoutePlanner
              stops={trip.stops}
              travelMode={trip.travelMode}
              onSelectTravelMode={trip.setTravelMode}
              onAddStop={trip.addStop}
              onRemoveStop={trip.removeStop}
              onReorderStops={trip.reorderStops}
              onCalculate={handleCalculateRoute}
              onAdvanceStep={() => setActiveStep(2)}
              onClearRoute={trip.clearRoute}
              calculationStatus={trip.calculationStatus}
              isStale={trip.isStale}
              apiError={trip.apiError}
              currentRoute={trip.currentRoute}
              recommendedDays={trip.recommendedDays}
            />
            {trip.stops && trip.stops.length > 0 && (
              <WeatherCard
                stops={trip.stops}
                date={requestForm.travelStartDate}
                title="Destination Weather Preview"
              />
            )}
          </div>
        )}

        {/* STEP 2: Trip Details & Services */}
        {activeStep === 2 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <RouteSummaryCard
              route={trip.currentRoute}
              recommendedDays={trip.recommendedDays}
              overriddenDays={trip.overriddenDays}
              onOverrideDays={trip.setOverriddenDays}
            />
            <WeatherCard
              stops={trip.stops}
              date={requestForm.travelStartDate}
              title="Travel Date Weather Forecast"
            />
            <TravelRequestForm
              initial={requestForm}
              onSubmit={handleSaveTripDetails}
              submitting={trip.requestLoading}
              submitButtonLabel="Continue to Day Plan →"
            />
          </div>
        )}

        {/* STEP 3: Day-by-Day Planning */}
        {activeStep === 3 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <WeatherCard
              stops={trip.stops}
              date={requestForm.travelStartDate}
              title="Itinerary Weather Overview"
              compact
            />
            <DayPlanner
              days={days}
              onAddDay={handleAddDay}
              onUpdateDay={handleUpdateDay}
              onDeleteDay={handleDeleteDay}
              targetDuration={trip.overriddenDays || requestForm.chosenDuration || initialSearchState.days || trip.recommendedDays || 7}
              stops={trip.stops}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '16px' }}>
              <button
                type="button"
                onClick={() => setActiveStep(2)}
                style={{
                  padding: '12px 20px',
                  borderRadius: '10px',
                  border: '1px solid #D5CDBF',
                  background: '#fff',
                  cursor: 'pointer',
                  fontWeight: '600',
                }}
              >
                ← Back to Details
              </button>
              <button
                type="button"
                onClick={() => setActiveStep(4)}
                style={{
                  padding: '12px 28px',
                  borderRadius: '10px',
                  border: 0,
                  background: '#FC7C00',
                  color: '#fff',
                  cursor: 'pointer',
                  fontWeight: '700',
                  fontSize: '15px',
                }}
              >
                Next: Review & Submit →
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: Final Review & Submit */}
        {activeStep === 4 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            <WeatherCard
              stops={trip.stops}
              date={requestForm.travelStartDate}
              title="Destination Forecast Summary"
            />
            <RequestReview
              route={trip.currentRoute}
              form={requestForm}
              days={days}
              profile={profile}
              onSubmit={handleSubmitRequest}
              onSaveDraft={handleSaveDraft}
              submitting={trip.requestLoading}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-start' }}>
              <button
                type="button"
                onClick={() => setActiveStep(3)}
                style={{
                  padding: '12px 20px',
                  borderRadius: '10px',
                  border: '1px solid #D5CDBF',
                  background: '#fff',
                  cursor: 'pointer',
                  fontWeight: '600',
                }}
              >
                ← Back to Day Plan
              </button>
            </div>
          </div>
        )}
      </main>
    </MotionPage>
  );
}

export default PlanTripPage;
