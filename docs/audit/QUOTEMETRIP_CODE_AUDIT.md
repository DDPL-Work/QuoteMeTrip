# QuoteMeTrip — Code Audit Report

**Audit Date:** 2026-12-12  
**Workspace:** `C:\Users\ashish kathait\Downloads\troublefree-holiday`  
**Branch:** `release/quotemetrip-2026-12-09` (HEAD `54cc38b`)  
**Target Environment Audited:** Local Windows workspace + isolated MySQL 8 test database `troublefree_holiday_test` (`127.0.0.1:3307`)

---

## 1. Executive Summary

A full-stack technical audit was conducted across the QuoteMeTrip monorepo (`backend/`, `web/apps/traveller`, `web/apps/agency`, `web/apps/admin`, `web/packages/*`). Static analysis (`npm run lint` across all 9 workspaces) and production builds (`admin-web`, `agency-web`, `traveller-web`) pass with **0 errors**.

During integration and unit test execution, **five distinct root causes** were identified and resolved:

1. **Integration Test Email Verification Gate (`AUTH_EMAIL_NOT_VERIFIED`):** Five integration test suites (`acceptance.test.js`, `travel.test.js`, `messaging.test.js`, `socket.test.js`, `quotations.test.js`) and `ttl-presence.test.js` registered test accounts without verifying their email, causing downstream protected API calls to return `403 AUTH_EMAIL_NOT_VERIFIED`.
2. **Held Migration Unit Test Default Override (`master_audit_hardening.test.js`):** The held-migration rejection test did not explicitly override `skipHeldMigrations` / `allowHeldMigrations`, making it sensitive to `SKIP_HELD_MIGRATIONS=true` in the test process environment.
3. **Seeder Foreign-Key Teardown Ordering (`seeders.test.js`):** Test cleanup destroyed `MembershipPlan` before `AgencyMembership`, causing a MySQL foreign-key constraint failure.
4. **Test-Environment Rate Limiting (`auth.js`, `rateLimiter.js`):** Registration and auth rate limiters used production thresholds (`max: 20` / `max: 100`) during `NODE_ENV=test`, triggering `429 RATE_LIMITED` when sequential integration suites registered many ephemeral test users from `127.0.0.1`.
5. **Backend Defect — Null `offerScope` on Classic `TravelRequest` Quotations (`quotation.service.js`):** `createQuotation()` defaulted `offerScope` to `null` when omitted, violating the `NOT NULL DEFAULT 'single_service'` constraint on `quotations.offer_scope` in MySQL 8 (`202611270004-add-offer-scope-to-quotations.js` & `Quotation.js`).

---

## 2. Architecture & Component Findings

### 2.1 Backend (`backend/`)

- **Runtime & Framework:** Node.js (`>=24.0.0`), Express `^4.21.0`, Sequelize `^6.37.0`, `mysql2` `^3.11.0`, Socket.IO `^4.8.3`.
- **Database & Migrations:** 66 versioned Sequelize migrations under `backend/src/db/migrations/`. `sequelize.sync()` is not used for schema management. One migration (`202611050003-add-deduplication-key-to-notifications.js`) remains intentionally held in `HELD_MIGRATIONS` (`backend/src/db/runner.js`).
- **Authentication & Authorization:** JWT access/refresh tokens (`jsonwebtoken`), `bcryptjs`, `authenticate` / `authorize` / `requireVerifiedEmail` middleware, and per-endpoint `express-rate-limit` factories (`backend/src/middleware/rateLimiter.js`).
- **Notifications:** Event-driven notification pipeline (`notification-events.js`) with `EmailNotificationHandler` supporting mock (`EMAIL_PROVIDER=mock`) and live providers, plus deterministic SHA-256 deduplication key normalization.

### 2.2 Frontend Applications (`web/apps/*` & `web/packages/*`)

- **Apps:** `@troublefree/admin-web`, `@troublefree/agency-web`, `@troublefree/traveller-web` (React + Vite `v5.4.21`).
- **Shared Packages:** `@troublefree/api-client`, `@troublefree/config`, `@troublefree/i18n` (EN/TR), `@troublefree/types`, `@troublefree/ui`.
- **Static Checks:** `npm run lint` passes across all 9 workspaces with **0 errors** (182 warnings in `traveller-web`, 1 warning in `i18n`, minor unused-var warnings in `backend`).
- **Production Bundles:** All three Vite production builds succeed cleanly; bundle chunks >500 kB (`admin-web` index/vendor-react, `agency-web` index, `traveller-web` index) emit standard Rollup chunk-size notices.

---

## 3. Remaining Non-Blocking Observations

1. **DB-Dependent Tests Placed Under `backend/tests/unit/`:**
   - `announcements.test.js`, `phase3_partner_quotations.test.js`, `phase4_booking_commission_payments.test.js`, and `phase5_e2e_security_staging_audit.test.js` reside in `backend/tests/unit/` but require a live MySQL connection. Furthermore, `phase3_partner_quotations.test.js` and `phase5_e2e_security_staging_audit.test.js` do not import `dotenv/config`, so running them standalone without explicit `DB_*` environment variables fails with `SequelizeAccessDeniedError`.
2. **Linux-Only Staging Script Safety Tests (`staging_scripts_safety.test.js`):**
   - Spawns `bash` (`msys-2.0.dll`), which cannot run inside the restricted Windows sandbox (`0xC0000022`). Should be executed in CI/Linux or unsandboxed host environments.
3. **Production Dependency Advisories:**
   - `npm audit --omit=dev --json` reports 29 advisories (3 critical, 16 high, 10 moderate) across 409 prod dependencies (detailed in `QUOTEMETRIP_SECURITY_AUDIT.md`).
