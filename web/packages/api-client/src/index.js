// @troublefree/api-client
//
// Shared HTTP boundary for the Traveller, Agency, and Admin apps.
//
// Phase 3: centralized authentication behavior —
//   - baseURL + credentials (HttpOnly refresh cookie)
//   - in-memory access token (NEVER localStorage/sessionStorage)
//   - Authorization header injection
//   - 401 handling: single-flight refresh, retry the original request
//     exactly once, then clear state and notify the app
//
// Application-specific login URLs stay in each app: the client reports
// session loss through `onUnauthorized` and the app decides where to
// redirect.

import axios from 'axios';

const REFRESH_PATH = '/api/v1/auth/refresh';
const UNAUTHORIZED = 401;

/**
 * Create a backend API client with centralized token handling.
 *
 * @param {object} options
 * @param {string} options.baseURL - backend origin (e.g. http://localhost:5000)
 * @param {() => void} [options.onUnauthorized] - called when the session
 *   cannot be recovered (refresh failed). The app clears its auth state
 *   and redirects to its own login page.
 * @param {import('axios').AxiosInstance} [options.transport] - injectable
 *   axios instance (tests / SSR). Defaults to a fresh instance.
 */
export function createApiClient({ baseURL, onUnauthorized, transport } = {}) {
  if (!baseURL) {
    throw new Error('createApiClient() requires a baseURL.');
  }

  const instance = transport || axios.create({ baseURL, withCredentials: true });
  if (!transport) {
    instance.defaults.baseURL = baseURL;
    instance.defaults.withCredentials = true;
  }

  // In-memory access token. Refresh travels in the HttpOnly cookie and
  // is never exposed to application code or persistent storage.
  let accessToken = null;
  // Single-flight refresh: concurrent 401s share one refresh request.
  let refreshPromise = null;

  function setAccessToken(token) {
    accessToken = token || null;
  }

  function getAccessToken() {
    return accessToken;
  }

  function clearAccessToken() {
    accessToken = null;
  }

  async function performRefresh() {
    // Bypass interceptors: the refresh request itself must never
    // trigger another refresh attempt (no infinite recursion).
    const response = await instance.post(REFRESH_PATH, {}, { _skipAuthRetry: true });
    const next = response?.data?.data?.accessToken;
    if (!next) {
      throw new Error('Refresh response did not contain an access token.');
    }
    setAccessToken(next);
    return next;
  }

  function refreshAccessToken() {
    if (!refreshPromise) {
      refreshPromise = performRefresh().finally(() => {
        refreshPromise = null;
      });
    }
    return refreshPromise;
  }

  function handleSessionLost() {
    clearAccessToken();
    try {
      onUnauthorized?.();
    } catch {
      // Listener failures must never break request handling.
    }
  }

  instance.interceptors.request.use((config) => {
    if (accessToken && !config.headers?.Authorization) {
      config.headers = config.headers || {};
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  });

  instance.interceptors.response.use(
    (response) => response,
    async (error) => {
      const { config, response } = error || {};
      const status = response?.status;
      const errorCode = response?.data?.error?.code || response?.data?.code;

      if (
        status === 403 &&
        (errorCode === 'AUTH_EMAIL_NOT_VERIFIED' || errorCode === 'EMAIL_NOT_VERIFIED')
      ) {
        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(
            new CustomEvent('qmt:auth:email-not-verified', {
              detail: { message: response?.data?.error?.message || response?.data?.message },
            }),
          );
        }
      }

      const isUnauthorized = response?.status === UNAUTHORIZED;
      const canRetry =
        isUnauthorized &&
        config &&
        !config._authRetried &&
        !config._skipAuthRetry &&
        config.url !== REFRESH_PATH;

      if (!canRetry) {
        if (isUnauthorized && config?.url === REFRESH_PATH) {
          handleSessionLost();
        }
        return Promise.reject(error);
      }

      config._authRetried = true;
      try {
        const next = await refreshAccessToken();
        config.headers = config.headers || {};
        config.headers.Authorization = `Bearer ${next}`;
        return instance.request(config);
      } catch (refreshError) {
        // A 401 from the refresh request itself is already reported by
        // its own interceptor branch above — only report here for
        // network-level (response-less) refresh failures.
        if (refreshError?.response?.status !== UNAUTHORIZED) {
          handleSessionLost();
        }
        // Surface the ORIGINAL failure (e.g. invalid credentials), not
        // the follow-on refresh failure, so callers keep the meaningful
        // code and message.
        return Promise.reject(error);
      }
    },
  );

  return {
    http: instance,
    setAccessToken,
    getAccessToken,
    clearAccessToken,
    refreshAccessToken,
  };
}

