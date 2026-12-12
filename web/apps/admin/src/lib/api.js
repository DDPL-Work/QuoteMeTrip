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
  createAdminApi,
  createTranslationApi,
  createTravelServicesApi,
  createQuoteRequestApi,
  createBookingApi,
} from '@troublefree/api-client';

const rawUrl =
  (typeof import.meta !== 'undefined' &&
    (import.meta.env?.VITE_API_URL || import.meta.env?.VITE_API_BASE_URL)) ||
  'http://localhost:5001';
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
export const adminApi = createAdminApi(apiClient);
export const translationApi = createTranslationApi(apiClient);
export const travelServicesApi = createTravelServicesApi(apiClient);
export const quoteRequestApi = createQuoteRequestApi(apiClient);
export const bookingApi = createBookingApi(apiClient);

// Resilient fallback for Travel Guide media upload in case Vite dependency prebundle cache lagged
if (typeof adminApi.uploadTravelGuideImage !== 'function') {
  adminApi.uploadTravelGuideImage = (payload) =>
    apiClient.http
      .post('/api/v1/admin/travel-guide/upload', payload)
      .then((r) => r?.data?.data || r?.data);
}
if (typeof adminApi.uploadTravelGuideMedia !== 'function') {
  adminApi.uploadTravelGuideMedia = adminApi.uploadTravelGuideImage;
}
if (typeof adminApi.listQuoteRequests !== 'function') {
  adminApi.listQuoteRequests = (params = {}) =>
    apiClient.http
      .get('/api/v1/admin/quote-requests', { params })
      .then((r) => r?.data?.data ?? r?.data);
}
if (typeof adminApi.getQuoteRequestById !== 'function') {
  adminApi.getQuoteRequestById = (id) =>
    apiClient.http
      .get(`/api/v1/admin/quote-requests/${id}`)
      .then((r) => r?.data?.data ?? r?.data);
}
if (typeof adminApi.updateQuoteRequestStatus !== 'function') {
  adminApi.updateQuoteRequestStatus = (id, payload) =>
    apiClient.http
      .patch(`/api/v1/admin/quote-requests/${id}/status`, payload)
      .then((r) => r?.data?.data ?? r?.data);
}

export { apiBaseUrl };
