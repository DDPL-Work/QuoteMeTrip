// Traveller application shell (Phase 4 + Track B Public Website + Phase 1 Traveller Portal Shell).

import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom';
import { ToastProvider } from '@troublefree/ui';
import { I18nProvider } from '@troublefree/i18n';
import { AuthProvider } from './features/auth/AuthContext.jsx';
import { RequireAuth, RequireRole, PublicOnly } from './features/auth/ProtectedRoute.jsx';
import { TripProvider } from './features/trip/TripContext.jsx';
import { PublicLayout } from './layouts/PublicLayout.jsx';
import { TravellerAppLayout } from './layouts/TravellerAppLayout.jsx';
import { PublicHomePage } from './pages/public/HomePage.jsx';
import { AppPreloader } from './components/loading/AppPreloader.jsx';
import { ChunkErrorBoundary } from './components/ChunkErrorBoundary.jsx';
import { useAuth } from './features/auth/auth-context.js';
import { BookingRequestProvider } from './features/booking/BookingRequestContext.jsx';

// Lazy-loaded route chunks (keeps initial '/' bundle lean)
const LoginPage = lazy(() => import('./pages/auth.jsx').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() =>
  import('./pages/auth.jsx').then((m) => ({ default: m.RegisterPage })),
);
const DashboardPage = lazy(() =>
  import('./pages/dashboard.jsx').then((m) => ({ default: m.DashboardPage })),
);
const ProfilePage = lazy(() =>
  import('./pages/profile.jsx').then((m) => ({ default: m.ProfilePage })),
);
const PlanTripPage = lazy(() =>
  import('./pages/plan-trip.jsx').then((m) => ({ default: m.PlanTripPage })),
);
const TravelRequestsPage = lazy(() =>
  import('./pages/travel-requests.jsx').then((m) => ({ default: m.TravelRequestsPage })),
);
const TravelRequestDetailPage = lazy(() =>
  import('./pages/travel-request-detail.jsx').then((m) => ({ default: m.TravelRequestDetailPage })),
);
const TravellerBookingsPage = lazy(() =>
  import('./pages/TravellerBookingsPage.jsx').then((m) => ({ default: m.TravellerBookingsPage })),
);
const QuotationDetailPage = lazy(() =>
  import('./pages/quotation-detail.jsx').then((m) => ({ default: m.QuotationDetailPage })),
);
const QuotationComparisonPage = lazy(() =>
  import('./pages/quotation-comparison.jsx').then((m) => ({ default: m.QuotationComparisonPage })),
);
const QuoteRequestQuotationsPage = lazy(() =>
  import('./pages/quote-request-quotations.jsx').then((m) => ({
    default: m.QuoteRequestQuotationsPage,
  })),
);
const MessagesPage = lazy(() =>
  import('./pages/messages.jsx').then((m) => ({ default: m.MessagesPage })),
);
const ConversationDetailPage = lazy(() =>
  import('./pages/conversation-detail.jsx').then((m) => ({ default: m.ConversationDetailPage })),
);
const JobsPage = lazy(() => import('./pages/jobs.jsx').then((m) => ({ default: m.JobsPage })));
const JobDetailPage = lazy(() =>
  import('./pages/job-detail.jsx').then((m) => ({ default: m.JobDetailPage })),
);

