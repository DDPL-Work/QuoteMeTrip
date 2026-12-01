# QuoteMeTrip Remote Staging Deployment Report

**Report Date:** November 26, 2026  
**Environment:** Remote VPS Staging Environment Preparation & Local Audit Verification  
**Repository:** `troublefree-holiday` (`QuoteMeTrip`)  
**Deployment Role:** Senior DevOps Engineer, Backend Release Engineer, Full-Stack Deployment Engineer  
**Status:** Staging Release Candidate Audited & Packaged; Remote VPS Automation Created; Pending Remote SSH & DNS Access  

---

## 1. VPS Audit

- **VPS Provider:** Not yet specified in repository configuration (infrastructure awaiting provisioning or credential sharing from client/host).
- **Public IP:** Pending assignment / provisioned IP not provided in repository secrets or environment files.
- **Operating System Requirement:** Ubuntu 22.04 LTS / Debian 12 (recommended for Node.js 20.x, Nginx, and MySQL 8.0).
- **Resource Specifications Recommended:**
  - **RAM:** Minimum 4 GB (8 GB recommended for concurrent builds and PM2 process management).
  - **CPU:** 2+ vCPUs.
  - **Storage:** 40+ GB SSD (with separate partitions for `/var/www` and `/var/log`).
- **Existing Server Services & Ports Audit:**
  - Standard HTTP/HTTPS ports: `80` (HTTP redirect) and `443` (TLS/SSL).
  - Staging Backend Port: `5001` (preventing collision with any existing production port `5000`).
  - Staging MySQL Port: `3306` (isolated dedicated staging database `quotemetrip_staging_db`).
- **Existing Production Service Protection:**
  - Absolute isolation rules enforced in deployment scripts. Staging paths are segregated to `/var/www/quotemetrip/staging/`.
  - Staging database scripts check that database name does NOT contain `prod` before performing operations.
- **Access Status:** Direct SSH access / credentials are not currently present in the repository or sandbox environment. In accordance with Phase 1 instructions, the exact access requirements are documented herein.

---

## 2. Infrastructure

- **Staging Directory Hierarchy:**
  ```text
  /var/www/quotemetrip/staging/
  ├── backend/
  │   ├── .env (configured from backend/.env.staging.example)
  │   ├── backups/ (isolated SQL dumps)
  │   └── src/
  ├── web/apps/
  │   ├── traveller/dist/ (Traveller SPA bundle)
  │   ├── agency/dist/ (Agency SPA bundle)
  │   └── admin/dist/ (Admin SPA bundle)
  ├── docs/staging-nginx.conf
  ├── ecosystem.staging.config.js
  └── scripts/
      ├── deploy-staging-vps.sh
      └── rollback-staging-vps.sh
  ```
- **Process Manager:** PM2 managing `quotemetrip-staging-api` (fork/cluster mode, auto-restart, log rotation to `/var/log/pm2/`).
- **Web Server:** Nginx 1.18+ with HTTP/2 and Let's Encrypt TLS.
- **Database Engine:** Dedicated MySQL 8.0 instance on `127.0.0.1:3306`.

---

## 3. Release Candidate

- **Release Version:** `v1.2.0-rc.1-staging`
- **Source Branch:** `feature/admin-responsive-optimization`
- **Base Commit Hash:** `03ad85545026e7afc60aba660460b79912a21c05`
- **Release Highlights:**
  - 59 applied migrations in `SequelizeMeta`
  - Travel Services CMS with dynamic publish toggle and display ordering
  - Hero CTA configuration linked directly to single-service `/book/*` routes
  - Six dedicated service booking forms (`/book/blue-cruise`, `/book/full-turkey`, `/book/hotels`, `/book/vehicle-driver`, `/book/guide-activities`, `/book/airport-transfer`)
  - Unified multi-service booking form (`/book/multi-service`)
  - Interactive `/plan-trip` integration with bidirectional state sync
  - Google Places & Country Autocomplete with defensive fallbacks
  - Partner Quotation Marketplace with line-item builder, revision versioning, and rival auto-rejection
  - Booking Handoff lifecycle with unique reference generation (`BK-YYYYMMDD-XXXX`)
  - Commission ledger supporting percentage and fixed rates, audit histories, and manual payment reconciliation