/**
 * Normalize axios failures into Errors carrying `status` and `code`
 * (matching the backend `{ success: false, error: { code, message } }`
 * envelope) so UI layers can render friendly messages.
 */
export function toApiError(error, fallbackMessage = 'Something went wrong. Please try again.') {
  const data = error?.response?.data;
  const message = data?.error?.message || error?.message || fallbackMessage;
  const normalized = new Error(message);
  normalized.status = error?.response?.status || 0;
  normalized.code = data?.error?.code || 'UNKNOWN_ERROR';
  normalized.cause = error;
  return normalized;
}

/**
 * Shared auth resource calls. Every app uses these — no per-app token
 * handling, no duplicated endpoint strings.
 */
export function createAuthApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data !== undefined ? response.data.data : response.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    registerTraveller: (input) => unwrap(http.post('/api/v1/auth/register/traveller', input)),
    registerAgency: (input) => unwrap(http.post('/api/v1/auth/register/agency', input)),
    login: (input) => unwrap(http.post('/api/v1/auth/login', input)),
    googleLogin: (idToken) => unwrap(http.post('/api/v1/auth/google', { idToken })),
    refresh: () => unwrap(http.post(REFRESH_PATH, {})),
    logout: () => unwrap(http.post('/api/v1/auth/logout', {})),
    logoutAll: () => unwrap(http.post('/api/v1/auth/logout-all', {})),
    me: () => unwrap(http.get('/api/v1/auth/me')),
    changePassword: (input) => unwrap(http.post('/api/v1/auth/change-password', input)),
    updateProfile: (input) => unwrap(http.patch('/api/v1/auth/profile', input)),
    forgotPassword: (input) => unwrap(http.post('/api/v1/auth/forgot-password', input)),
    verifyResetOtp: (input) => unwrap(http.post('/api/v1/auth/verify-reset-otp', input)),
    resetPassword: (input) => unwrap(http.post('/api/v1/auth/reset-password', input)),
    sendVerificationOtp: (input = {}) => unwrap(http.post('/api/v1/auth/send-verification-otp', input)),
    verifyEmail: (input) => unwrap(http.post('/api/v1/auth/verify-email', input)),
    resendVerification: (input = {}) => unwrap(http.post('/api/v1/auth/resend-verification', input)),
  };
}

/**
 * Traveller profile resource calls (Phase 4).
 */
export function createTravellerApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    me: () => unwrap(http.get('/api/v1/travellers/me')),
    updateMe: (input) => unwrap(http.patch('/api/v1/travellers/me', input)),
    uploadProfilePicture: (data) => unwrap(http.post('/api/v1/travellers/me/profile-picture', data)),
    uploadCoverImage: (data) => unwrap(http.post('/api/v1/travellers/me/cover-image', data)),
  };
}

/**
 * Route planning resource calls (Phase 4).
 */
export function createRouteApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    calculate: (input) => unwrap(http.post('/api/v1/routes/calculate', input)),
    create: (input) => unwrap(http.post('/api/v1/routes', input)),
    getById: (id) => unwrap(http.get(`/api/v1/routes/${id}`)),
    update: (id, input) => unwrap(http.patch(`/api/v1/routes/${id}`, input)),
    remove: (id) => unwrap(http.delete(`/api/v1/routes/${id}`)),
  };
}

/**
 * Travel-request resource calls (Phase 4).
 */