const DestinationsPage = lazy(() =>
  import('./pages/public/DestinationsPage.jsx').then((m) => ({ default: m.DestinationsPage })),
);
const CountryDestinationPage = lazy(() =>
  import('./pages/public/CountryDestinationPage.jsx').then((m) => ({
    default: m.CountryDestinationPage,
  })),
);
const DestinationDetailPage = lazy(() =>
  import('./pages/public/DestinationDetailPage.jsx').then((m) => ({
    default: m.DestinationDetailPage,
  })),
);
const TravelServicesPage = lazy(() =>
  import('./pages/public/TravelServicesPage.jsx').then((m) => ({ default: m.TravelServicesPage })),
);
const TravelServiceDetailPage = lazy(() =>
  import('./pages/public/TravelServiceDetailPage.jsx').then((m) => ({
    default: m.TravelServiceDetailPage,
  })),
);
const TravelGuidePage = lazy(() =>
  import('./pages/public/TravelGuidePage.jsx').then((m) => ({ default: m.TravelGuidePage })),
);
const TravelGuideDetailPage = lazy(() =>
  import('./pages/public/TravelGuideDetailPage.jsx').then((m) => ({
    default: m.TravelGuideDetailPage,
  })),
);
const AgenciesPage = lazy(() =>
  import('./pages/public/AgenciesPage.jsx').then((m) => ({ default: m.AgenciesPage })),
);
const AgencyDetailPage = lazy(() =>
  import('./pages/public/AgencyDetailPage.jsx').then((m) => ({ default: m.AgencyDetailPage })),
);
const HowItWorksPage = lazy(() =>
  import('./pages/public/HowItWorksPage.jsx').then((m) => ({ default: m.HowItWorksPage })),
);
const AboutPage = lazy(() =>
  import('./pages/public/AboutPage.jsx').then((m) => ({ default: m.AboutPage })),
);
const ContactPage = lazy(() =>
  import('./pages/public/ContactPage.jsx').then((m) => ({ default: m.ContactPage })),
);
const PrivacyPolicyPage = lazy(() =>
  import('./pages/public/PrivacyPolicyPage.jsx').then((m) => ({ default: m.PrivacyPolicyPage })),
);
const TermsPage = lazy(() =>
  import('./pages/public/TermsPage.jsx').then((m) => ({ default: m.TermsPage })),
);
const NotFoundPage = lazy(() =>
  import('./pages/public/NotFoundPage.jsx').then((m) => ({ default: m.NotFoundPage })),
);

const BlueCruiseBookingPage = lazy(() =>
  import('./pages/book/BlueCruiseBookingPage.jsx').then((m) => ({
    default: m.BlueCruiseBookingPage,
  })),
);
const FullTurkeyBookingPage = lazy(() =>
  import('./pages/book/FullTurkeyBookingPage.jsx').then((m) => ({
    default: m.FullTurkeyBookingPage,
  })),
);
const HotelsBookingPage = lazy(() =>
  import('./pages/book/HotelsBookingPage.jsx').then((m) => ({ default: m.HotelsBookingPage })),
);
const VehicleDriverBookingPage = lazy(() =>
  import('./pages/book/VehicleDriverBookingPage.jsx').then((m) => ({
    default: m.VehicleDriverBookingPage,
  })),
);
const GuideActivitiesBookingPage = lazy(() =>
  import('./pages/book/GuideActivitiesBookingPage.jsx').then((m) => ({
    default: m.GuideActivitiesBookingPage,
  })),
);
const AirportTransferBookingPage = lazy(() =>
  import('./pages/book/AirportTransferBookingPage.jsx').then((m) => ({
    default: m.AirportTransferBookingPage,
  })),
);
const MultiServiceBookingPage = lazy(() =>
  import('./pages/book/MultiServiceBookingPage.jsx').then((m) => ({
    default: m.MultiServiceBookingPage,
  })),
);
const BookingSuccessPage = lazy(() =>
  import('./pages/book/BookingSuccessPage.jsx').then((m) => ({ default: m.BookingSuccessPage })),
);

function RouteFallback() {
  return (
    <div
      style={{
        minHeight: '45vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#0C4E28',
        fontWeight: 600,
        fontSize: '0.92rem',
      }}
      role="status"
      aria-live="polite"
    >
      Loading…
    </div>
  );
}

const PROTECTED_ROUTE_PREFIXES = [
  '/app',
  '/dashboard',
  '/profile',
  '/plan-trip',
  '/travel-requests',
  '/bookings',
  '/quotations',
  '/quote-requests',
  '/messages',
  '/jobs',
];

function AppBootstrapWrapper({ children }) {
  const { isLoading } = useAuth();
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
  const isProtectedPath = PROTECTED_ROUTE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
  return (
    <>
      {isProtectedPath && isLoading ? <AppPreloader isLoading={isLoading} /> : null}
      {children}
    </>
  );
}

function Guarded({ children }) {
  return (
    <RequireAuth>
      <RequireRole roles={['traveller']}>{children}</RequireRole>
    </RequireAuth>
  );
}

