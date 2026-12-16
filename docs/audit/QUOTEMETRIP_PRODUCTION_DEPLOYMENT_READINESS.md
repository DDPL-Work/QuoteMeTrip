# QuoteMeTrip — Production Deployment Readiness Assessment

**Assessment Date:** 2026-12-12  
**Branch:** `release/quotemetrip-2026-12-09`  
**Overall Readiness Status:** **CONDITIONAL GO (Staging/Pre-Prod Ready; 3 Pre-Production Items Recommended)**

---

## 1. Verified Readiness Gates (Passed)

- **Monorepo Lint:** 0 errors across all 9 workspaces (`npm run lint`).
- **Frontend Production Builds:** `@troublefree/admin-web`, `@troublefree/agency-web`, and `@troublefree/traveller-web` all build cleanly with Vite `v5.4.21`.
- **Backend Core & Integration Verification:**
  - 32 pure offline unit test files: **498 / 498** passed.
  - Core integration suites against isolated MySQL 8 (`troublefree_holiday_test`): `seeders.test.js` (**3/3**), `ttl-presence.test.js` (**2/2**), `acceptance.test.js` + `quotations.test.js` (**pass**), `travel.test.js` (**7/7** including `403 AUTH_EMAIL_NOT_VERIFIED`), `messaging.test.js` + `socket.test.js` (**15/15**), `announcements.test.js` (**8/8**).
  - Backend `offerScope` null-constraint bug fixed in `quotation.service.js` (`'single_service'` default).
  - Production rate-limiters (`auth.js`, `rateLimiter.js`) and held-migration guard (`runner.js`) remain strictly enforced in `NODE_ENV=production` and `NODE_ENV=staging`.
- **Backend Startup & Health Probe:** Verified `200 OK` on `/api/v1/health` with MySQL 8 connectivity (`11ms` latency).

---

## 2. Open Items / Conditions Before Production Cutover

1. **Traveller Frontend Test Failures & Hang (Medium Priority):**
   - `home_components.test.jsx:109` (`/Full package/i` button label mismatch) and `phase6.test.jsx` (`"Quotation accepted. Your trip is booked."` text mismatch) fail against the current Traveller UI, and `booking_forms.test.jsx` hung in Vitest on Windows. Reconcile these 3 test files with the current Traveller UI before final sign-off.
2. **Production Dependency Audit (`npm audit --omit=dev`):**
   - 29 vulnerabilities (3 critical, 16 high, 10 moderate) reported in `package-lock.json` (`sequelize`, `mysql2`, `dompurify`, `firebase`, `react-router-dom`, `ws`, `websocket-driver`, `body-parser`, `cross-spawn`). Apply safe non-breaking updates (`npm audit fix`) and re-verify builds/tests prior to production deployment.
3. **Held Notification Deduplication Migration (`202611050003-add-deduplication-key-to-notifications.js`):**
   - Remains intentionally held in `HELD_MIGRATIONS`. Do **not** set `ALLOW_HELD_MIGRATIONS=true` in production without an explicit database maintenance window and deduplication pre-check on live `notifications` rows.

---

## 3. Production Deployment & Rollback Guardrails

- **No Destructive Operations:** Never run `sequelize.sync()`, `db:migrate:undo`, or `npm audit fix --force` on production.
- **Linux/VPS Validation:** Run `staging_scripts_safety.test.js` on the Linux staging host (cannot run in Windows sandbox due to `bash.exe`).
- **Existing Deployment & Rollback Runbooks:** Follow [QUOTEMETRIP_PRODUCTION_DEPLOYMENT_PLAN.md](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/docs/deployment/QUOTEMETRIP_PRODUCTION_DEPLOYMENT_PLAN.md) and [QUOTEMETRIP_ROLLBACK_AND_RECOVERY_PLAN.md](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/docs/deployment/QUOTEMETRIP_ROLLBACK_AND_RECOVERY_PLAN.md).
