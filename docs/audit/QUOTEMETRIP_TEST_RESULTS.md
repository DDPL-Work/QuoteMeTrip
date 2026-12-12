# QuoteMeTrip — Test & Verification Results

**Verification Scope:** Post-gap-closure verification on `main`.

---

## 1. Executed Checks & Outcomes

| Check | Command | Outcome | Notes |
| :--- | :--- | :--- | :--- |
| **Offline Backend Unit & Hardening Suites (16 files)** | `node --test backend/tests/unit/master_audit_hardening.test.js ...` | **167 / 167 Passed** (`38` suites, `0` fail, `0` skipped) | Includes 19 tests in `master_audit_hardening.test.js` (`PAY-01`, `CR-01`, `CR-02`, DTO, auth revocation, upload access, migrations). |
| **Auth Unit Suite** | `node --test backend/tests/unit/auth.test.js` | **40 / 41 Passed** (`11` suites, `1` pre-existing fail) | All `authenticate` / `optionalAuthenticate` / JWT / RBAC tests pass; pre-existing `public user mapping > exposes only safe fields` failure (`toPublicUser` includes `isEmailVerified`/`emailVerifiedAt`). |
| **Backend ESLint** | `npm --prefix backend run lint` | **Passed** (`0` errors, `52` pre-existing warnings) | Zero errors in all modified files. |
| **Frontend ESLint (`traveller`, `agency`, `admin`)** | `npm --prefix web/apps/<app> run lint` | **Passed (`0` errors across all 3 apps)** | `traveller`: `0` errors (`180` warnings); `agency`: `0` errors (`49` warnings); `admin`: `0` errors (`40` warnings). |
| **Frontend Vite Builds (`traveller`, `agency`, `admin`)** | `npm --prefix web/apps/<app> run build` | **Passed** | All 3 production bundles built cleanly. |

---

## 2. Tests Not Executed & Exact Reasons
- **Live MySQL 8.x DB Integration Tests (`announcements.test.js`, `travel_services.test.js`):** Not executed in Step 4 scope (`phase4_booking_commission_payments.test.js` and `migrations.test.js` were executed in Step 4 against isolated `qmt-staging-mysql` at `127.0.0.1:3308` — see Section 3).
- **`staging_scripts_safety.test.js`:** Not executed due to Windows sandbox MSYS2 `bash.exe` restriction (`0xC0000022`).
- **Live Browser E2E:** Not executed (no running staging/production server).

---

## 3. Step 4 — Isolated MySQL 8.x Staging Validation (`qmt-staging-mysql`, `127.0.0.1:3308`, `quotemetrip_staging_test`)
- **Container & Target:** `qmt-staging-mysql` (`mysql:8.0` / `8.0.46-1.el9`, `127.0.0.1:3308->3306/tcp`, volume `qmt-staging-mysql-data`). `tfh-mysql` (`3307`) and production databases were not accessed.
- **Permitted Migration Run (`node backend/scripts/db-migrate.js`, `NODE_ENV=staging`, `ALLOW_HELD_MIGRATIONS=""`):**
  - Applied **47 / 67** migrations (`202609230001-create-users.js` through `202611050002-create-email-verifications.js`), creating **35** tables plus `SequelizeMeta`.
  - Stopped cleanly at held migration `202611050003-add-deduplication-key-to-notifications.js` (`backend/src/db/runner.js:67`, `ALLOW_HELD_MIGRATIONS=true` required).
  - Remaining **20** migrations (`202611170001`–`202611280003`, including `bookings`, `booking_payments`, `booking_service_items`, `booking_change_requests`) remained pending behind `202611050003` with **0** partial schema changes.
- **Authorized DB-Backed Test Run (`node --test backend/tests/unit/phase4_booking_commission_payments.test.js backend/tests/integration/migrations.test.js`, `NODE_ENV=test`, `ALLOW_HELD_MIGRATIONS=""`):**
  - **Result:** `0 / 44` passed (`44` failed across `3` suites).
  - `migrations.test.js` (`36` tests): `before()` dropped all tables; `migrateUp` applied `47` migrations and threw on held `202611050003`; `migrate down reverts, migrate up restores` cleanly reverted all `47` migrations and then failed `assert.strictEqual(47, 66)` before `migrateUp` could restore, leaving `quotemetrip_staging_test` with `0` applied migrations (only `SequelizeMeta` and `_migration_column_ownership`), causing the `33` recovery tests to fail on missing `translation_cache` / `travel_guide_articles`.
  - `phase4_booking_commission_payments.test.js` (`8` tests): Failed in `beforeEach` (`Table 'quotemetrip_staging_test.agency_profiles' doesn't exist`) because `migrations.test.js` had reverted the schema (and `202611170001`–`202611280003` are blocked behind held `202611050003` without `ALLOW_HELD_MIGRATIONS=true`).
