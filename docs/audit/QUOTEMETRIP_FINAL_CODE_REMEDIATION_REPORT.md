# QuoteMeTrip — Final Code Remediation Report

**Date:** 2026-12-16  
**Branch:** `release/quotemetrip-2026-12-09` (HEAD `54cc38b` + local remediation changes)  
**Commit SHA:** Uncommitted (held pending blocked gates)

---

## 1. Changes Made & Files Modified

### Backend & Database Safety

- [auth.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/src/config/auth.js): `rateLimit.max` defaults to `1000` in `NODE_ENV=test`, preserving `100` in production/non-test.
- [rateLimiter.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/src/middleware/rateLimiter.js): `createRegistrationRateLimiter` and `createQuoteRequestRateLimiter` default to `1000` in `NODE_ENV=test`, preserving `20` in production/non-test.
- [quotation.service.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/src/modules/quotations/quotation.service.js): Changed `offerScope` default from `null` to `'single_service'` to satisfy `quotations.offer_scope NOT NULL`.
- [runner.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/src/db/runner.js): Added `assertRollbackTargetSafety()` to `migrateDown()` verifying `SELECT DATABASE()`, loopback host in `test`, and protecting `troublefree_holiday`, `troublefree_holiday_test`, and `production` (unless explicitly authorized).
- [db-test-guard.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/helpers/db-test-guard.js): Aligned default port fallback to `getDatabaseConfig().port || 3306`, added host/port cross-check against `getDatabaseConfig()`, and added `expectedHost`/`expectedPort` verification in `assertConnectedDatabaseIdentity()`.
- [migrations.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/integration/migrations.test.js): Passed `expectedHost` and `expectedPort` into `assertConnectedDatabaseIdentity()`.
- **Tests updated:** `auth.test.js`, `db_test_guard.test.js`, `database_config.test.js` (unchanged, verified 43/43), `master_audit_hardening.test.js`, `phase_b5_service_scoped_quotations.test.js`, `staging_scripts_safety.test.js`, `acceptance.test.js`, `messaging.test.js`, `quotations.test.js`, `seeders.test.js`, `socket.test.js`, `travel.test.js`, `ttl-presence.test.js`.

### Traveller Frontend

- [BookingRequestContext.jsx](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/web/apps/traveller/src/features/booking/BookingRequestContext.jsx): Guarded `setCommon` in contact autofill `useEffect` to return `prev` unchanged when contact values have not changed, eliminating infinite re-renders.
- **Tests updated:** `home_components.test.jsx`, `phase6.test.jsx`, `booking_forms.test.jsx`.

---

## 2. Deployment & Rollback Status

- **Deployment Status:** **NOT DEPLOYED (NO-GO)** — `migrations.test.js` and VPS SSH connectivity are currently **BLOCKED**.
- **Rollback Instructions:** Local changes are uncommitted on `release/quotemetrip-2026-12-09`; production `/opt/quotemetrip` and `troublefree_holiday` were not modified.