export function createTravelRequestApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    create: (input) => unwrap(http.post('/api/v1/travel-requests', input)),
    list: () => unwrap(http.get('/api/v1/travel-requests')),
    getById: (id) => unwrap(http.get(`/api/v1/travel-requests/${id}`)),
    update: (id, input) => unwrap(http.patch(`/api/v1/travel-requests/${id}`, input)),
    submit: (id) => unwrap(http.post(`/api/v1/travel-requests/${id}/submit`, {})),
    cancel: (id) => unwrap(http.post(`/api/v1/travel-requests/${id}/cancel`, {})),
    addDay: (id, input) => unwrap(http.post(`/api/v1/travel-requests/${id}/days`, input)),
    updateDay: (id, dayId, input) =>
      unwrap(http.patch(`/api/v1/travel-requests/${id}/days/${dayId}`, input)),
    deleteDay: (id, dayId) => unwrap(http.delete(`/api/v1/travel-requests/${id}/days/${dayId}`)),
    delete: (id) => unwrap(http.delete(`/api/v1/travel-requests/${id}`)),
    listQuotations: (id) => unwrap(http.get(`/api/v1/travel-requests/${id}/quotations`)),
  };
}

/**
 * Quotation detail resource calls for travellers (Phase 5).
 */
export function createTravellerQuotationApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    getById: (id) => unwrap(http.get(`/api/v1/quotations/${id}`)),
    accept: (id) => unwrap(http.post(`/api/v1/quotations/${id}/accept`, {})),
  };
}

/**
 * Agency inbox resource calls (Phase 5): matched requests only.
 */
export function createAgencyRequestApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    list: (params = {}) => unwrap(http.get('/api/v1/agency/travel-requests', { params })),
    getById: (id) => unwrap(http.get(`/api/v1/agency/travel-requests/${id}`)),
    markViewed: (id) => unwrap(http.post(`/api/v1/agency/travel-requests/${id}/view`, {})),
  };
}

/**
 * Agency profile & coverage resource calls (Phase 5.3).
 */
export function createAgencyProfileApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    getProfile: () => unwrap(http.get('/api/v1/agency/profile')),
    getCoverage: () => unwrap(http.get('/api/v1/agency/coverage')),
    updateCoverage: (input) => unwrap(http.put('/api/v1/agency/coverage', input)),
    getOnboardingStatus: () => unwrap(http.get('/api/v1/agency/onboarding-status')),
    getDocuments: () => unwrap(http.get('/api/v1/agency/documents')),
    uploadDocument: (input) => unwrap(http.post('/api/v1/agency/documents', input)),
    deleteDocument: (documentId) => unwrap(http.delete(`/api/v1/agency/documents/${documentId}`)),
    acceptAgreement: (input = {}) => unwrap(http.post('/api/v1/agency/agreement', input)),
    submitOnboarding: () => unwrap(http.post('/api/v1/agency/onboarding/submit', {})),
  };
}

/**
 * Agency quotation resource calls (Phase 5): own quotations only.
 */
export function createAgencyQuotationApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    createForRequest: (requestId, input) =>
      unwrap(http.post(`/api/v1/agency/travel-requests/${requestId}/quotations`, input)),
    list: () => unwrap(http.get('/api/v1/agency/quotations')),
    getById: (id) => unwrap(http.get(`/api/v1/agency/quotations/${id}`)),
    update: (id, input) => unwrap(http.patch(`/api/v1/agency/quotations/${id}`, input)),
    submit: (id) => unwrap(http.post(`/api/v1/agency/quotations/${id}/submit`, {})),
    withdraw: (id) => unwrap(http.post(`/api/v1/agency/quotations/${id}/withdraw`, {})),
  };
}

/**
 * Messaging resource calls (Phase 6): own conversations only.
 */
export function createMessagingApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    listConversations: (params = {}) => unwrap(http.get('/api/v1/conversations', { params })),
    createConversation: (input) => unwrap(http.post('/api/v1/conversations', input)),
    getConversation: (id) => unwrap(http.get(`/api/v1/conversations/${id}`)),
    listMessages: (id, params = {}) =>
      unwrap(http.get(`/api/v1/conversations/${id}/messages`, { params })),
    sendMessage: (id, input) => unwrap(http.post(`/api/v1/conversations/${id}/messages`, input)),
    deleteMessage: (id, messageId, mode = 'me') =>
      unwrap(http.delete(`/api/v1/conversations/${id}/messages/${messageId}?mode=${mode}`, { data: { mode } })),
    markRead: (id) => unwrap(http.patch(`/api/v1/conversations/${id}/read`, {})),
    updateDisappearingTtl: (id, ttl) => unwrap(http.patch(`/api/v1/conversations/${id}/ttl`, { disappearingTtl: ttl, ttl })),
  };
}

