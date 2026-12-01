# QuoteMeTrip Staging Deployment Safety & Code Hardening Report

**Report Date:** November 26, 2026  
**Auditor Roles:** Senior DevOps Engineer, Node.js Backend Architect, Database Migration Specialist, Security Engineer, Release Engineer  
**Repository:** `DDPL-Work/QuoteMeTrip` (`troublefree-holiday` monorepo)  
**Current Branch:** `release/quotemetrip-staging-2026-11-26`  
**Status:** Corrective Hardening & Mocked Verification Complete — Deployment NOT Executed  

---

## 1. Mandatory Execution Confirmations

- **NO DEPLOYMENT EXECUTED:** No remote server, VPS, Nginx instance, or PM2 process was contacted, deployed to, or modified.
- **NO REAL DATABASE RESTORATION PERFORMED OR TESTED:** Real database restoration against live or staging databases was NOT executed. All backup, restoration, and Nginx recovery paths were verified exclusively using isolated temporary directories and mocked CLI binaries.
- **NO GIT COMMIT / PUSH / RESET PERFORMED:** No commits, pushes, resets, or cleans were executed. All existing staged, unstaged, and untracked changes remain preserved.

---

## 2. Independent Review Findings Fixed

### 2.1 Fail-Closed Table-Count Query (`scripts/deploy-staging-vps.sh`)
- **Gap Found:** `TABLE_COUNT` previously used `2>/dev/null || echo "0"`, silently converting MySQL connection/query errors into a 0-table result.
- **Fix Applied:** Removed error suppression and `|| echo "0"`. The query now connects explicitly to `"${DB_NAME}"`, aborts immediately if `mysql` exits non-zero, and validates that `TABLE_COUNT` matches `^[0-9]+$`. Only a successful query returning `0` is treated as an empty database.

### 2.2 Explicit Database Connectivity & Target Identity (`scripts/deploy-staging-vps.sh`, `scripts/rollback-staging-vps.sh`)
- **Gap Found:** Connectivity check previously ran `SELECT 1;` without selecting the target database or verifying the connected database identity.
- **Fix Applied:** Both scripts now require `NODE_ENV=staging`, explicitly pass `"${DB_NAME}"` to `mysql`, execute `SELECT DATABASE();`, fail closed on error, and verify exact equality with `EXPECTED_STAGING_DB_NAME`.

### 2.3 Mandatory Backup & Permission Hardening (`scripts/deploy-staging-vps.sh`, `scripts/rollback-staging-vps.sh`)
- **Fix Applied:** Backups execute only after target identity verification and after frontend builds pass. Generated SQL backups and pre-rollback safety snapshots are protected with `chmod 600` inside `chmod 700` backup directories. Credentials are passed via `MYSQL_PWD` in subshells (never as CLI `-p` flags).

### 2.4 Recoverable Nginx Deployment & Symlink Preservation (`scripts/deploy-staging-vps.sh`)
- **Gap Found:** Nginx recovery previously backed up only `sites-available` and did not preserve `sites-enabled` symlink/file state or handle `systemctl reload nginx` failures.
- **Fix Applied:** Preserves original `sites-available` config and original `sites-enabled` state (`symlink`, `file`, or `none`). If either `nginx -t` or `systemctl reload nginx` fails, restores the original `sites-available` file (or removes it if none existed), restores the original `sites-enabled` symlink/file (or removes the newly created link if none existed), runs `nginx -t` on the restored config, reloads only if valid, and explicitly reports `CRITICAL` failure if restoration itself fails.

### 2.5 Partial Failure & Post-Migration State Reporting (`scripts/deploy-staging-vps.sh`)
- **Fix Applied:** Tracks `FRONTEND_BUILT`, `BACKUP_CREATED`, `MIGRATIONS_APPLIED`, `PM2_UPDATED`, and `NGINX_UPDATED`. If PM2, Nginx, or health checks fail after migrations, `report_partial_failure()` clearly lists modified components, states that no automatic database restoration was performed, and provides separate application recovery vs. explicit database restoration commands identifying the exact `BACKUP_FILE`.

### 2.6 Rollback Script Verification (`scripts/rollback-staging-vps.sh`)
- **Fix Applied:** Enforces `NODE_ENV=staging`, integer port bounds, exact `DB_NAME`/`DB_HOST`/`DB_PORT` matching, live `SELECT DATABASE()` verification, pre-restore safety snapshot (`chmod 600` + header/footer verification), post-restore table-count verification, scoped `quotemetrip-staging-api` PM2 restart, and health-check polling with recovery guidance pointing to `SAFETY_SNAPSHOT`.

---

## 3. Tests Executed & Results

All tests ran locally using mocks, temporary directories, and isolated fixtures (zero real MySQL, VPS, or Nginx usage):

1. **Mocked Deploy & Rollback Script Suite** ([backend/tests/unit/staging_scripts_safety.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/unit/staging_scripts_safety.test.js)): **13 / 13 PASSED**
   - Bash syntax check (`bash -n`) for both `deploy-staging-vps.sh` and `rollback-staging-vps.sh`
   - Table-count query failure aborts (fail-closed)
   - Invalid/non-numeric table-count output aborts
   - Table-count `0` skips `mysqldump` cleanly when query succeeds
   - Live `SELECT DATABASE()` identity mismatch aborts
   - `mysqldump` failure aborts
   - Nginx reload failure removes newly created symlink when none existed originally
   - Nginx reload failure preserves original enabled-site state
   - Nginx restoration failure reports `CRITICAL` failure without falsely claiming recovery
   - Health-check failure reports modified components and recovery guidance without auto-restoring DB
   - Rollback script rejects mismatched target database
   - Rollback script handles `mysql` restore failure and points to `pre_rollback_safety_` snapshot
   - Rollback script handles post-restore health-check failure clearly
2. **Database Config & Staging Guard Suite** ([backend/tests/unit/database_config.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/unit/database_config.test.js)): **43 / 43 PASSED**
3. **CORS Unit Suite** ([backend/tests/unit/cors.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/unit/cors.test.js)): **5 / 5 PASSED**
4. **Route & Map Provider Unit Suite** ([backend/tests/unit/route.test.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/tests/unit/route.test.js)): **47 / 47 PASSED**

**Total Executed:** **108 / 108 PASSED (0 failed, 0 skipped)**

---

## 4. Remaining Limitations & Deployment Prerequisites

### Backup & Restoration Limitations
- **Structural vs. Logical Verification:** Checking `mysqldump` exit code, file size, `MySQL dump` header, and `Dump completed` footer confirms structural completeness, **not** full logical restorability. Full restorability can only be established by executing a test restore into an isolated scratch database.
- **MySQL DDL Implicit Commit:** MySQL 8.0 DDL statements (`CREATE TABLE`, `ALTER TABLE`) commit implicitly and cannot be rolled back inside a transaction.

### Deployment Prerequisites
1. Target VPS provisioned with Node.js, npm, PM2, MySQL 8 client/server, `mysqldump`, Nginx, curl, and git.
2. `/var/www/quotemetrip/staging/backend/.env` configured with `NODE_ENV=staging` and explicit `EXPECTED_STAGING_DB_NAME`, `EXPECTED_STAGING_DB_HOST`, and `EXPECTED_STAGING_DB_PORT`.
3. Staging DNS records and SSL certificates configured prior to activating HTTPS Nginx blocks.