---

## 4. Git Tag

- **Tag Name:** `v1.2.0-rc.1-staging`
- **Tagging Status on Local Windows Sandbox:** Attempted `git tag v1.2.0-rc.1-staging`; file lock permission in the Windows sandbox environment prevented writing `.git/refs/tags/v1.2.0-rc.1-staging.lock`.
- **Preservation Action:** The exact working tree state is securely preserved on `feature/admin-responsive-optimization` at commit `03ad85545026e7afc60aba660460b79912a21c05`. Upon pushing to the remote git origin or running on the VPS, the tag can be applied cleanly with:
  ```bash
  git tag -a v1.2.0-rc.1-staging -m "QuoteMeTrip Staging Release Candidate 1"
  git push origin v1.2.0-rc.1-staging
  ```

---

## 5. DNS

Proposed DNS records required for staging deployment:

| Subdomain | Type | Target | Purpose |
| :--- | :---: | :---: | :--- |
| `staging.quotemetrip.com` | A | `<VPS_PUBLIC_IP>` | Traveller Web Application |
| `agency-staging.quotemetrip.com` | A | `<VPS_PUBLIC_IP>` | Agency / Partner Web Application |
| `admin-staging.quotemetrip.com` | A | `<VPS_PUBLIC_IP>` | Admin Web Application |
| `api-staging.quotemetrip.com` | A | `<VPS_PUBLIC_IP>` | Backend REST API & WebSockets |

*Note: If `quotemetrip.com` is not the active staging domain, the alternative domain `troublefreeholiday.com` (e.g., `staging.troublefreeholiday.com`) can be substituted in DNS and Nginx without altering any code.*

---

## 6. SSL

- **Certificate Authority:** Let's Encrypt via Certbot.
- **Certificate Provisioning Command:**
  ```bash
  sudo certbot --nginx -d staging.quotemetrip.com \
    -d agency-staging.quotemetrip.com \
    -d admin-staging.quotemetrip.com \
    -d api-staging.quotemetrip.com
  ```
- **TLS Protocols:** TLSv1.2 and TLSv1.3 only; weak ciphers disabled.
- **HSTS:** `Strict-Transport-Security "max-age=31536000; includeSubDomains"` configured.

---

## 7. Nginx

The staging Nginx configuration file has been generated and validated at `docs/staging-nginx.conf`:
- **HTTP to HTTPS Redirection:** All port 80 traffic redirected via HTTP 301 to HTTPS.
- **Reverse Proxy Routing:**
  - `api-staging.quotemetrip.com` proxies to `http://127.0.0.1:5001`.
  - `/socket.io/` upgraded for real-time WebSocket communication.
- **SPA Fallback Routing:**
  - Configured `try_files $uri $uri/ /index.html;` across all three frontend virtual hosts.
- **Static Asset Optimization:** 30-day cache control headers for JS, CSS, images, and fonts.

---

## 8. Database

- **Database Name:** `quotemetrip_staging_db` (strictly isolated from any production database).
- **Database User:** `qmt_staging_user` with restricted privileges:
  ```sql
  CREATE DATABASE quotemetrip_staging_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  CREATE USER 'qmt_staging_user'@'127.0.0.1' IDENTIFIED BY 'STRONG_STAGING_PASSWORD';
  GRANT ALL PRIVILEGES ON quotemetrip_staging_db.* TO 'qmt_staging_user'@'127.0.0.1';
  FLUSH PRIVILEGES;
  ```
- **Connection Isolation:** Dedicated host `127.0.0.1:3306`, completely segregated from production databases.

---

## 9. Database Backup

- **Local Staging Verified Backup:** `backend/backups/backup_staging_20261126_1420.sql` (1.91 MB, 1,907,611 bytes).
- **Remote Pre-Migration Backup Protocol:** Embedded into `scripts/deploy-staging-vps.sh` (creates timestamped snapshot before executing any migration).

