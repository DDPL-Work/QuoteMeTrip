# QuoteMeTrip — Final Test Results

**Date:** 2026-12-15  
**Branch:** `release/quotemetrip-2026-12-09` (HEAD `54cc38b` + local remediation changes)

---

## 1. Verified Passing Gates (Post-`npm audit fix`)

| Check                       | Scope / Command                                                                                | Status                                        | Result                                                                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Monorepo ESLint             | `npm run lint` (9 workspaces)                                                                  | **PASS**                                      | **0 errors**                                                                                                                              |
| Admin Production Build      | `npm run build` (`@troublefree/admin-web`)                                                     | **PASS**                                      | 606 modules (`17.46s`)                                                                                                                    |
| Agency Production Build     | `npm run build` (`@troublefree/agency-web`)                                                    | **PASS**                                      | 597 modules (`17.45s`)                                                                                                                    |
| Traveller Production Build  | `npm run build` (`@troublefree/traveller-web`)                                                 | **PASS**                                      | 701 modules (`18.09s`)                                                                                                                    |
| Admin Frontend Tests        | `npm run test --workspace=@troublefree/admin-web`                                              | **PASS**                                      | **5 files, 35 / 35** (`68.70s`)                                                                                                           |
| Agency Frontend Tests       | `npm run test --workspace=@troublefree/agency-web`                                             | **PASS**                                      | **6 files, 36 / 36**                                                                                                                      |
| i18n Package Tests          | `npm run test --workspace=@troublefree/i18n`                                                   | **PASS**                                      | **1 suite, 9 / 9** (`0.56s`)                                                                                                              |
| Traveller Frontend Tests    | `npx --workspace=@troublefree/traveller-web vitest run --pool=forks`                           | **PASS**                                      | **17 files, 163 / 163** (`78.90s`)                                                                                                        |
| Linux Staging Script Safety | `wsl -d Ubuntu -e bash -c '... node --test backend/tests/unit/staging_scripts_safety.test.js'` | **PASS**                                      | **13 / 13** (`18.90s`, native Ubuntu Linux WSL2)                                                                                          |
| Backend Offline Unit Tests  | `32` files in `backend/tests/unit/`                                                            | **PASS (Offline)** / **BLOCKED (6 DB cases)** | **492 / 498** (`246.72s`; 6 DB-dependent tests in `quote_requests.test.js` & `travel_services.test.js` hit `ECONNREFUSED 127.0.0.1:3307`) |
| Dependency Audit            | `npm audit --omit=dev --json`                                                                  | **PASS (0 Critical)**                         | **6 advisories** (0 critical, 4 high `firebase`, 2 moderate `sequelize`/`uuid`)                                                           |

---

## 2. Blocked Gates (Awaiting Docker Desktop / Isolated MySQL 8)

| Check                                                                                                                                                                                    | Target                        | Status      | Reason                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | ----------- | -------------------------------------------------------------------------------------- |
| Migration Rollback Suite (`migrations.test.js`)                                                                                                                                          | `quotemetrip_migrations_test` | **BLOCKED** | Docker Desktop (`docker-desktop`) stopped & MySQL unreachable on `127.0.0.1:3306–3308` |
| Post-Upgrade DB Unit & Integration Suites (`quote_requests`, `travel_services`, `seeders`, `ttl-presence`, `acceptance`, `quotations`, `travel`, `messaging`, `socket`, `announcements`) | `troublefree_holiday_test`    | **BLOCKED** | MySQL unreachable (`ECONNREFUSED 127.0.0.1:3307`)                                      |
| Backend Startup & `/api/v1/health` Probe                                                                                                                                                 | `troublefree_holiday_test`    | **BLOCKED** | MySQL unreachable (`ECONNREFUSED 127.0.0.1:3307`)                                      |
