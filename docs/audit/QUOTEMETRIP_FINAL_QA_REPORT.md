# QuoteMeTrip — Final QA Report

**Date:** 2026-12-16  
**Branch:** `release/quotemetrip-2026-12-09` (HEAD `54cc38b` + local remediation changes)  
**Commit SHA:** Uncommitted

---

## 1. Executed Test & Build Results

| Suite / Check                                                                                                                | Status      | Result                                                                              |
| ---------------------------------------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------- |
| `npm run lint` (9 workspaces)                                                                                                | **PASS**    | `0` errors                                                                          |
| `npm run build` (`admin-web`, `agency-web`, `traveller-web`)                                                                 | **PASS**    | All 3 Vite builds succeeded                                                         |
| `@troublefree/admin-web` Vitest                                                                                              | **PASS**    | `5` files, `35 / 35`                                                                |
| `@troublefree/agency-web` Vitest                                                                                             | **PASS**    | `6` files, `36 / 36`                                                                |
| `@troublefree/i18n` tests                                                                                                    | **PASS**    | `1` suite, `9 / 9`                                                                  |
| `@troublefree/traveller-web` Vitest (`--pool=forks`)                                                                         | **PASS**    | `17` files, `163 / 163`                                                             |
| `staging_scripts_safety.test.js` (Ubuntu Linux WSL2)                                                                         | **PASS**    | `13 / 13` (`18.90s`)                                                                |
| `db_test_guard.test.js`                                                                                                      | **PASS**    | `8 / 8`                                                                             |
| `database_config.test.js` (standalone)                                                                                       | **PASS**    | `43 / 43`                                                                           |
| `quote_requests.test.js` + `travel_services.test.js` (`troublefree_holiday_test`)                                            | **PASS**    | `7 / 7` + `15 / 15`                                                                 |
| Integration suites (`seeders`, `ttl-presence`, `acceptance`, `quotations`, `travel`, `messaging`, `socket`, `announcements`) | **PASS**    | `55 / 55` (`521.02s`)                                                               |
| Backend `/api/v1/health` (`PORT=5099`, `troublefree_holiday_test`)                                                           | **PASS**    | `200 OK` (`latencyMs: 27`)                                                          |
| `migrations.test.js` (`quotemetrip_migrations_test`)                                                                         | **BLOCKED** | `connect ECONNREFUSED 127.0.0.1:3307` (Docker Desktop stopped after server restart) |

---

## 2. Deployment & Risk Summary

- **Deployment Status:** **NOT DEPLOYED (NO-GO)** — blocked on `migrations.test.js` (MySQL `3307` stopped after restart) and VPS SSH timeout (`172.110.205.92:22`).
- **Held Migration:** `202611050003-add-deduplication-key-to-notifications.js` remains **HELD**.
