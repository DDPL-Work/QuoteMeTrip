# QuoteMeTrip — Linux Staging Validation Report

**Date:** 2026-12-15  
**Linux Environment:** Native Ubuntu Linux (`WSL2` — `Linux ASHU 6.18.58.1-microsoft-standard-WSL2 #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux`, Node.js `v24.21.0`, `/usr/bin/curl`, `/usr/bin/bash`)  
**Scripts & Configs Audited:**

- [deploy-staging-vps.sh](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/scripts/deploy-staging-vps.sh)
- [rollback-staging-vps.sh](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/scripts/rollback-staging-vps.sh)
- [staging-nginx.conf](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/docs/staging-nginx.conf)
- [nginx.conf](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/docs/nginx.conf)
- [ecosystem.staging.config.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/ecosystem.staging.config.js)
- [staging_scripts_safety.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/unit/staging_scripts_safety.test.js)

---

## 1. Execution Results (`staging_scripts_safety.test.js` on Ubuntu Linux)

- **Command:** `wsl -d Ubuntu -e bash -c 'export PATH="$HOME/.nvm/versions/node/v24.21.0/bin:$PATH"; NODE_ENV=test node --test --test-concurrency=1 backend/tests/unit/staging_scripts_safety.test.js'`
- **Result:** **PASS — 13 / 13 passed, 0 failed** (`18.90s`)

### Verified Assertions (All 13 Passed)

1. `passes bash syntax check (-n) for both deploy and rollback scripts` — **PASS**
2. `aborts deployment (fail-closed) when table-count query fails instead of assuming 0 tables` — **PASS**
3. `aborts deployment when table-count query returns malformed non-numeric output` — **PASS**
4. `proceeds cleanly without mysqldump when table-count query succeeds and returns 0` — **PASS** (verified native `/usr/bin/curl` & `mockBin` resolution)
5. `aborts deployment when live SELECT DATABASE() identity check mismatches approved DB` — **PASS**
6. `aborts deployment when mysqldump fails` — **PASS**
7. `handles Nginx reload failure and removes newly created symlink when none existed originally` — **PASS**
8. `preserves original Nginx enabled-site state if reload fails` — **PASS**
9. `reports Nginx restoration failure clearly without falsely claiming recovery` — **PASS**
10. `reports changed components and safe recovery guidance on health-check failure without auto-restoring DB` — **PASS**
11. `rollback script rejects unauthorized or mismatched target database` — **PASS**
12. `rollback script handles mysql restore failure and points to pre-rollback safety snapshot` — **PASS**
13. `rollback script handles post-restore health-check failure clearly` — **PASS**

---

## 2. Static & Operational Review

- **Bash Compatibility:** `#!/usr/bin/env bash` with `set -euo pipefail`. Zero `eval`-based `.env` parsing (`dotenv.parse()` via `node -e`).
- **Permissions & Directories:** `BACKUP_DIR` `chmod 700`; SQL backups `chmod 600` with size (`>= 1024` bytes), `MySQL dump` header, and `Dump completed` footer validation.
- **Database & Migration Guards:** Rejects `prod`/`production` targets, enforces `NODE_ENV=staging` + `EXPECTED_STAGING_DB_*` + live `SELECT DATABASE()` identity check before any migration or restore.
- **Nginx & PM2 (`staging-nginx.conf` / `ecosystem.staging.config.js`):** Proxies `api-staging.quotemetrip.com` (`/`, `/socket.io/`) to `127.0.0.1:5001` (`quotemetrip-staging-api`), serves Traveller/Agency/Admin `dist/` over TLS 1.2/1.3 with HSTS and security headers.
