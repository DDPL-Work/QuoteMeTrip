# QuoteMeTrip — Database Migration Audit

**Inventory:** 21 `202611*` migrations exist (`202611050001`–`202611280003`). `202611170008`, `backend/src/db/migration-guard.js`, and `backend/src/db/staging-guard.js` do not exist (staging guard is `backend/src/config/staging-guard.js`).

---

## 1. Held Migration & Runner Gate
- **Held Migration:** `202611050003-add-deduplication-key-to-notifications.js`
- **Status:** Programmatically blocked in `backend/src/db/runner.js` (`HELD_MIGRATIONS`) unless `ALLOW_HELD_MIGRATIONS=true` is explicitly provided.
- **Prerequisite:** Requires `notifications` table; drops/recreates deduplication index safely.

---

## 2. Pending / Release Migrations Classification

| Migration | Classification | Key Findings & Corrections |
| :--- | :--- | :--- |
| `202611050001` | SAFE / NON-DESTRUCTIVE (`up`) | Adds email verification columns to `users`. |
| `202611050002` | SAFE / NON-DESTRUCTIVE (`up`) | **Fixed:** `EXPECTED_FOREIGN_KEYS` used `column` instead of `columnName`. `down` drops `email_verifications`. |
| `202611050003` | REVIEW REQUIRED (HELD) | Held by `HELD_MIGRATIONS` in `runner.js`. |
| `202611170001`, `0002` | REVIEW REQUIRED | Create `travel_services` / `hero_cta_configs`; seed updates overwrite matching rows. |
| `202611170003` | REVIEW REQUIRED | **Fixed:** `validateExistingColumns` array bug and silent `catch` on `travel_requests.route_id`. |
| `202611170004` | SAFE / NON-DESTRUCTIVE (`up`) | Creates `quote_requests` child tables; `down` drops tables. |
| `202611170005` | REVIEW REQUIRED | Raw `createTable`/`addIndex` without `tableExists` guard (not retry-safe on partial failure). |
| `202611170006` | REVIEW REQUIRED | Adds columns/tables for `quotations`/`attachments`; `down` drops tables/columns without data checks. |
| `202611170007` | POTENTIALLY DESTRUCTIVE (`down`) | **Fixed `down()`:** Refuses revert if `NULL` `travel_request_id` or new `ENUM` values exist. |
| `202611180001`, `0003` | REVIEW REQUIRED | Raw `createTable`/`addIndex` for `bookings`, `booking_status_histories`, `booking_payments`. |
| `202611180002` | REVIEW REQUIRED | **Fixed:** Aligned `DECIMAL(10,2)` -> `DECIMAL(12,2)` to match `Commission.js` and added column guards. |
| `202611230001` | SAFE / NON-DESTRUCTIVE (`up`) | **Fixed:** Only updates rows still matching legacy `/travel-services/...` URLs; requires `hero_cta_configs`. |
| `202611270001`, `0002`, `0004` | REVIEW REQUIRED | **Fixed:** Missing prerequisite tables now throw explicit errors instead of silent `SequelizeMeta` success. |
| `202611270003` | SAFE / NON-DESTRUCTIVE (`up`) | Creates `quote_assignment_services` & `quotation_service_scopes`; `down` drops tables. |
| `202611280001` | REVIEW REQUIRED | **Fixed:** Missing `bookings` table throws explicit error; extends `bookings` status ENUM & `commercial_snapshot`. |
| `202611280002` | SAFE / NON-DESTRUCTIVE (`up`) | **Fixed:** Missing `bookings` throws explicit error; creates `booking_service_items` & `booking_change_requests`. |
| `202611280003` | SAFE / NON-DESTRUCTIVE (`up`) | **Fixed:** Missing `booking_status_histories` throws explicit error; ensures `idx_bsh_service_item`. |

---

## 3. Recommended Pre-Migration Strategy
1. Take a full `mysqldump --single-transaction --routines --triggers` backup before any migration.
2. Prefer backup restoration over `db:migrate:undo` for `202611170007`, `202611180002`, and `202611270001` if data has been written under new statuses or nullable `travel_request_id`.
3. Test the full `202611*` sequence on an isolated MySQL 8.x clone of the production schema before production execution.

---

## 4. Pre-Staging Gap Closure Updates (`202611170005`, `202611180001`, `202611180003`)
- **`202611170005-create-quote-assignments.js`:** Added `tableExists` prerequisite checks (`quote_requests`, `agency_profiles`), `validateExistingColumns` on existing `quote_assignments`, `ensureIndex` for all 4 indexes, and non-empty row check in `down()`.
- **`202611180001-create-bookings-and-histories.js`:** Added `tableExists` prerequisite checks (`quotations`, `agency_profiles`, `users`), `validateExistingColumns` on existing `bookings` and `booking_status_histories`, `ensureIndex` for all 7 indexes, and non-empty row check in `down()`.
- **`202611180003-create-booking-payments.js`:** Added `tableExists` prerequisite check (`bookings`), `validateExistingColumns` on existing `booking_payments`, `ensureIndex` for all 4 indexes, and non-empty row check in `down()`.
- **Disposability Note:** Live MySQL 8.x fresh/partial/recovery execution of these migrations remains to be run against an authorized disposable MySQL 8.x test container before staging/production sign-off.
