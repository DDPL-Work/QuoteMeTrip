/** @vitest-environment jsdom */
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { BookingRequestProvider } from '../BookingRequestContext.jsx';
import { MultiServiceBookingPage } from '../../../pages/book/MultiServiceBookingPage.jsx';
import { TravelRequestsPage } from '../../../pages/travel-requests.jsx';
import { quoteRequestApi, travelRequestApi } from '../../../lib/api.js';
import {
  buildQuoteRequestPayload,
  validateMultiServiceForSubmit,
} from '../quoteRequestHelpers.js';

let mockAuthState = {
  user: {
    id: 101,
    name: 'Alice Traveller',
    email: 'alice@example.com',
    phone: '+90 555 123 4567',
    role: 'traveller',
  },
  isAuthenticated: true,
};

vi.mock('../../auth/auth-context.js', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../../../lib/googleMapsLoader.js', () => ({
  isGoogleMapsLoaded: () => true,
  loadGoogleMaps: () => Promise.resolve(),
  onGoogleMapsAuthFailure: () => () => {},
}));

vi.mock('../../../lib/api.js', () => ({
  quoteRequestApi: {
    create: vi.fn(),
    createDraft: vi.fn(),
    updateDraft: vi.fn(),
    submitDraft: vi.fn(),
    getByReferenceOrId: vi.fn(),
    getMyRequests: vi.fn(),
  },
  travelRequestApi: {
    list: vi.fn(),
    delete: vi.fn(),
  },
  routeApi: {
    calculate: vi.fn().mockResolvedValue({}),
  },
}));

