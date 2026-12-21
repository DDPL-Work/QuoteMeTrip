# QuoteMeTrip — Security Audit

**Date:** 2026-12-12  
**Scope:** Authentication, authorization, rate limiting, CORS, secrets/env validation, and production npm dependencies (`npm audit --omit=dev --json`).

---

## 1. Application Security Controls Verified

1. **Email Verification Enforcement (`requireVerifiedEmail`):**
   - Unverified travellers (`isEmailVerified = false`) are blocked with `403 AUTH_EMAIL_NOT_VERIFIED` on protected routes (`POST /api/v1/travel-requests`, `GET /api/v1/travel-requests`, etc.), verified by integration test in `travel.test.js` and unit tests in `email_verification.test.js`.
2. **Rate Limiting (`backend/src/middleware/rateLimiter.js` & `backend/src/config/auth.js`):**
   - Production/non-test limits remain strict (`max: 20` per 15 min on `createRegistrationRateLimiter` and `createQuoteRequestRateLimiter`; `max: 100` on `auth.rateLimit.max`).
   - Relaxed defaults (`1000`) apply **only** when `NODE_ENV === 'test'`.
   - `createRegistrationRateLimiter({ max: 2 })` verified to return `429` with `AUTH_RATE_LIMITED` on the third request.
3. **Environment & TLS Validation (`database_config.test.js` — 43/43 passed):**
   - Production validation enforces `DB_HOST`, `DB_PASSWORD`, and `DB_SSL_CA_PATH` for non-loopback databases (`rejectUnauthorized: true`).
   - Staging validation enforces `EXPECTED_STAGING_DB_*`, 32+ char JWT secrets, and valid CORS origin URLs.
4. **CORS & Idempotency Headers (`cors.test.js`):**
   - Verified `credentials: true`, origin allowlisting in staging/production, and `Idempotency-Key` / `X-Idempotency-Key` preflight handling.
5. **Cross-Tenant / RBAC Isolation:**
   - Verified in `travel.test.js` (second traveller receives `404` on another traveller's route/request), `acceptance.test.js`, `quotations.test.js`, `messaging.test.js`, and `socket.test.js` (unjoined sockets / unauthorized users cannot join another pair's room).

---

## 2. Production Dependency Vulnerability Audit (`npm audit --omit=dev --json`)

Executed against the lockfile across `409` production dependencies (`865` total workspace dependencies):

- **Total Vulnerabilities:** `29` (`3` critical, `16` high, `10` moderate, `0` low, `0` info).
- **Key Direct Production Packages Flagged:**
  - `sequelize` (**critical**, direct, fix available)
  - `mysql2` (**high**, direct, fix available)
  - `dompurify` (**high**, direct, fix available)
  - `firebase` (**high**, direct, semver-major fix `firebase@13.5.0`)
  - `react-router-dom` (**high**, direct, fix available)
- **Key Transitive Production Packages Flagged:**
  - `cross-spawn` (**critical**), `websocket-driver` (**critical**), `body-parser` (**high**), `ws` (**high**), `follow-redirects` (**high**), `glob` (**high**), `minimatch` (**high**), `re2js` (**high**), `@firebase/firestore` / `@grpc/grpc-js` (**high**).

> [!IMPORTANT]
> **Actionable Recommendation:** Schedule a controlled dependency-upgrade pass (`npm audit fix` without `--force` for non-breaking semver patches on `sequelize`, `mysql2`, `dompurify`, `body-parser`, `ws`, `websocket-driver`, and `react-router-dom`), followed by full regression testing before production release. Do **not** run `npm audit fix --force` blindly due to `firebase@13.5.0` semver-major upgrade.
