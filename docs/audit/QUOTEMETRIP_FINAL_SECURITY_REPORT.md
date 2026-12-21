# QuoteMeTrip — Final Security Report

**Date:** 2026-12-16  
**Branch:** `release/quotemetrip-2026-12-09` (HEAD `54cc38b` + local remediation changes)  
**Commit SHA:** Uncommitted

---

## 1. Dependency Audit (`npm audit --omit=dev --json`)

- **Remediated via `npm audit fix` (no `--force`):** Reduced production vulnerabilities from **29 (3 critical, 16 high, 10 moderate)** to **6 (0 critical, 4 high, 2 moderate)**.
  - Patched: `sequelize` (`6.37.0 → 6.37.8`), `mysql2` (`3.11.0 → 3.26.7`), `dompurify` (`3.4.17 → 3.5.1`), `react-router-dom` (`7.18.4 → 7.18.7`), `ws` (`8.21.3 → 8.23.2`), `websocket-driver` (`0.7.5 → 0.8.3`), `body-parser` (`1.20.8 → 1.20.9`), `cross-spawn` (`7.0.6 → 7.1.2`), `fast-xml-parser` (`5.11.2 → 5.12.1`).
- **Remaining Advisories (Explicit Risk Acceptance Required):**
  1. `firebase@12.19.0` (4 High via `@firebase/firestore` → `@grpc/grpc-js <=1.13.5`, requires semver-major `13.5.1`). Frontends import only `firebase/app`, `firebase/messaging`, and `firebase/analytics`; Firestore/gRPC is unused.
  2. `sequelize@6.37.8` → `uuid` (`<11.1.1`, 2 Moderate `GHSA-w5hq-g745-h8pq`). No non-breaking Sequelize v6 upstream fix; `uuid.v3/v5/v6` custom `buf` API is unused.

---

## 2. Application Security Controls Verified

- Production rate limits (`100` auth, `20` registration/quote-request) remain enforced outside `NODE_ENV=test`.
- `requireVerifiedEmail` blocks unverified travellers (`403 AUTH_EMAIL_NOT_VERIFIED`).
- `db_test_guard.test.js` (`8/8`) and `database_config.test.js` (`43/43`) verify fail-closed TLS, staging, and rollback guards.
- **Deployment Status:** **NOT DEPLOYED**.