describe('Phase B3: Multi-Service Quote Request Frontend & Draft Lifecycle', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthState = {
      user: {
        id: 101,
        name: 'Alice Traveller',
        email: 'alice@example.com',
        phone: '+90 555 123 4567',
        role: 'traveller',
      },
      isAuthenticated: true,
    };
    window.sessionStorage.clear();
  });

  test('buildQuoteRequestPayload maps UI service codes to canonical B1/B2 service types', () => {
    const payload = buildQuoteRequestPayload({
      common: {
        destinations: [{ cityName: 'Istanbul', country: 'Türkiye' }],
        overallStartDate: '2026-09-01',
        overallEndDate: '2026-09-10',
        totalDays: 10,
        adultsCount: 2,
        childrenCount: 1,
        childrenAges: [7],
        preferredCurrency: 'EUR',
        contactName: 'Alice',
        contactEmail: 'alice@example.com',
        contactPhone: '',
      },
      selectedServices: [
        'blue_cruise',
        'full_package',
        'hotel_only',
        'vehicle_driver',
        'guide_activities',
        'airport_transfer',
      ],
      serviceData: {
        hotel_only: { city: 'Istanbul' },
        airport_transfer: { airportName: 'Istanbul Airport (IST)' },
      },
    });

    expect(payload.services.map((s) => s.serviceType)).toEqual([
      'blue_cruise',
      'full_turkey_package',
      'hotel_reservation',
      'vehicle_with_driver',
      'guide_activities',
      'airport_transfer',
    ]);
  });

  function goToReviewStep() {
    while (screen.queryByRole('button', { name: /^Next:/i })) {
      fireEvent.click(screen.getByRole('button', { name: /^Next:/i }));
    }
  }

  test('incomplete draft can be saved, shows referenceNo, and prevents unauthenticated draft save', async () => {
    quoteRequestApi.createDraft.mockResolvedValueOnce({
      id: 77,
      referenceNo: 'QMT-20261127-DF77',
      status: 'draft',
      services: [{ id: 501, serviceType: 'full_turkey_package' }],
    });

    render(
      <MemoryRouter initialEntries={['/book/multi-service']}>
        <BookingRequestProvider>
          <Routes>
            <Route path="/book/multi-service" element={<MultiServiceBookingPage />} />
          </Routes>
        </BookingRequestProvider>
      </MemoryRouter>,
    );

    // Select Blue Cruise in addition to default Full Turkey Package
    fireEvent.click(screen.getByRole('button', { name: /Blue Cruise Charter/i }));
    goToReviewStep();
    fireEvent.click(screen.getByRole('button', { name: /Save Draft/i }));

    await waitFor(() => {
      expect(quoteRequestApi.createDraft).toHaveBeenCalledTimes(1);
    });

    const draftPayload = quoteRequestApi.createDraft.mock.calls[0][0];
    expect(draftPayload.services.map((s) => s.serviceType)).toEqual([
      'full_turkey_package',
      'blue_cruise',
    ]);
    expect(await screen.findByText(/Draft saved \(QMT-20261127-DF77\)/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Update Draft/i })).toBeInTheDocument();
  });

  test('guest Save Draft shows auth error and preserves form state', async () => {
    mockAuthState = { user: null, isAuthenticated: false };

    render(
      <MemoryRouter initialEntries={['/book/multi-service']}>
        <BookingRequestProvider>
          <Routes>
            <Route path="/book/multi-service" element={<MultiServiceBookingPage />} />
          </Routes>
        </BookingRequestProvider>
      </MemoryRouter>,
    );

    goToReviewStep();
    fireEvent.click(screen.getByRole('button', { name: /Save Draft/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/sign in as a traveller/i);
    expect(quoteRequestApi.createDraft).not.toHaveBeenCalled();
  });

  test('resumes draft from ?draft=QMT-..., tracks intentional service removal, updates and submits via B2 submitDraft', async () => {
    quoteRequestApi.getByReferenceOrId.mockResolvedValueOnce({
      id: 88,
      referenceNo: 'QMT-20261127-RS88',
      status: 'draft',
      overallStartDate: '2026-10-01',
      overallEndDate: '2026-10-08',
      totalDays: 8,
      adultsCount: 2,
      childrenCount: 0,
      childrenAges: [],
      preferredCurrency: 'EUR',
      contactName: 'Alice Traveller',
      contactEmail: 'alice@example.com',
      destinations: [{ city: 'Istanbul', country: 'Türkiye', orderIndex: 0 }],
      services: [
        {
          id: 901,
          serviceType: 'hotel_reservation',
          destinationCity: 'Istanbul',
          serviceData: { city: 'Istanbul', roomCount: 1 },
        },
        {
          id: 902,
          serviceType: 'blue_cruise',
          destinationCity: 'Bodrum',
          serviceData: { charterType: 'private_gulet' },
        },
      ],
    });
    quoteRequestApi.updateDraft.mockResolvedValue({
      id: 88,
      referenceNo: 'QMT-20261127-RS88',
      status: 'draft',
      services: [{ id: 901, serviceType: 'hotel_reservation' }],
    });
    quoteRequestApi.submitDraft.mockResolvedValueOnce({
      id: 88,
      referenceNo: 'QMT-20261127-RS88',
      status: 'submitted',
    });

    render(
      <MemoryRouter initialEntries={['/book/multi-service?draft=QMT-20261127-RS88']}>
        <BookingRequestProvider>
          <Routes>
            <Route path="/book/multi-service" element={<MultiServiceBookingPage />} />
            <Route
              path="/book/success/:referenceNo"
              element={<div data-testid="b3-success">Submitted Success</div>}
            />
          </Routes>
        </BookingRequestProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(quoteRequestApi.getByReferenceOrId).toHaveBeenCalledWith('QMT-20261127-RS88');
    });

    // Intentionally remove Blue Cruise (service id 902)
    fireEvent.click(screen.getByRole('button', { name: /Blue Cruise Charter/i }));
    goToReviewStep();
    expect(await screen.findByText(/Draft: QMT-20261127-RS88/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Submit Quote Request/i }));

    await waitFor(() => {
      expect(quoteRequestApi.updateDraft).toHaveBeenCalledTimes(1);
      expect(quoteRequestApi.submitDraft).toHaveBeenCalledTimes(1);
    });

    const patchArg = quoteRequestApi.updateDraft.mock.calls[0][1];
    expect(patchArg.removeServiceIds).toEqual([902]);
    expect(patchArg.services).toHaveLength(1);
    expect(patchArg.services[0].id).toBe(901);
    expect(patchArg.services[0].serviceType).toBe('hotel_reservation');
    expect(quoteRequestApi.submitDraft.mock.calls[0][0]).toBe(88);
    expect(await screen.findByTestId('b3-success')).toBeInTheDocument();
  });

  test('validateMultiServiceForSubmit catches invalid dates and missing airport without clearing state', () => {
    const res = validateMultiServiceForSubmit({
      common: {
        contactName: 'Alice',
        contactEmail: 'alice@example.com',
        overallStartDate: '2026-10-10',
        overallEndDate: '2026-10-05',
        adultsCount: 2,
        childrenCount: 0,
        childrenAges: [],
        destinations: [{ cityName: 'Istanbul' }],
      },
      selectedServices: ['airport_transfer'],
      serviceData: {
        airport_transfer: { airportName: '', transferDate: '2026-10-10' },
      },
    });

    expect(res.isValid).toBe(false);
    expect(res.globalErrors[0]).toMatch(/departure date cannot be before arrival date/i);
    expect(res.serviceErrors.airport_transfer[0]).toMatch(/requires an airport/i);
  });

  test('TravelRequestsPage displays master QuoteRequests with statuses and Resume Draft action', async () => {
    travelRequestApi.list.mockResolvedValueOnce([]);
    quoteRequestApi.getMyRequests.mockResolvedValueOnce([
      {
        id: 88,
        referenceNo: 'QMT-20261127-RS88',
        title: 'Istanbul & Cruise Draft',
        status: 'draft',
        services: [{ serviceType: 'blue_cruise' }, { serviceType: 'hotel_reservation' }],
      },
      {
        id: 89,
        referenceNo: 'QMT-20261127-OR89',
        title: 'Cappadocia Package',
        status: 'offers_ready',
        services: [{ serviceType: 'full_turkey_package' }],
      },
    ]);

    render(
      <MemoryRouter>
        <TravelRequestsPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('QMT-20261127-RS88')).toBeInTheDocument();
    expect(screen.getByText('Offers Ready')).toBeInTheDocument();
    const resumeLink = screen.getByRole('link', { name: /Resume Draft/i });
    expect(resumeLink.getAttribute('href')).toBe('/book/multi-service?draft=QMT-20261127-RS88');
  });
});