function DestinationCountryOrRedirect() {
  const { countrySlug } = useParams();
  const lower = (countrySlug || '').toLowerCase();
  if (lower === 'turkey') {
    return <CountryDestinationPage />;
  }
  const knownDestinations = [
    'istanbul',
    'cappadocia',
    'antalya',
    'pamukkale',
    'efes',
    'bodrum',
    'ephesus-izmir',
    'ephesus',
    'trabzon-rize',
  ];
  if (knownDestinations.includes(lower)) {
    const canonicalSlug = lower === 'ephesus-izmir' || lower === 'ephesus' ? 'efes' : lower;
    return <Navigate to={`/destinations/turkey/${canonicalSlug}`} replace />;
  }
  return <NotFoundPage />;
}

function AgencyRouteResolver() {
  const { locationOrId } = useParams();
  if (!locationOrId) return <AgenciesPage />;
  if (/^\d+$/.test(locationOrId)) {
    return <AgencyDetailPage agencyId={locationOrId} />;
  }
  return <AgenciesPage locationFilter={locationOrId} />;
}

function LegacyTravelGuideRedirect() {
  const { slug } = useParams();
  const aliasMap = {
    'first-time-turkey-itinerary': 'istanbul',
    'cappadocia-balloon-guide': 'cappadocia',
    'best-mediterranean-beaches': 'antalya',
    'turkish-cuisine-foodie-guide': 'ephesus',
  };
  const target = aliasMap[slug] || slug;
  return <Navigate to={`/travel-guides/${target}`} replace />;
}