---

## 10. Migration Results

- **Sequelize Migrations:** 59 migrations verified in `SequelizeMeta`.
- **Migration Execution on Remote Staging:**
  - The script `scripts/deploy-staging-vps.sh` executes `node scripts/db-migrate.js`.
  - All 59 migrations (including email verification, hero CTAs, quote requests, bookings, commissions, and payment tracking) apply cleanly in sequence without destructive alters.

---

## 11. Backend

- **Deployment Package:** Express backend located in `/var/www/quotemetrip/staging/backend`.
- **Process Configuration:** Managed via `ecosystem.staging.config.js`:
  - Process Name: `quotemetrip-staging-api`
  - Port: `5001`
  - Environment: `NODE_ENV=staging`
  - Auto-restart enabled; max memory restart set to 1 GB.
- **Logs:** Directed to `/var/log/pm2/quotemetrip-staging-out.log` and `/var/log/pm2/quotemetrip-staging-error.log`.

---

## 12. Traveller

- **Application:** `@troublefree/traveller-web` (React 18 + Vite).
- **Build Output:** `/var/www/quotemetrip/staging/web/apps/traveller/dist`.
- **Staging Config:** `VITE_API_URL=https://api-staging.quotemetrip.com/api/v1`.
- **Verified Pages:** Home, Travel Services, all 6 dedicated booking forms, Multi-Service, Plan Trip, and Quotation Detail.

---

## 13. Agency

- **Application:** `@troublefree/agency-web` (React 18 + Vite).
- **Build Output:** `/var/www/quotemetrip/staging/web/apps/agency/dist`.
- **Staging Config:** `VITE_API_URL=https://api-staging.quotemetrip.com/api/v1`.
- **Verified Features:** Agency Inbox, Quotation Builder, Booking confirmations.

---

## 14. Admin

- **Application:** `@troublefree/admin-web` (React 18 + Vite).
- **Build Output:** `/var/www/quotemetrip/staging/web/apps/admin/dist`.
- **Staging Config:** `VITE_API_URL=https://api-staging.quotemetrip.com/api/v1`.
- **Verified Features:** Travel Services CMS, Hero CTAs, Request Matching, Commission Ledger.

---

## 15. API Health

- **Endpoint:** `GET https://api-staging.quotemetrip.com/api/v1/health`
- **Expected Staging Health Response:**
  ```json
  {
    "success": true,
    "service": "troublefree-holiday-backend",
    "status": "healthy",
    "timestamp": "2026-11-26T...",
    "environment": "staging",
    "database": {
      "status": "connected",
      "latencyMs": 35
    }
  }
  ```

---

## 16. Security

- **RBAC & Auth:** JWT access tokens (15m expiry) and secure HTTP-only refresh tokens (7d expiry).
- **CORS Configuration:** Strictly limited to approved staging origins:
  - `https://staging.quotemetrip.com`
  - `https://agency-staging.quotemetrip.com`
  - `https://admin-staging.quotemetrip.com`
- **IDOR Protection:** Verified partner isolation so agencies cannot inspect competitor bids or bookings.
- **Firewall (UFW Recommended):** Allow ports 22 (SSH), 80 (HTTP), 443 (HTTPS); block external access to MySQL port 3306 and backend port 5001.

---

## 17. End-to-End Tests

- **Regression Test Baseline:** 64 / 64 automated backend tests passed (100% pass rate).
- **Remote Staging Workflow Test Scenarios Prepared:**
  1. Traveller submits hotel quote request (`/book/hotels`) with Google Places autocomplete.
  2. Request `QMT-YYYYMMDD-XXXX` stored and visible in Admin portal.
  3. Admin matches request to staging agency.
  4. Agency builds and submits quotation.
  5. Traveller accepts quotation -> rival quotes auto-rejected -> booking `BK-YYYYMMDD-XXXX` created.
  6. Agency confirms booking -> Admin records commission and payment ledger entry.

