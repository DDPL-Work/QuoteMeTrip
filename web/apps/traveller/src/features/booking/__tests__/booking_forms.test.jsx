/** @vitest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { BookingRequestProvider, useBookingRequest } from '../BookingRequestContext.jsx';
import { BlueCruiseBookingPage } from '../../../pages/book/BlueCruiseBookingPage.jsx';
import { HotelsBookingPage } from '../../../pages/book/HotelsBookingPage.jsx';
import { VehicleDriverBookingPage } from '../../../pages/book/VehicleDriverBookingPage.jsx';
import { GuideActivitiesBookingPage } from '../../../pages/book/GuideActivitiesBookingPage.jsx';
import { AirportTransferBookingPage } from '../../../pages/book/AirportTransferBookingPage.jsx';
import { FullTurkeyBookingPage } from '../../../pages/book/FullTurkeyBookingPage.jsx';
import { MultiServiceBookingPage } from '../../../pages/book/MultiServiceBookingPage.jsx';
import { quoteRequestApi } from '../../../lib/api.js';

// Mock auth context
vi.mock('../../auth/auth-context.js', () => ({
  useAuth: () => ({
    user: { id: 101, name: 'Alice Traveller', email: 'alice@example.com', phone: '+90 555 123 4567' },
    isAuthenticated: true,
  }),
}));

// Mock google maps loader
vi.mock('../../../lib/googleMapsLoader.js', () => ({
  isGoogleMapsLoaded: () => true,
  loadGoogleMaps: () => Promise.resolve(),
  onGoogleMapsAuthFailure: () => () => {},
}));

// Mock quoteRequestApi
vi.mock('../../../lib/api.js', () => ({
  quoteRequestApi: {
    create: vi.fn(),
  },
  routeApi: {
    calculate: vi.fn().mockResolvedValue({}),
  },
}));

function clickNext(shortLabel) {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(`Next:\\s*${shortLabel}`, 'i') }));
}

describe('QuoteMeTrip Phase 2 — Individual Booking Forms & Multi-Service 2.0', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.clear();
    }
  });

  test('1. Blue Cruise Booking Form walks through wizard steps with gulet specs and review', async () => {
    render(
      <MemoryRouter initialEntries={['/book/blue-cruise']}>
        <BookingRequestProvider>
          <Routes>
            <Route path="/book/blue-cruise" element={<BlueCruiseBookingPage />} />
          </Routes>
        </BookingRequestProvider>
      </MemoryRouter>,
    );

    // Step 1: Trip Overview
    expect(screen.getByText(/Blue Cruise Charter Quote Request/i)).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 4: Trip Overview/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Start Date/i)).toBeInTheDocument();

    // Step 2: Cruise Preferences
    clickNext('Cruise');
    expect(screen.getByText(/Step 2 of 4: Cruise Preferences/i)).toBeInTheDocument();
    expect(screen.getByText(/Blue Cruise & Gulet Specifications/i)).toBeInTheDocument();
    expect(screen.getByText(/4 Days \/ 3 Nights/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Cruise Days/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Charter Type/i)).toBeInTheDocument();

    // Step 3: Contact Details
    clickNext('Contact');
    expect(screen.getByText(/Step 3 of 4: Contact Details/i)).toBeInTheDocument();

    // Step 4: Review & Submit
    clickNext('Review');
    expect(screen.getByText(/Step 4 of 4: Review & Submit/i)).toBeInTheDocument();
    expect(screen.getByText(/Final Review & Summary/i)).toBeInTheDocument();
  });

  test('2. Hotel Reservation Form renders hotels step first, then travellers, contact and review', async () => {
    render(
      <MemoryRouter initialEntries={['/book/hotels']}>
        <BookingRequestProvider>
          <Routes>
            <Route path="/book/hotels" element={<HotelsBookingPage />} />
          </Routes>
        </BookingRequestProvider>
      </MemoryRouter>,
    );

    // Step 1: Hotels & Dates
    expect(screen.getByText(/Hotel Reservation Quote Request/i)).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 4: Hotels & Dates/i)).toBeInTheDocument();
    expect(screen.getByText(/Hotel Reservation & Accommodation Requirements/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Hotel Country/i)).toHaveValue('Türkiye');
    expect(screen.getByLabelText(/Check-In Date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Check-Out Date/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Room Type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Hotel Category/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Board Basis/i)).toBeInTheDocument();

    // Step 2: Travellers & Budget
    clickNext('Travellers');
    expect(screen.getByText(/Step 2 of 4: Travellers & Budget/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Adults Count/i)).toBeInTheDocument();

    // Back navigation works cleanly
    fireEvent.click(screen.getByRole('button', { name: /Previous/i }));
    expect(screen.getByText(/Step 1 of 4: Hotels & Dates/i)).toBeInTheDocument();
  });

  test('3. Vehicle with Driver Form renders chauffeur options on step 2', async () => {
    render(
      <MemoryRouter initialEntries={['/book/vehicle-driver']}>
        <BookingRequestProvider>
          <Routes>
            <Route path="/book/vehicle-driver" element={<VehicleDriverBookingPage />} />
          </Routes>
        </BookingRequestProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Vehicle with Private Chauffeur Quote Request/i)).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 4: Trip Overview/i)).toBeInTheDocument();

    clickNext('Vehicle');
    expect(screen.getByText(/Step 2 of 4: Vehicle & Driver Preferences/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Vehicle Type/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Duration Hours/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Pickup Time/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Four Seasons Bosphorus/i)).toBeInTheDocument();
  });

  test('4. Guide & Activities Form renders language and licensed guide options on step 2', async () => {
    render(
      <MemoryRouter initialEntries={['/book/guide-activities']}>
        <BookingRequestProvider>
          <Routes>
            <Route path="/book/guide-activities" element={<GuideActivitiesBookingPage />} />
          </Routes>
        </BookingRequestProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Licensed Guide & Activities Quote Request/i)).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 4: Trip Overview/i)).toBeInTheDocument();

    clickNext('Activities');
    expect(screen.getByText(/Step 2 of 4: Guide & Activity Preferences/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Guide Language/i)).toBeInTheDocument();
    expect(screen.getByText(/Require Official Ministry of Tourism & Culture Licensed Historian Guide/i)).toBeInTheDocument();
    expect(screen.getByText(/Hot Air Balloon Flight/i)).toBeInTheDocument();
  });

  test('5. Airport Transfer Form renders flight tracking and airport selector on step 2', async () => {
    render(
      <MemoryRouter initialEntries={['/book/airport-transfer']}>
        <BookingRequestProvider>
          <Routes>
            <Route path="/book/airport-transfer" element={<AirportTransferBookingPage />} />
          </Routes>
        </BookingRequestProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Private Airport Transfer Quote Request/i)).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 4: Trip Overview/i)).toBeInTheDocument();

    clickNext('Transfer');
    expect(screen.getByText(/Step 2 of 4: Airport Transfer Details/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Airport Hub/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Transfer Direction/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/TK 1982/i)).toBeInTheDocument();
  });

  test('6. Full Turkey Tour Package Form renders tier and pace selections on step 2', async () => {
    render(
      <MemoryRouter initialEntries={['/book/full-turkey']}>
        <BookingRequestProvider>
          <Routes>
            <Route path="/book/full-turkey" element={<FullTurkeyBookingPage />} />
          </Routes>
        </BookingRequestProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(/Full Turkey Tour Package Quote Request/i)).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 4: Trip Overview/i)).toBeInTheDocument();

    clickNext('Package');
    expect(screen.getByText(/Step 2 of 4: Tour Package Preferences/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Package Tier/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Itinerary Pace/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Accommodation Class/i)).toBeInTheDocument();
  });

  test('7. Multi-Service Quote Request 2.0 allows selecting multiple services and collecting common data once', async () => {
    render(
      <MemoryRouter initialEntries={['/book/multi-service']}>
        <BookingRequestProvider>
          <Routes>
            <Route path="/book/multi-service" element={<MultiServiceBookingPage />} />
          </Routes>
        </BookingRequestProvider>
      </MemoryRouter>,
    );

    // Step 1: Select Services
    expect(screen.getByText(/Multi-Service Quote Request 2.0/i)).toBeInTheDocument();
    expect(screen.getByText(/Step 1 of 5: Select Services/i)).toBeInTheDocument();
    expect(screen.getByText(/Select the Travel Services You Need/i)).toBeInTheDocument();

    // Toggle on Hotel Reservation and Vehicle + Chauffeur
    fireEvent.click(screen.getByText(/Hotel Reservation/i));
    fireEvent.click(screen.getByText(/Vehicle \+ Chauffeur/i));

    // Step 2: Single common Trip Overview instance
    clickNext('Trip');
    expect(screen.getByText(/Step 2 of 5: Trip Overview/i)).toBeInTheDocument();
    const startInputs = screen.getAllByLabelText(/Start Date/i);
    expect(startInputs.length).toBe(1);

    // Step 3: Both selected service panels are dynamically visible
    clickNext('Preferences');
    expect(screen.getByText(/Step 3 of 5: Service Preferences/i)).toBeInTheDocument();
    expect(screen.getByText(/Hotel Reservation & Accommodation Requirements/i)).toBeInTheDocument();
    expect(screen.getByText(/Vehicle with Private Chauffeur Requirements/i)).toBeInTheDocument();
  });

  test('8. Date preservation: changing common start date does not overwrite explicit service date', async () => {
    function DateTestComponent() {
      const { common, updateCommon, serviceData, updateServiceData } = useBookingRequest();
      return (
        <div>
          <button
            type="button"
            onClick={() => updateServiceData('hotel_only', { checkInDate: '2026-12-01' })}
          >
            Set Custom Hotel Date
          </button>
          <button
            type="button"
            onClick={() => updateCommon({ overallStartDate: '2026-11-20' })}
          >
            Change Common Date
          </button>
          <div data-testid="common-date">{common.overallStartDate}</div>
          <div data-testid="hotel-date">{serviceData.hotel_only?.checkInDate}</div>
        </div>
      );
    }

    render(
      <BookingRequestProvider>
        <DateTestComponent />
      </BookingRequestProvider>,
    );

    fireEvent.click(screen.getByText('Set Custom Hotel Date'));
    expect(screen.getByTestId('hotel-date').textContent).toBe('2026-12-01');

    fireEvent.click(screen.getByText('Change Common Date'));
    expect(screen.getByTestId('common-date').textContent).toBe('2026-11-20');
    // Service-specific date is preserved!
    expect(screen.getByTestId('hotel-date').textContent).toBe('2026-12-01');
  });

  test('9. Submission invokes quoteRequestApi.create and handles idempotency', async () => {
    quoteRequestApi.create.mockResolvedValueOnce({
      data: { referenceNo: 'QMT-20261117-9999' },
    });

    render(
      <MemoryRouter initialEntries={['/book/full-turkey']}>
        <BookingRequestProvider>
          <Routes>
            <Route path="/book/full-turkey" element={<FullTurkeyBookingPage />} />
            <Route path="/book/success/:referenceNo" element={<div data-testid="success-view">Success View</div>} />
          </Routes>
        </BookingRequestProvider>
      </MemoryRouter>,
    );

    // Step 1: Start date
    const startInput = screen.getByLabelText(/Start Date/i);
    fireEvent.change(startInput, { target: { value: '2026-11-25' } });

    // Step 2: Package preferences
    clickNext('Package');
    expect(screen.getByText(/Step 2 of 4: Tour Package Preferences/i)).toBeInTheDocument();

    // Step 3: Contact info
    clickNext('Contact');
    expect(screen.getByText(/Step 3 of 4: Contact Details/i)).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/Full Name/i);
    fireEvent.change(nameInput, { target: { value: 'Alice Traveller' } });

    const emailInput = screen.getByLabelText(/Email Address/i);
    fireEvent.change(emailInput, { target: { value: 'alice@example.com' } });

    // Step 4: Review & Submit
    clickNext('Review');
    expect(screen.getByText(/Step 4 of 4: Review & Submit/i)).toBeInTheDocument();

    const submitBtn = screen.getByRole('button', { name: /Submit Quote Request/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(quoteRequestApi.create).toHaveBeenCalledTimes(1);
    });

    const callPayload = quoteRequestApi.create.mock.calls[0][0];
    expect(callPayload.overallStartDate).toBe('2026-11-25');
    expect(callPayload.contactName).toBe('Alice Traveller');
    expect(callPayload.contactEmail).toBe('alice@example.com');
    expect(callPayload.idempotencyKey).toMatch(/^qmt-sub-/);
    expect(callPayload.services[0].serviceType).toBe('full_package');
  });

  test('10. Bidirectional Start Date / End Date / Total Duration and Plan-Trip sync (DEFAULT_DESTINATIONS = [])', () => {
    function SyncHarness() {
      const { common, updateCommon, syncFromPlanTrip } = useBookingRequest();
      return (
        <div>
          <button type="button" onClick={() => updateCommon({ overallStartDate: '2026-12-10' })}>
            Set Start
          </button>
          <button type="button" onClick={() => updateCommon({ totalDays: 5 })}>
            Set 5 Days
          </button>
          <button type="button" onClick={() => updateCommon({ overallEndDate: '2026-12-19' })}>
            Set End
          </button>
          <button
            type="button"
            onClick={() =>
              syncFromPlanTrip({
                destinationCountry: 'Greece',
                startDate: '2026-12-20',
                daysCount: 4,
                travellers: 3,
              })
            }
          >
            Sync Plan Trip
          </button>
          <div data-testid="start">{common.overallStartDate}</div>
          <div data-testid="end">{common.overallEndDate}</div>
          <div data-testid="days">{common.totalDays}</div>
          <div data-testid="country">{common.destinationCountry}</div>
          <div data-testid="dest-count">{common.destinations.length}</div>
          <div data-testid="adults">{common.adultsCount}</div>
        </div>
      );
    }

    render(
      <BookingRequestProvider>
        <SyncHarness />
      </BookingRequestProvider>,
    );

    expect(screen.getByTestId('dest-count').textContent).toBe('0');

    fireEvent.click(screen.getByText('Set Start'));
    expect(screen.getByTestId('start').textContent).toBe('2026-12-10');
    expect(screen.getByTestId('end').textContent).toBe('2026-12-16');
    expect(screen.getByTestId('days').textContent).toBe('7');

    fireEvent.click(screen.getByText('Set 5 Days'));
    expect(screen.getByTestId('end').textContent).toBe('2026-12-14');
    expect(screen.getByTestId('days').textContent).toBe('5');

    fireEvent.click(screen.getByText('Set End'));
    expect(screen.getByTestId('days').textContent).toBe('10');

    fireEvent.click(screen.getByText('Sync Plan Trip'));
    expect(screen.getByTestId('country').textContent).toBe('Greece');
    expect(screen.getByTestId('dest-count').textContent).toBe('0');
    expect(screen.getByTestId('start').textContent).toBe('2026-12-20');
    expect(screen.getByTestId('end').textContent).toBe('2026-12-23');
    expect(screen.getByTestId('days').textContent).toBe('4');
    expect(screen.getByTestId('adults').textContent).toBe('3');
  });
});
