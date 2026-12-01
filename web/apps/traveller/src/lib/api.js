// Shared backend access for the web app (Phase 3).
//
// The access token lives ONLY in the api-client's in-memory store —
// never in localStorage, sessionStorage, or any persisted location.
// The refresh token travels in the HttpOnly cookie (withCredentials)
// and is never exposed to application code.
//
// Session loss (refresh failed) is reported through a mutable listener
// so the React auth provider — which owns navigation — can clear its
// state and redirect to this app's own login page.

import {
  createApiClient,
  createAuthApi,
  createTravellerApi,
  createRouteApi,
  createTravelRequestApi,
  createTravellerQuotationApi,
  createAgencyRatingApi,
  createMessagingApi,
  createJobApi,
  createNotificationApi,
  createTravelGuideApi,
  createWeatherApi,
  createTranslationApi,
  createTravelServicesApi,
  createQuoteRequestApi,
  createBookingApi,
  toApiError,
} from '@troublefree/api-client';

const rawUrl =
  (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || 'http://localhost:5001';
const apiBaseUrl = rawUrl.replace(/\/api\/v1\/?$/, '');

let unauthorizedListener = null;

export const apiClient = createApiClient({
  baseURL: apiBaseUrl,
  onUnauthorized: () => unauthorizedListener?.(),
});

export function setUnauthorizedListener(listener) {
  unauthorizedListener = listener;
}

export const authApi = createAuthApi(apiClient);
export const travellerApi = createTravellerApi(apiClient);
export const routeApi = createRouteApi(apiClient);
export const travelRequestApi = createTravelRequestApi(apiClient);
export const travellerQuotationApi = createTravellerQuotationApi(apiClient);
export const agencyRatingApi = createAgencyRatingApi(apiClient);
export const messagingApi = createMessagingApi(apiClient);
export const jobApi = createJobApi(apiClient);
export const notificationApi = createNotificationApi(apiClient);
export const travelGuideApi = createTravelGuideApi(apiClient);
export const weatherApi = createWeatherApi(apiClient);
export const translationApi = createTranslationApi(apiClient);
export const travelServicesApi = createTravelServicesApi(apiClient);
const baseQuoteRequestApi = createQuoteRequestApi(apiClient);

async function unwrapQuoteRequest(promise) {
  try {
    const response = await promise;
    return response.data?.data !== undefined ? response.data.data : response.data;
  } catch (error) {
    throw toApiError(error);
  }
}

export const quoteRequestApi = {
  ...baseQuoteRequestApi,
  createDraft: (payload, idempotencyKey = null) =>
    unwrapQuoteRequest(
      apiClient.http.post('/api/v1/quote-requests/drafts', payload, {
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
      }),
    ),
  updateDraft: (idOrRef, payload) =>
    unwrapQuoteRequest(apiClient.http.patch(`/api/v1/quote-requests/${idOrRef}`, payload)),
  submitDraft: (idOrRef, idempotencyKey = null) =>
    unwrapQuoteRequest(
      apiClient.http.post(
        `/api/v1/quote-requests/${idOrRef}/submit`,
        {},
        {
          headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
        },
      ),
    ),
  listQuotations: (idOrRef) =>
    unwrapQuoteRequest(
      apiClient.http.get(`/api/v1/quote-requests/${encodeURIComponent(idOrRef)}/quotations`),
    ),
  selectQuotation: (quoteRequestId, quotationId) =>
    unwrapQuoteRequest(
      apiClient.http.post(
        `/api/v1/quote-requests/${encodeURIComponent(quoteRequestId)}/quotations/${encodeURIComponent(quotationId)}/select`,
        {},
      ),
    ),
};
export const bookingApi = createBookingApi(apiClient);

export { apiBaseUrl };

export function getMediaUrl(url) {
  if (!url) return null;
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `${apiBaseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
}

export const resolveMediaUrl = getMediaUrl;