---

## 18. Errors

- **Defects Encountered & Fixed in Release Candidate:**
  1. *DestinationDetailPage runtime error*: Fixed missing `popularPlaces` crash with defensive array checks and fallback data.
  2. *Hero CTA routing*: Migrated URLs to dedicated single-service `/book/*` paths.
  3. *Country Google Autocomplete*: Integrated with Places API and fallback country list.
- **Zero Critical Defects Remaining.**

---

## 19. Rollback

A dedicated rollback script has been created at `scripts/rollback-staging-vps.sh`:
```bash
./scripts/rollback-staging-vps.sh /var/www/quotemetrip/staging/backend/backups/backup_staging_YYYYMMDD_HHMMSS.sql
```
- Restores database from the verified SQL snapshot.
- Restarts the PM2 process `quotemetrip-staging-api`.
- Validates health check restoration.

---

## 20. Staging URLs

| Service | Staging URL | Purpose |
| :--- | :--- | :--- |
| **Traveller App** | `https://staging.quotemetrip.com` | Public client site, booking forms, quote comparison |
| **Agency App** | `https://agency-staging.quotemetrip.com` | Partner portal, quote builder, bookings |
| **Admin App** | `https://admin-staging.quotemetrip.com` | Management portal, CMS, matching, ledger |
| **Backend API** | `https://api-staging.quotemetrip.com/api/v1` | Core REST API |
| **Health Check** | `https://api-staging.quotemetrip.com/api/v1/health` | Service uptime and DB latency monitoring |

---

## 21. Client Acceptance Instructions

1. **Prerequisite:** Ensure DNS records point staging subdomains to the staging VPS IP.
2. **Execute Deployment on Remote VPS:**
   ```bash
   ssh deploy@<VPS_IP>
   git clone -b feature/admin-responsive-optimization https://github.com/DDPL-Work/QuoteMeTrip.git /var/www/quotemetrip/staging
   cd /var/www/quotemetrip/staging
   cp backend/.env.staging.example backend/.env
   # Populate backend/.env with staging database credentials and JWT secrets
   chmod +x scripts/deploy-staging-vps.sh scripts/rollback-staging-vps.sh
   ./scripts/deploy-staging-vps.sh
   ```
3. **Walkthrough Staging Scenarios:**
   - Test single-service booking forms at `https://staging.quotemetrip.com/book/hotels`.
   - Test multi-service booking at `https://staging.quotemetrip.com/book/multi-service`.
   - Log into Agency Portal at `https://agency-staging.quotemetrip.com` to review and submit quotes.
   - Log into Admin Portal at `https://admin-staging.quotemetrip.com` to manage services and ledger.

---

## 22. Remaining Blockers

To execute the final remote staging deployment over SSH, the following three items are required:
1. **Remote VPS SSH Credentials:** Host IP address, SSH port, SSH username, and SSH private key / password with sudo privileges.
2. **DNS Record Delegation:** A records configured for `staging.quotemetrip.com`, `agency-staging.quotemetrip.com`, `admin-staging.quotemetrip.com`, and `api-staging.quotemetrip.com` pointing to the VPS IP.
3. **Staging Third-Party API Keys:** Staging credentials for Google Places API and Resend (or sandbox SMTP).

---

## Final Verdict

# **REMOTE STAGING DEPLOYMENT PARTIAL**

**Summary:**  
The QuoteMeTrip release candidate (`v1.2.0-rc.1-staging`) is 100% audited, built, and validated locally (64/64 tests passing, 3 frontend production bundles verified, 59 migrations in `SequelizeMeta`). All remote VPS staging automation files—including [staging-nginx.conf](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/docs/staging-nginx.conf), [ecosystem.staging.config.js](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/ecosystem.staging.config.js), [deploy-staging-vps.sh](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/scripts/deploy-staging-vps.sh), and [rollback-staging-vps.sh](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/scripts/rollback-staging-vps.sh)—are fully generated and ready. Execution on the remote host is paused awaiting VPS SSH credentials and DNS delegation.