/**
 * Job resource calls (Phase 6): own jobs (traveller/agency), read-all admin.
 */
export function createJobApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    list: () => unwrap(http.get('/api/v1/jobs')),
    getById: (id) => unwrap(http.get(`/api/v1/jobs/${id}`)),
    updateStatus: (id, status) => unwrap(http.patch(`/api/v1/jobs/${id}/status`, { status })),
    submitRating: (id, rating) => unwrap(http.post(`/api/v1/jobs/${id}/rating`, { rating })),
    getRating: (id) => unwrap(http.get(`/api/v1/jobs/${id}/rating`)),
  };
}

/**
 * Notifications resource calls (Phase 3+).
 */
export function createNotificationApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    list: (params = {}) => unwrap(http.get('/api/v1/notifications', { params })),
    getUnreadCount: () => unwrap(http.get('/api/v1/notifications/unread-count')),
    markRead: (id) => unwrap(http.patch(`/api/v1/notifications/${id}/read`, {})),
    markAllRead: () => unwrap(http.post('/api/v1/notifications/mark-all-read', {})),
    getAnnouncement: (id) => unwrap(http.get(`/api/v1/notifications/announcements/${id}`)),
    registerPushToken: (tokenData) =>
      unwrap(
        http.post(
          '/api/v1/notifications/push-token',
          typeof tokenData === 'string' ? { token: tokenData } : tokenData,
        ),
      ),
    unregisterPushToken: (token) =>
      unwrap(http.delete('/api/v1/notifications/push-token', { data: { token } })),
  };
}

/**
 * Admin operations resource calls (Phase 7).
 */
