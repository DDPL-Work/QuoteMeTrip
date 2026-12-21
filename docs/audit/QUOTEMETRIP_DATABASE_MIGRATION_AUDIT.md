# QuoteMeTrip — Database & Migration Audit

**Date:** 2026-12-12  
**Target Audited:** Isolated local MySQL 8 test database `troublefree_holiday_test` (`127.0.0.1:3307`)  
**Production Database (`troublefree_holiday`):** Untouched / not accessed.

---

## 1. Migration Inventory & Policy

- **Total Migration Files:** `66` (`202609230001-create-users.js` through `202611280003-extend-booking-status-histories-b7.js`).
- **Schema Management:** Versioned Sequelize migrations tracked via `SequelizeMeta`. `sequelize.sync()` (`alter` / `force`) is prohibited.
- **Held Migration:** `202611050003-add-deduplication-key-to-notifications.js` remains explicitly held in `HELD_MIGRATIONS` (`backend/src/db/runner.js`).
  - In `NODE_ENV=production` or `NODE_ENV=staging`: `migrateUp()` throws unless `ALLOW_HELD_MIGRATIONS=true` is explicitly authorized (ignoring `SKIP_HELD_MIGRATIONS`).
  - In `NODE_ENV=test`: `SKIP_HELD_MIGRATIONS=true` permits skipping the held migration for isolated test runs.

---

## 2. Schema-Code Alignment Findings

1. **`quotations.offer_scope` (`202611270004-add-offer-scope-to-quotations.js`):**
   - Column is defined as `ENUM('single_service', 'multi_service', 'consolidated')`, `allowNull: false`, `defaultValue: 'single_service'`.
   - `Quotation.js` model matches (`allowNull: false, defaultValue: 'single_service'`).
   - **Fixed Mismatch:** `quotation.service.js` previously passed `null` when `input.offerScope` was omitted, causing MySQL `notNull Violation` on classic `TravelRequest` quotations. Corrected to default to `'single_service'`.

2. **Seeder Foreign-Key Integrity (`seeders.test.js`):**
   - `agency_memberships` holds a foreign key to `membership_plans`. Cleanup and undo operations must delete `AgencyMembership` rows prior to `MembershipPlan` rows.

3. **Isolated Test Database Verification (`troublefree_holiday_test`):**
   - Backend startup probe (`PORT=5099`, `NODE_ENV=test`, `DB_NAME=troublefree_holiday_test`) connected cleanly (`database.status: "connected"`, `latencyMs: 11`).
   - Integration suites (`seeders.test.js`, `ttl-presence.test.js`, `acceptance.test.js`, `travel.test.js`, `quotations.test.js`, `messaging.test.js`, `socket.test.js`, `announcements.test.js`) all executed against `troublefree_holiday_test` and passed 100%.

4. **Destructive Migration Rollback Suite (`migrations.test.js`):**
   - **NOT EXECUTED** against `troublefree_holiday_test` in this session to preserve the populated test schema, as `migrations.test.js` performs destructive `migrateDown` rollbacks. Requires a separate disposable `DB_MIGRATIONS_TEST_NAME` database.
