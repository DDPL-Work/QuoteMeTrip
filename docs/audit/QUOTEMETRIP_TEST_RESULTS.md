# QuoteMeTrip — Test & Verification Results

**Verification Date:** 2026-12-12  
**Branch:** `release/quotemetrip-2026-12-09` (HEAD `54cc38b` + local working-tree fixes)  
**Isolated Test Database:** `troublefree_holiday_test` (`127.0.0.1:3307`)  
**Production Database (`troublefree_holiday`):** Untouched

---

## 1. Static Checks & Production Builds

| Check           | Scope                                                       | Result              | Notes                                                                                                  |
| --------------- | ----------------------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------ |
| `npm run lint`  | All 9 workspaces (`backend`, 3 web apps, 5 shared packages) | **PASS (0 errors)** | Exit code 0 (`182` warnings in `traveller-web`, `1` in `i18n`, minor unused-var warnings in `backend`) |
| `npm run build` | `@troublefree/admin-web`                                    | **PASS**            | 606 modules transformed (`14.45s`)                                                                     |
| `npm run build` | `@troublefree/agency-web`                                   | **PASS**            | 597 modules transformed (`7.08s`)                                                                      |
| `npm run build` | `@troublefree/traveller-web`                                | **PASS**            | 701 modules transformed (`8.83s`)                                                                      |

---

## 2. Backend Unit & Hardening Suites

| Suite / Scope                                                                    | Command Context                                                 | Result                          | Duration                                                                                      |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------- | --------------------------------------------------------------------------------------------- |
| 32 pure offline backend unit test files                                          | `NODE_ENV=test EMAIL_PROVIDER=mock SKIP_HELD_MIGRATIONS=true`   | **498 / 498 PASS**              | `121.42s`                                                                                     |
| `database_config.test.js`                                                        | Standalone (`NODE_ENV=test`)                                    | **43 / 43 PASS**                | `2.28s`                                                                                       |
| `auth.test.js` (incl. `createRegistrationRateLimiter` 429 test)                  | Standalone (`NODE_ENV=test EMAIL_PROVIDER=mock`)                | **42 / 42 PASS**                | `4.11s`                                                                                       |
| `master_audit_hardening.test.js`                                                 | Standalone (`NODE_ENV=test SKIP_HELD_MIGRATIONS=true`)          | **21 / 21 PASS**                | `5.84s`                                                                                       |
| `phase_b5_service_scoped_quotations.test.js`                                     | Standalone (`NODE_ENV=test EMAIL_PROVIDER=mock`)                | **14 / 14 PASS**                | `10.65s`                                                                                      |
| `announcements.test.js` (DB-backed)                                              | `troublefree_holiday_test` (`DOTENV_CONFIG_PATH=backend/.env`)  | **8 / 8 PASS**                  | `16.08s`                                                                                      |
| `staging_scripts_safety.test.js`                                                 | Windows sandbox                                                 | **FAIL (1 failure)**            | Spawns `bash.exe` (`msys-2.0.dll` `0xC0000022` blocked in Windows sandbox); requires Linux/CI |
| `phase3_partner_quotations.test.js`, `phase5_e2e_security_staging_audit.test.js` | `backend/tests/unit/` (DB-dependent, no `dotenv/config` import) | **FAIL (7 + 7 DB auth errors)** | `SequelizeAccessDeniedError` without explicit `DB_*` env vars                                 |
| `phase4_booking_commission_payments.test.js`                                     | MySQL integration suite in `tests/unit/`                        | **NOT RE-RUN** in this session  | Previously passed 8/8 against staging MySQL                                                   |

---

## 3. Backend Integration Suites (`troublefree_holiday_test`)

Executed sequentially (`--test-concurrency=1`) with `NODE_ENV=test`, `DB_NAME=troublefree_holiday_test`, `DB_TEST_NAME=troublefree_holiday_test`, `SKIP_HELD_MIGRATIONS=true`, `EMAIL_PROVIDER=mock`, `DOTENV_CONFIG_PATH=backend/.env`:

| Suite                                                           | Result           | Duration  | Notes                                                                                   |
| --------------------------------------------------------------- | ---------------- | --------- | --------------------------------------------------------------------------------------- |
| `seeders.test.js`                                               | **3 / 3 PASS**   | —         | Verified `AgencyMembership` -> `MembershipPlan` teardown order                          |
| `ttl-presence.test.js`                                          | **2 / 2 PASS**   | `68.58s`  | Verified `offerScope: 'single_service'` fix & presence TTL                              |
| `acceptance.test.js` + `quotations.test.js` + `travel.test.js`  | **26 / 26 PASS** | `106.01s` | Full acceptance, quotation, and travel workflows                                        |
| `travel.test.js` (re-run after adding unverified-user 403 test) | **7 / 7 PASS**   | `7.58s`   | Confirms `403 AUTH_EMAIL_NOT_VERIFIED` for unverified users                             |
| `messaging.test.js` + `socket.test.js`                          | **15 / 15 PASS** | `85.26s`  | Messaging REST + Socket.IO room isolation                                               |
| `migrations.test.js`                                            | **NOT EXECUTED** | —         | Destructive rollback suite intentionally skipped to preserve `troublefree_holiday_test` |

---

## 4. Backend Runtime Health Check

- **Target:** `PORT=5099`, `NODE_ENV=test`, `DB_NAME=troublefree_holiday_test`, `SKIP_HELD_MIGRATIONS=true`, `EMAIL_PROVIDER=mock`
- **Probe:** `GET http://127.0.0.1:5099/api/v1/health`
- **Result:** **200 OK** (`19ms` total, `database.status: "connected"`, `latencyMs: 11`)

---

## 5. Frontend & Shared Package Tests

| Workspace                                                                     | Result                       | Duration | Notes                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------- | ---------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@troublefree/admin-web`                                                      | **5 files, 35 / 35 PASS**    | `60.94s` | Clean pass                                                                                                                                                                                                                                    |
| `@troublefree/agency-web`                                                     | **6 files, 36 / 36 PASS**    | `42.00s` | Clean pass                                                                                                                                                                                                                                    |
| `@troublefree/i18n`                                                           | **1 suite, 9 / 9 PASS**      | `1.02s`  | EN/TR catalog parity & formatting                                                                                                                                                                                                             |
| `@troublefree/traveller-web` (14 of 17 files)                                 | **14 files, 151 / 151 PASS** | —        | `auth`, `phase1_foundation`, `search_trip_integration`, `phase_b3_multi_service_drafts`, `trip`, `public`, `announcement_detail_modal`, `service_modals`, `profile`, `route_google_maps`, `quotations`, `weather`, `dashboard`, `blue_cruise` |
| `@troublefree/traveller-web` (`home_components.test.jsx` + `phase6.test.jsx`) | **9 PASS / 2 FAIL**          | `19.74s` | Pre-existing UI text/mock mismatches (`/Full package/i` in `home_components.test.jsx:109` and `"Quotation accepted. Your trip is booked."` in `phase6.test.jsx`)                                                                              |
| `@troublefree/traveller-web` (`booking_forms.test.jsx`)                       | **NOT VERIFIED**             | —        | Hung inside Vitest on Windows                                                                                                                                                                                                                 |