export function createAdminApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    // Dashboard & Metrics
    getDashboardMetrics: () => unwrap(http.get('/api/v1/admin/dashboard')),

    // Agencies
    listAgencies: (params = {}) => unwrap(http.get('/api/v1/admin/agencies', { params })),
    getAgencyById: (id) => unwrap(http.get(`/api/v1/admin/agencies/${id}`)),
    approveAgency: (id) => unwrap(http.post(`/api/v1/admin/agencies/${id}/approve`, {})),
    rejectAgency: (id, reason) =>
      unwrap(http.post(`/api/v1/admin/agencies/${id}/reject`, { reason })),
    suspendAgency: (id, reason, notes = null) =>
      unwrap(http.post(`/api/v1/admin/agencies/${id}/suspend`, { reason, notes })),
    reactivateAgency: (id, reason = null) =>
      unwrap(http.post(`/api/v1/admin/agencies/${id}/reactivate`, { reason })),
    getAgencyDeletionCheck: (id) =>
      unwrap(http.get(`/api/v1/admin/agencies/${id}/deletion-check`)),
    deleteAgency: (id, payload) =>
      unwrap(http.delete(`/api/v1/admin/agencies/${id}`, { data: payload })),
    resendAgencyLifecycleEmail: (id, reason = null) =>
      unwrap(http.post(`/api/v1/admin/agencies/${id}/resend-lifecycle-email`, { reason })),
    verifyDocument: (agencyId, documentId) =>
      unwrap(http.post(`/api/v1/admin/agencies/${agencyId}/documents/${documentId}/verify`, {})),
    rejectDocument: (agencyId, documentId, note) =>
      unwrap(
        http.post(`/api/v1/admin/agencies/${agencyId}/documents/${documentId}/reject`, { note }),
      ),

    // Membership Plans
    listMembershipPlans: () => unwrap(http.get('/api/v1/admin/membership-plans')),
    createMembershipPlan: (input) => unwrap(http.post('/api/v1/admin/membership-plans', input)),
    updateMembershipPlan: (id, input) =>
      unwrap(http.patch(`/api/v1/admin/membership-plans/${id}`, input)),
    deleteMembershipPlan: (id) =>
      unwrap(http.delete(`/api/v1/admin/membership-plans/${id}`)),

    // Agency Memberships
    listMemberships: (params = {}) => unwrap(http.get('/api/v1/admin/memberships', { params })),
    getMembershipById: (id) => unwrap(http.get(`/api/v1/admin/memberships/${id}`)),
    createAgencyMembership: (agencyId, input) =>
      unwrap(http.post(`/api/v1/admin/agencies/${agencyId}/membership`, input)),
    confirmPayment: (id, input) =>
      unwrap(http.post(`/api/v1/admin/memberships/${id}/confirm-payment`, input)),
    suspendMembership: (id) => unwrap(http.post(`/api/v1/admin/memberships/${id}/suspend`, {})),
    reactivateMembership: (id) =>
      unwrap(http.post(`/api/v1/admin/memberships/${id}/reactivate`, {})),
    updateMembership: (id, input) => unwrap(http.patch(`/api/v1/admin/memberships/${id}`, input)),

    // Commissions
    listCommissions: (params = {}) => unwrap(http.get('/api/v1/admin/commissions', { params })),
    getCommissionSummary: () => unwrap(http.get('/api/v1/admin/commissions/summary')),
    getCommissionById: (id) => unwrap(http.get(`/api/v1/admin/commissions/${id}`)),
    updateCommissionStatus: (id, input) =>
      unwrap(http.patch(`/api/v1/admin/commissions/${id}/status`, input)),

    // Operational Visibility
    listTravelRequests: (params = {}) =>
      unwrap(http.get('/api/v1/admin/travel-requests', { params })),
    getTravelRequestById: (id) => unwrap(http.get(`/api/v1/admin/travel-requests/${id}`)),
    listJobs: (params = {}) => unwrap(http.get('/api/v1/admin/jobs', { params })),
    getJobById: (id) => unwrap(http.get(`/api/v1/admin/jobs/${id}`)),

    // Audit Logs
    listAuditLogs: (params = {}) => unwrap(http.get('/api/v1/admin/audit-logs', { params })),

    // Announcements & Broadcasts
    listAnnouncements: (params = {}) => unwrap(http.get('/api/v1/admin/announcements', { params })),
    getAnnouncementById: (id) => unwrap(http.get(`/api/v1/admin/announcements/${id}`)),
    createAnnouncement: (input) => unwrap(http.post('/api/v1/admin/announcements', input)),
    updateAnnouncement: (id, input) => unwrap(http.patch(`/api/v1/admin/announcements/${id}`, input)),
    publishAnnouncement: (id) => unwrap(http.post(`/api/v1/admin/announcements/${id}/publish`, {})),
    withdrawAnnouncement: (id) => unwrap(http.post(`/api/v1/admin/announcements/${id}/withdraw`, {})),
    deleteAnnouncement: (id) => unwrap(http.delete(`/api/v1/admin/announcements/${id}`)),
    getAnnouncementStats: (id) => unwrap(http.get(`/api/v1/admin/announcements/${id}/stats`)),

    // Profile & Password
    changePassword: (input) => unwrap(http.post('/api/v1/auth/change-password', input)),
    updateProfile: (input) => unwrap(http.patch('/api/v1/auth/profile', input)),

    // Travel Guide Admin
    listTravelGuideRegions: (params = {}) =>
      unwrap(http.get('/api/v1/admin/travel-guide/regions', { params })),
    createTravelGuideRegion: (input) =>
      unwrap(http.post('/api/v1/admin/travel-guide/regions', input)),
    updateTravelGuideRegion: (id, input) =>
      unwrap(http.patch(`/api/v1/admin/travel-guide/regions/${id}`, input)),
    deleteTravelGuideRegion: (id) =>
      unwrap(http.delete(`/api/v1/admin/travel-guide/regions/${id}`)),

    listTravelGuideDestinations: (params = {}) =>
      unwrap(http.get('/api/v1/admin/travel-guide/destinations', { params })),
    createTravelGuideDestination: (input) =>
      unwrap(http.post('/api/v1/admin/travel-guide/destinations', input)),
    updateTravelGuideDestination: (id, input) =>
      unwrap(http.patch(`/api/v1/admin/travel-guide/destinations/${id}`, input)),
    deleteTravelGuideDestination: (id) =>
      unwrap(http.delete(`/api/v1/admin/travel-guide/destinations/${id}`)),

    listTravelGuideArticles: (params = {}) =>
      unwrap(http.get('/api/v1/admin/travel-guide/articles', { params })),
    getTravelGuideArticleById: (id) =>
      unwrap(http.get(`/api/v1/admin/travel-guide/articles/${id}`)),
    createTravelGuideArticle: (input) =>
      unwrap(http.post('/api/v1/admin/travel-guide/articles', input)),
    updateTravelGuideArticle: (id, input) =>
      unwrap(http.patch(`/api/v1/admin/travel-guide/articles/${id}`, input)),
    publishTravelGuideArticle: (id) =>
      unwrap(http.post(`/api/v1/admin/travel-guide/articles/${id}/publish`, {})),
    unpublishTravelGuideArticle: (id) =>
      unwrap(http.post(`/api/v1/admin/travel-guide/articles/${id}/unpublish`, {})),
    deleteTravelGuideArticle: (id) =>
      unwrap(http.delete(`/api/v1/admin/travel-guide/articles/${id}`)),
    uploadTravelGuideImage: (payload) =>
      unwrap(http.post('/api/v1/admin/travel-guide/upload', payload)),
    uploadTravelGuideMedia: (payload) =>
      unwrap(http.post('/api/v1/admin/travel-guide/upload', payload)),

    // Ratings Admin
    listRatings: (params = {}) =>
      unwrap(http.get('/api/v1/admin/ratings', { params })),
    getRatingSummary: (params = {}) =>
      unwrap(http.get('/api/v1/admin/ratings/summary', { params })),

    // Travel Services Admin (Phase 1)
    listTravelServices: (params = {}) =>
      unwrap(http.get('/api/v1/admin/travel-services', { params })),
    getTravelServiceById: (id) =>
      unwrap(http.get(`/api/v1/admin/travel-services/${id}`)),
    createTravelService: (data) =>
      unwrap(http.post('/api/v1/admin/travel-services', data)),
    updateTravelService: (id, data) =>
      unwrap(http.put(`/api/v1/admin/travel-services/${id}`, data)),
    toggleTravelServiceStatus: (id, status) =>
      unwrap(http.patch(`/api/v1/admin/travel-services/${id}/status`, status)),
    deleteTravelService: (id) =>
      unwrap(http.delete(`/api/v1/admin/travel-services/${id}`)),
    reorderTravelServices: (items) =>
      unwrap(http.put('/api/v1/admin/travel-services/reorder', { items })),

    // Hero CTAs Admin (Phase 1)
    listHeroCtas: () =>
      unwrap(http.get('/api/v1/admin/hero-ctas')),
    getHeroCtaById: (id) =>
      unwrap(http.get(`/api/v1/admin/hero-ctas/${id}`)),
    createHeroCta: (data) =>
      unwrap(http.post('/api/v1/admin/hero-ctas', data)),
    updateHeroCta: (id, data) =>
      unwrap(http.put(`/api/v1/admin/hero-ctas/${id}`, data)),
    deleteHeroCta: (id) =>
      unwrap(http.delete(`/api/v1/admin/hero-ctas/${id}`)),
    reorderHeroCtas: (items) =>
      unwrap(http.put('/api/v1/admin/hero-ctas/reorder', { items })),
  };
}

