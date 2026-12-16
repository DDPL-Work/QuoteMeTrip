# QuoteMeTrip — Code Corrections Log

**Date:** 2026-12-12  
**Branch:** `release/quotemetrip-2026-12-09`  
**Scope:** 13 files modified (3 backend source files, 7 integration test files, 3 unit test files). Zero unrelated files altered.

---

## Summary of Implemented Corrections

### 1. Quotation `offerScope` Null-Constraint Bug (Backend Application Fix)

- **File:** [quotation.service.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/src/modules/quotations/quotation.service.js#L352)
- **Root Cause:** `createQuotation()` initialized `let offerScope = input.offerScope || null;` when `offerScope` was omitted (such as classic `TravelRequest` quotations). Both `Quotation.js` (`allowNull: false, defaultValue: 'single_service'`) and migration `202611270004-add-offer-scope-to-quotations.js` disallow `NULL` in `quotations.offer_scope`, causing MySQL `notNull Violation: Quotation.offerScope cannot be null`.
- **Fix:** Changed default initialization to `let offerScope = input.offerScope || 'single_service';`.
- **Aligned Unit Test:** Updated [phase_b5_service_scoped_quotations.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/unit/phase_b5_service_scoped_quotations.test.js#L850) (`assert.equal(created.offerScope, 'single_service')`) to match the database schema contract (`toPublicQuotation` still preserves explicit `null` when passed).

### 2. Test-Mode Rate Limiter Thresholds (Backend Middleware & Config)

- **Files:**
  - [auth.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/src/config/auth.js)
  - [rateLimiter.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/src/middleware/rateLimiter.js#L141-L171)
- **Root Cause:** Sequential integration suites register dozens of unique users from `127.0.0.1`, exhausting `max: 20` on `createRegistrationRateLimiter` and `max: 100` on `auth.rateLimit.max`.
- **Fix:**
  - `auth.js`: `rateLimit.max` defaults to `1000` when `NODE_ENV === 'test'` (unless overridden via `AUTH_RATE_MAX`), preserving `100` in production/non-test.
  - `rateLimiter.js`: `createRegistrationRateLimiter` and `createQuoteRequestRateLimiter` default to `TEST_REGISTRATION_RATE_MAX || 1000` and `TEST_QUOTE_REQUEST_RATE_MAX || 1000` when `NODE_ENV === 'test'`, preserving `max: 20` in production/non-test.
- **Regression Test Added:** [auth.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/unit/auth.test.js) — added `createRegistrationRateLimiter({ max: 2 }) enforces 429 on third request` verifying `429` + `AUTH_RATE_LIMITED`.

### 3. Integration Test Email Verification Fixtures & Negative 403 Coverage

- **Files:**
  - [acceptance.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/integration/acceptance.test.js)
  - [messaging.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/integration/messaging.test.js)
  - [quotations.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/integration/quotations.test.js)
  - [socket.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/integration/socket.test.js)
  - [travel.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/integration/travel.test.js)
  - [ttl-presence.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/integration/ttl-presence.test.js)
- **Root Cause:** Newly registered test users start with `isEmailVerified: false` and were blocked by `requireVerifiedEmail` (`403 AUTH_EMAIL_NOT_VERIFIED`). In `ttl-presence.test.js`, failed registration/quotation steps also caused `accessToken` `TypeError`s due to missing status assertions.
- **Fix:** Updated test registration helpers to mark test users verified in `troublefree_holiday_test` (`isEmailVerified: true, emailVerifiedAt: new Date()`), added `{ leaveUnverified: true }` support and `assert.strictEqual(res.status, 201)` guards, and added an explicit regression test in `travel.test.js` (`unverified traveller cannot create or list travel requests (403 AUTH_EMAIL_NOT_VERIFIED)`).

### 4. Held-Migration Runner Test Isolation

- **File:** [master_audit_hardening.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/unit/master_audit_hardening.test.js#L137-L163)
- **Root Cause:** Held-migration rejection test relied on `process.env.SKIP_HELD_MIGRATIONS` being unset.
- **Fix:** Explicitly passed `{ allowHeldMigrations: false, skipHeldMigrations: false }` to `migrateUp()` in the rejection test, and added regression tests for `NODE_ENV=production` (`skipHeldMigrations: true` still rejects) and `NODE_ENV=test` (`skipHeldMigrations: true` skips held migrations).

### 5. Seeder Foreign-Key Teardown Order

- **File:** [seeders.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/integration/seeders.test.js)
- **Root Cause:** `MembershipPlan.destroy(...)` ran while `AgencyMembership` rows still referenced `MembershipPlan`.
- **Fix:** Initialized `AgencyMembership` and destroyed `AgencyMembership` records before `MembershipPlan` in both `before` and `undo` test hooks.
