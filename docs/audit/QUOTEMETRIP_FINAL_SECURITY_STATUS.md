# QuoteMeTrip — Final Dependency & Security Risk Review

**Date:** 2026-12-15  
**Audit Commands:** `npm audit --omit=dev --json`, `npm audit fix` (no `--force`)

---

## 1. Before vs. After `npm audit fix` (Production Dependencies Only)

| Metric                      | Before (`npm audit --omit=dev`) | After (`npm audit fix`, no `--force`) |
| --------------------------- | ------------------------------- | ------------------------------------- |
| Total Vulnerabilities       | **29**                          | **6**                                 |
| Critical                    | **3**                           | **0**                                 |
| High                        | **16**                          | **4**                                 |
| Moderate                    | **10**                          | **2**                                 |
| Production Packages Audited | 409                             | 398                                   |

---

## 2. Remediated Production Packages (`npm audit fix`)

- `sequelize`: `6.37.0 → 6.37.8` (**Critical SQLi resolved**)
- `mysql2`: `3.11.0 → 3.26.7` (**High auth downgrade & zlib DoS resolved**)
- `dompurify`: `3.4.17 → 3.5.1` (**High `SAFE_FOR_TEMPLATES` bypass resolved**)
- `react-router-dom`: `7.18.4 → 7.18.7` (**High `react-router` advisory resolved**)
- `ws`: `8.21.3 → 8.23.2` (**High DoS resolved**)
- `websocket-driver`: `0.7.5 → 0.8.3` (**Critical DoS resolved**)
- `body-parser`: `1.20.8 → 1.20.9` (**High DoS resolved**)
- `cross-spawn`: `7.0.6 → 7.1.2` (**Critical Windows command injection resolved**)
- `fast-xml-parser`: `5.11.2 → 5.12.1` (**Moderate ReDoS resolved**)

---

## 3. Remaining Unpatched Vulnerabilities & Risk Acceptance

### 3.1 `firebase@12.19.0` (4 High Advisories — Direct Dependency)

- **Exact Dependency Path:** `firebase@12.19.0` → `@firebase/firestore-compat` → `@firebase/firestore` → `@grpc/grpc-js <=1.13.5` (`GHSA-m9gg-hp2v-232j` High, `GHSA-f596-whhp-79r4` Low).
- **Codebase Usage Verification:**
  - Inspected all imports across `backend/src`, `web/apps/traveller/src`, `web/apps/agency/src`, and `web/apps/admin/src`.
  - Backend uses `firebase-admin` (`messaging`), not `firebase`.
  - Frontends (`traveller`, `agency`) import only `firebase/app`, `firebase/messaging` (`getMessaging`, `getToken`, `onMessage`), and `firebase/analytics`.
  - **Zero** Firestore (`firebase/firestore`, `@firebase/firestore`) or `@grpc/grpc-js` code paths are invoked by QuoteMeTrip.
- **Upgrade Assessment (`firebase@13.5.1`):**
  - Requires a semver-major upgrade (`12.x → 13.x`), which must be performed and E2E push-tested on a dedicated patch/branch rather than forced during release freeze.
- **Risk Acceptance Decision Required:** **APPROVE / ACCEPT TEMPORARY RISK** on `firebase@12.19.0` (non-exploitable because Firestore/gRPC is unused) with a scheduled post-release `firebase@13.x` upgrade ticket.

### 3.2 `sequelize@6.37.8` → `uuid` (`<11.1.1`, 2 Moderate Advisories — Transitive)

- **Exact Dependency Path:** `sequelize@6.37.8` (direct) → `uuid@^9.x` (transitive, `GHSA-w5hq-g745-h8pq` Moderate: missing buffer bounds check in `uuid.v3/v5/v6` when `buf` is provided).
- **Upstream Fix Status:** No non-breaking upstream fix exists in Sequelize v6 (`npm audit` falsely suggests downgrading to `sequelize@3.30.0`, which is incompatible and unsafe).
- **Exposure & Mitigation:** QuoteMeTrip does not pass custom `buf` buffers to `uuid.v3/v5/v6`.
- **Risk Acceptance Decision Required:** **APPROVE / ACCEPT RISK** on `sequelize@6.37.8` transitive `uuid` until a future Sequelize v7 migration.