/**
 * Agency rating resource calls (Phase 5/6).
 */
export function createAgencyRatingApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    getRatingSummary: (agencyId) => unwrap(http.get(`/api/v1/agencies/${agencyId}/rating-summary`)),
  };
}

/**
 * Travel Guide public resource calls (Phase 6.5).
 */
export function createTravelGuideApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    getRegions: () => unwrap(http.get('/api/v1/travel-guide/regions')),
    getDestinations: (params = {}) =>
      unwrap(http.get('/api/v1/travel-guide/destinations', { params })),
    getDestinationBySlug: (slug) => unwrap(http.get(`/api/v1/travel-guide/destinations/${slug}`)),
    getArticles: (params = {}) => unwrap(http.get('/api/v1/travel-guide/articles', { params })),
    getArticleBySlug: (slug) => unwrap(http.get(`/api/v1/travel-guide/articles/${slug}`)),
  };
}

/**
 * Weather public resource calls.
 */
export function createWeatherApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    getForecast: (destination, date) =>
      unwrap(http.get('/api/v1/weather', { params: { destination, date } })),
  };
}

/**
 * Translation resource calls (Google Translation Advanced v3 + persistent MySQL cache).
 */
export function createTranslationApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    translateContent: ({
      contentType,
      contentId,
      fieldName,
      sourceText,
      targetLanguage = 'tr',
      sourceLanguage,
    }) =>
      unwrap(
        http.post('/api/v1/translations/content', {
          contentType,
          contentId,
          fieldName,
          sourceText,
          targetLanguage,
          sourceLanguage,
        }),
      ),
    translateBatch: ({ items, targetLanguage = 'tr' }) =>
      unwrap(http.post('/api/v1/translations/batch', { items, targetLanguage })),
    translateTransient: ({ text, sourceLanguage = 'en', targetLanguage = 'tr' }) =>
      unwrap(http.post('/api/v1/translations/transient', { text, sourceLanguage, targetLanguage })),
    getStats: () => unwrap(http.get('/api/v1/translations/stats')),

    // Quote Requests (Phase 2)
    listQuoteRequests: (params = {}) =>
      unwrap(http.get('/api/v1/admin/quote-requests', { params })),
    getQuoteRequestById: (id) =>
      unwrap(http.get(`/api/v1/admin/quote-requests/${id}`)),
    updateQuoteRequestStatus: (id, payload) =>
      unwrap(http.patch(`/api/v1/admin/quote-requests/${id}/status`, payload)),
  };
}

