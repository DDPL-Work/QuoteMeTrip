# QuoteMeTrip — Production Deployment Plan

**Status:** Planning Only — Deployment & Migrations NOT Authorized.
**Target Environment:** `/opt/quotemetrip` (production), `/opt/quotemetrip-release` (release checkout), `quotemetrip-backend.service` (systemd), `troublefree_holiday` (MySQL).

---

## 1. Pre-Deployment Gates
1. **Server Info Confirmed:** OS, Node.js (`>= 24.0.0`), npm, MySQL `8.x`, disk space (`df -h`), RAM/CPU, Nginx vhosts, TLS certs, and current `/opt/quotemetrip` Git SHA.
2. **Backups Verified:** Full `/opt/quotemetrip` tarball + `mysqldump --single-transaction --routines --triggers troublefree_holiday | gzip` verified with `gzip -t`.
3. **Environment Validated (No Secrets Printed):** Verify `.env` contains `NODE_ENV=production`, `DB_*`, `DB_SSL_CA_PATH` (if remote DB), `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (`>= 32` chars), `EMAIL_PROVIDER` (`resend` or `smtp` with valid credentials), `AUTH_COOKIE_SECURE=true`, and `WEB_*_URL`.
4. **Separate Migration Approval:** Explicit approval for pending migrations (and separate explicit decision on held migration `202611050003` — keep held unless separately authorized).

## 2. Deployment Sequence
1. **Backup:** Archive `/opt/quotemetrip` and take verified `mysqldump` of `troublefree_holiday`.
2. **Prepare Release Checkout:** In `/opt/quotemetrip-release`, ensure all audited Phase 4 corrections are committed/present, run `npm ci` (backend & workspaces), and build `traveller`, `agency`, and `admin` (`npm run build`).
3. **Gated Database Migrations (Separate Authorization Required):** Inspect `SequelizeMeta` vs `backend/src/db/migrations/`, run migrations against `troublefree_holiday` (keeping `202611050003` held unless explicitly authorized with `ALLOW_HELD_MIGRATIONS=true`), and verify `SequelizeMeta` and schema columns/indexes.
4. **Switch / Update & Restart:** Sync built artifacts and backend release to `/opt/quotemetrip` (preserving `.env` and `/uploads`), run `sudo nginx -t && sudo systemctl reload nginx`, and `sudo systemctl restart quotemetrip-backend.service`.
5. **Post-Deployment Smoke Checks:**
   - `systemctl status quotemetrip-backend.service` & `journalctl -u quotemetrip-backend.service -n 100`
   - `curl -fsS http://127.0.0.1:5001/api/v1/health` and HTTPS `/health`
   - Verify Traveller, Agency, Admin portals load, login/refresh works, CORS preflight allows `Idempotency-Key` / `X-Idempotency-Key`, and non-transactional read flows succeed. (Do NOT trigger real payments, supplier bookings, or customer emails during smoke testing.)

---

## 3. Pre-Staging Gap Closure Prerequisites Added
- **Auth Session Revocation (`authenticate.js`):** In `NODE_ENV=staging` and `NODE_ENV=production`, `authenticate` enforces `User.status === 'active'` and `AuthSession.revokedAt === null` / `expiresAt > now` per request (controllable via `AUTH_ENFORCE_SESSION_CHECK`).
- **Upload Access Security (`uploadAccess.js`):** Direct `/uploads/*` requests block dangerous active extensions (`.html`, `.svg`, `.js`, `.php`, `.sh`, `.exe`, etc.) and enforce ownership/admin authorization for both `AgencyDocument` and `Attachment` records.
- **Staging Validation Gate:** Execute disposable MySQL 8.x migration recovery suite + staging UAT before requesting production deployment review.