function App() {
  return (
    <BrowserRouter>
      <I18nProvider>
        <AuthProvider role="traveller">
          <ToastProvider>
            <AppBootstrapWrapper>
              <BookingRequestProvider>
                <TripProvider>
                  <ChunkErrorBoundary>
                    <Suspense fallback={<RouteFallback />}>
                  <Routes>
                    {/* Public Website Routes */}
                    <Route element={<PublicLayout />}>
                      {/* Main public pages */}
                      <Route path="/" element={<PublicHomePage />} />
                      <Route path="/how-it-works" element={<HowItWorksPage />} />
                      <Route path="/about-us" element={<AboutPage />} />
                      <Route path="/contact" element={<ContactPage />} />
                      <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
                      <Route path="/privacy" element={<Navigate to="/privacy-policy" replace />} />
                      <Route path="/terms-and-conditions" element={<TermsPage />} />
                      <Route path="/terms" element={<Navigate to="/terms-and-conditions" replace />} />

                      {/* Destinations */}
                      <Route path="/destinations" element={<DestinationsPage />} />
                      <Route
                        path="/destinations/:countrySlug"
                        element={<DestinationCountryOrRedirect />}
                      />
                      <Route
                        path="/destinations/:countrySlug/:destinationSlug"
                        element={<DestinationDetailPage />}
                      />

                      {/* Travel services */}
                      <Route path="/travel-services" element={<TravelServicesPage />} />
                      <Route
                        path="/travel-services/:serviceSlug"
                        element={<TravelServiceDetailPage />}
                      />

                      {/* Dedicated Service Booking Forms & Multi-Service Quote Request 2.0 */}
                      <Route path="/book/blue-cruise" element={<BlueCruiseBookingPage />} />
                      <Route path="/book/full-turkey" element={<FullTurkeyBookingPage />} />
                      <Route path="/book/hotels" element={<HotelsBookingPage />} />
                      <Route path="/book/vehicle-driver" element={<VehicleDriverBookingPage />} />
                      <Route
                        path="/book/guide-activities"
                        element={<GuideActivitiesBookingPage />}
                      />
                      <Route
                        path="/book/airport-transfer"
                        element={<AirportTransferBookingPage />}
                      />
                      <Route path="/book/multi-service" element={<MultiServiceBookingPage />} />
                      <Route path="/book" element={<MultiServiceBookingPage />} />
                      <Route path="/book/success/:referenceNo" element={<BookingSuccessPage />} />

                      {/* Travel guides */}
                      <Route path="/travel-guides" element={<TravelGuidePage />} />
                      <Route path="/travel-guides/:guideSlug" element={<TravelGuideDetailPage />} />

                      {/* Agencies */}
                      <Route path="/agencies" element={<AgenciesPage />} />
                      <Route
                        path="/agencies/turkey"
                        element={<AgenciesPage locationFilter="turkey" />}
                      />
                      <Route
                        path="/agencies/istanbul"
                        element={<AgenciesPage locationFilter="istanbul" />}
                      />
                      <Route
                        path="/agencies/cappadocia"
                        element={<AgenciesPage locationFilter="cappadocia" />}
                      />
                      <Route path="/agencies/:locationOrId" element={<AgencyRouteResolver />} />

                      {/* Backward compatibility redirects */}
                      <Route path="/about" element={<Navigate to="/about-us" replace />} />
                      <Route
                        path="/travel-guide"
                        element={<Navigate to="/travel-guides" replace />}
                      />
                      <Route path="/travel-guide/:slug" element={<LegacyTravelGuideRedirect />} />

                      {/* Public 404 Catch-All */}
                      <Route path="*" element={<NotFoundPage />} />
                    </Route>

                    {/* Public Auth Entry */}
                    <Route
                      path="/login"
                      element={
                        <PublicOnly>
                          <LoginPage />
                        </PublicOnly>
                      }
                    />
                    <Route
                      path="/register"
                      element={
                        <PublicOnly>
                          <RegisterPage />
                        </PublicOnly>
                      }
                    />

                    {/* Authenticated Portal Routes */}
                    <Route
                      element={
                        <Guarded>
                          <TravellerAppLayout />
                        </Guarded>
                      }
                    >
                      <Route path="/app" element={<DashboardPage />} />
                      <Route path="/dashboard" element={<DashboardPage />} />
                      <Route path="/profile" element={<ProfilePage />} />
                      <Route path="/app/profile" element={<ProfilePage />} />
                      <Route path="/plan-trip" element={<PlanTripPage />} />
                      <Route path="/app/plan-trip" element={<PlanTripPage />} />
                      <Route path="/travel-requests" element={<TravelRequestsPage />} />
                      <Route path="/app/travel-requests" element={<TravelRequestsPage />} />
                      <Route path="/bookings" element={<TravellerBookingsPage />} />
                      <Route path="/app/bookings" element={<TravellerBookingsPage />} />
                      <Route path="/travel-requests/:id" element={<TravelRequestDetailPage />} />
                      <Route
                        path="/app/travel-requests/:id"
                        element={<TravelRequestDetailPage />}
                      />
                      <Route
                        path="/travel-requests/:requestId/compare"
                        element={<QuotationComparisonPage />}
                      />
                      <Route
                        path="/app/travel-requests/:requestId/compare"
                        element={<QuotationComparisonPage />}
                      />
                      <Route path="/quotations/:id" element={<QuotationDetailPage />} />
                      <Route path="/app/quotations/:id" element={<QuotationDetailPage />} />
                      <Route
                        path="/quote-requests/:quoteRequestId/quotations"
                        element={<QuoteRequestQuotationsPage />}
                      />
                      <Route
                        path="/app/quote-requests/:quoteRequestId/quotations"
                        element={<QuoteRequestQuotationsPage />}
                      />
                      <Route path="/messages" element={<MessagesPage />} />
                      <Route path="/app/messages" element={<MessagesPage />} />
                      <Route path="/messages/:id" element={<ConversationDetailPage />} />
                      <Route path="/app/messages/:id" element={<ConversationDetailPage />} />
                      <Route path="/jobs" element={<JobsPage />} />
                      <Route path="/app/jobs" element={<JobsPage />} />
                      <Route path="/jobs/:id" element={<JobDetailPage />} />
                      <Route path="/app/jobs/:id" element={<JobDetailPage />} />
                    </Route>
                  </Routes>
                    </Suspense>
                  </ChunkErrorBoundary>
                </TripProvider>
              </BookingRequestProvider>
            </AppBootstrapWrapper>
          </ToastProvider>
        </AuthProvider>
      </I18nProvider>
    </BrowserRouter>
  );
}

export default App;