/**
 * Travel Services & Hero CTA public resource calls (Phase 1).
 */
export function createTravelServicesApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data !== undefined ? response.data.data : response.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    getServices: () => unwrap(http.get('/api/v1/travel-services')),
    getServiceBySlug: (slug) => unwrap(http.get(`/api/v1/travel-services/${slug}`)),
    getHeroCtas: () => unwrap(http.get('/api/v1/hero-ctas')),
  };
}

/**
 * Quote Requests 2.0 public & customer API (Phase 2).
 */
export function createQuoteRequestApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data !== undefined ? response.data.data : response.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    create: (payload, idempotencyKey = null) =>
      unwrap(
        http.post('/api/v1/quote-requests', payload, {
          headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
        }),
      ),
    getById: (idOrRef) =>
      unwrap(http.get(`/api/v1/quote-requests/${encodeURIComponent(idOrRef)}`)),
    getByReferenceOrId: (referenceOrId) =>
      unwrap(http.get(`/api/v1/quote-requests/${encodeURIComponent(referenceOrId)}`)),
    getMyRequests: () => unwrap(http.get('/api/v1/quote-requests/my')),
    delete: (referenceOrId) =>
      unwrap(http.delete(`/api/v1/quote-requests/${encodeURIComponent(referenceOrId)}`)),
  };
}

/**
 * Booking Handoff, Commission & Payment workflow API (Phase 4).
 */
