import React, { lazy, Suspense, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/auth-context.js';
import { useOptionalBookingRequest } from '../../features/booking/BookingRequestContext.jsx';
import { serializeSearchToQuery } from '../../features/trip/search-trip-mapping.js';
import { HomeHero } from '../../components/home/HomeHero.jsx';
import { HeroTrustStrip } from '../../components/home/HeroTrustStrip.jsx';
import { ChunkErrorBoundary } from '../../components/ChunkErrorBoundary.jsx';
import './HomePage.css';

// Lazy-load below-the-fold homepage sections so hero paints immediately
const PopularRoutesSection = lazy(() =>
  import('../../components/home/PopularRoutesSection.jsx').then((m) => ({
    default: m.PopularRoutesSection,
  })),
);
const HowItWorksSection = lazy(() =>
  import('../../components/home/HowItWorksSection.jsx').then((m) => ({
    default: m.HowItWorksSection,
  })),
);
const TravelGuideSection = lazy(() =>
  import('../../components/home/TravelGuideSection.jsx').then((m) => ({
    default: m.TravelGuideSection,
  })),
);
const FaqSection = lazy(() =>
  import('../../components/home/FaqSection.jsx').then((m) => ({
    default: m.FaqSection,
  })),
);
const PartnerInviteModal = lazy(() =>
  import('../../components/home/PartnerInviteModal.jsx').then((m) => ({
    default: m.PartnerInviteModal,
  })),
);

/**
 * PublicHomePage Component
 * Modernized, highly maintainable composition root for the Traveller Public Homepage.
 * Composes dedicated section components with central Framer Motion & 3D tilt interactions.
 */
const SCOPE_ROUTE_MAP = {
  'blue cruise': '/book/blue-cruise',
  'full package': '/book/full-turkey',
  'full turkey package': '/book/full-turkey',
  'hotel only': '/book/hotels',
  'hotel reservation': '/book/hotels',
  'vehicle + driver': '/book/vehicle-driver',
  'vehicle with driver': '/book/vehicle-driver',
  'guide & activities': '/book/guide-activities',
  'airport transfer': '/book/airport-transfer',
  'multi-service': '/book/multi-service',
  'multi service': '/book/multi-service',
};

export function PublicHomePage() {
  const { user } = useAuth();
  const bookingCtx = useOptionalBookingRequest();
  const navigate = useNavigate();

  const [trip, setTrip] = useState({
    country: 'Türkiye',
    days: [{ date: '' }],
    daysCount: 7,
    travellers: 2,
    flexible: false,
    suggest: false,
  });
  const [scope, setScope] = useState('Blue Cruise');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Requirement B: Replace service booking modals with dedicated full-page booking navigation
  const handleSelectScope = (tabOrScope) => {
    const rawLabel = typeof tabOrScope === 'string' ? tabOrScope : tabOrScope?.label || '';
    setScope(rawLabel);

    bookingCtx?.syncFromPlanTrip?.({
      destinationCountry: trip.country,
      startDate: trip.startDate || '',
      daysCount: trip.daysCount,
      travellers: trip.travellers,
    });

    const destinationUrl =
      (typeof tabOrScope === 'object' && tabOrScope?.destinationUrl) ||
      SCOPE_ROUTE_MAP[rawLabel.toLowerCase().trim()] ||
      '/book/multi-service';

    navigate(destinationUrl);
  };

  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    setIsSubmitting(true);

    bookingCtx?.syncFromPlanTrip?.({
      destinationCountry: trip.country,
      startDate: trip.startDate || '',
      daysCount: trip.daysCount,
      travellers: trip.travellers,
    });

    const queryString = serializeSearchToQuery(trip, scope);
    const targetPath = `/plan-trip${queryString ? '?' + queryString : ''}`;

    if (user) {
      navigate(targetPath);
    } else {
      navigate(`/login?redirect=${encodeURIComponent(targetPath)}`);
    }
  };

  return (
    <div className="g">
      {/* 1. HERO SECTION & FLOATING SEARCH PANEL */}
      <HomeHero
        trip={trip}
        setTrip={setTrip}
        scope={scope}
        setScope={handleSelectScope}
        onSubmit={handleSearchSubmit}
        isSubmitting={isSubmitting}
      />

      {/* 2. TRUST SECTION */}
      <HeroTrustStrip />

      {/* 3–7. BELOW-THE-FOLD SECTIONS (lazy-loaded with chunk error recovery) */}
      <ChunkErrorBoundary compact>
        <Suspense fallback={null}>
          {/* 3. POPULAR ROUTES */}
          <PopularRoutesSection />

          {/* 4. HOW IT WORKS */}
          <HowItWorksSection />

          {/* 5. TRAVEL GUIDE & AGENCIES */}
          <TravelGuideSection />

          {/* 6. FAQ */}
          <FaqSection />

          {/* 7. PARTNER INVITATION POPUP (Homepage only, session-capped) */}
          <PartnerInviteModal user={user} />
        </Suspense>
      </ChunkErrorBoundary>
    </div>
  );
}

export default PublicHomePage;