export function createBookingApi(client) {
  const { http } = client;

  async function unwrap(promise) {
    try {
      const response = await promise;
      return response.data?.data !== undefined ? response.data.data : response.data;
    } catch (error) {
      throw toApiError(error);
    }
  }

  return {
    initiateBooking: (payload) => unwrap(http.post('/api/v1/bookings/initiate', payload)),
    listBookings: (params = {}) => unwrap(http.get('/api/v1/bookings', { params })),
    listBookingsWithPagination: async (params = {}) => {
      try {
        const response = await http.get('/api/v1/bookings', { params });
        return response.data;
      } catch (error) {
        throw toApiError(error);
      }
    },
    getBookingById: (id) => unwrap(http.get(`/api/v1/bookings/${id}`)),
    confirmBooking: (id) => unwrap(http.post(`/api/v1/bookings/${id}/confirm`)),
    rejectBooking: (id, payload) => unwrap(http.post(`/api/v1/bookings/${id}/reject`, payload)),
    updateBookingStatus: (id, payload) => unwrap(http.patch(`/api/v1/bookings/${id}/status`, payload)),
    recordPayment: (id, payload) => unwrap(http.post(`/api/v1/bookings/${id}/payments`, payload)),
    // B7.3 Partner service-item lifecycle & retrieval
    listPartnerAssignedBookings: (params = {}) =>
      unwrap(http.get('/api/v1/bookings/partner/assigned', { params })),
    getPartnerAssignedBooking: (bookingId) =>
      unwrap(http.get(`/api/v1/bookings/partner/assigned/${bookingId}`)),
    confirmServiceItem: (bookingId, serviceItemId, payload = {}) =>
      unwrap(http.post(`/api/v1/bookings/${bookingId}/service-items/${serviceItemId}/confirm`, payload)),
    rejectServiceItem: (bookingId, serviceItemId, payload) =>
      unwrap(http.post(`/api/v1/bookings/${bookingId}/service-items/${serviceItemId}/reject`, payload)),
    // B7.4 Modification & Cancellation Requests
    createModificationRequest: (bookingId, payload) =>
      unwrap(http.post(`/api/v1/bookings/${bookingId}/modification-requests`, payload)),
    createCancellationRequest: (bookingId, payload) =>
      unwrap(http.post(`/api/v1/bookings/${bookingId}/cancellation-requests`, payload)),
    listBookingChangeRequests: (bookingId) =>
      unwrap(http.get(`/api/v1/bookings/${bookingId}/change-requests`)),
    withdrawChangeRequest: (bookingId, changeRequestId, payload = {}) =>
      unwrap(http.post(`/api/v1/bookings/${bookingId}/change-requests/${changeRequestId}/withdraw`, payload)),
    listPartnerChangeRequests: (bookingId) =>
      unwrap(http.get(`/api/v1/bookings/partner/assigned/${bookingId}/change-requests`)),
    respondPartnerChangeRequest: (bookingId, changeRequestId, payload) =>
      unwrap(http.post(`/api/v1/bookings/partner/assigned/${bookingId}/change-requests/${changeRequestId}/respond`, payload)),
    listAdminChangeRequests: (params = {}) =>
      unwrap(http.get('/api/v1/admin/booking-change-requests', { params })),
    approveAdminChangeRequest: (changeRequestId, payload = {}) =>
      unwrap(http.post(`/api/v1/admin/booking-change-requests/${changeRequestId}/approve`, payload)),
    declineAdminChangeRequest: (changeRequestId, payload) =>
      unwrap(http.post(`/api/v1/admin/booking-change-requests/${changeRequestId}/decline`, payload)),
    // B7.5 Service completion & payment visibility/reconciliation
    completeServiceItem: (bookingId, serviceItemId, payload = {}) =>
      unwrap(http.post(`/api/v1/bookings/${bookingId}/service-items/${serviceItemId}/complete`, payload)),
    getBookingPayments: (bookingId) =>
      unwrap(http.get(`/api/v1/bookings/${bookingId}/payments`)),
    createPendingPayment: (bookingId, payload) =>
      unwrap(http.post(`/api/v1/bookings/${bookingId}/payments/pending`, payload)),
    reconcileBookingPayment: (bookingId, paymentId, payload) =>
      unwrap(http.post(`/api/v1/bookings/${bookingId}/payments/${paymentId}/reconcile`, payload)),
    getAgencyCommissions: (params = {}) => unwrap(http.get('/api/v1/agency/commissions', { params })),
    getAgencyCommissionSummary: (params = {}) => unwrap(http.get('/api/v1/agency/commissions/summary', { params })),
    getAdminCommissions: (params = {}) => unwrap(http.get('/api/v1/admin/commissions', { params })),
    getAdminCommissionSummary: (params = {}) => unwrap(http.get('/api/v1/admin/commissions/summary', { params })),
  };
}
