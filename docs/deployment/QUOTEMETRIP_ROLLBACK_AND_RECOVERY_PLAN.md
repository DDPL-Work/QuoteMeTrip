# QuoteMeTrip — Rollback and Recovery Plan

**Scope:** Recovery procedure for `/opt/quotemetrip`, `quotemetrip-backend.service`, Nginx, and `troublefree_holiday` if deployment or migrations fail.

---

## 1. Rollback Triggers
- `quotemetrip-backend.service` fails startup or `/api/v1/health` fails after restart.
- Migration failure or partial schema failure.
- 5xx error spike, authentication/RBAC regression, CORS preflight failure, or payment/commission calculation anomaly.

## 2. Application & Configuration Rollback
1. Stop backend service during restore if schema restore is needed: `sudo systemctl stop quotemetrip-backend.service`.
2. Restore previous `/opt/quotemetrip` application tarball (preserving `.env` and `/uploads`, or restoring `.env` backup if modified).
3. If Nginx configuration was modified, restore previous `/etc/nginx/sites-available/*` backup, validate with `sudo nginx -t`, and reload `sudo systemctl reload nginx`.
4. Start backend service: `sudo systemctl start quotemetrip-backend.service`.

## 3. Database Rollback & Limitations
- **Preferred Strategy (Full Backup Restore):** Restore the pre-deployment `mysqldump` (`gunzip -c db-troublefree_holiday-<timestamp>.sql.gz | mysql troublefree_holiday`).
- **Why `db:migrate:undo` Is Restricted:**
  - `202611170007` `down()` blocks revert if any `NULL` `travel_request_id` or new `ENUM` rows were created (preventing data corruption).
  - `202611180002`, `202611270001`, and `202611170006` drop columns/tables in `down()` that would discard any post-deployment records.

## 4. Recovery Validation
- Verify `systemctl status quotemetrip-backend.service` is `active (running)`.
- Verify `curl -fsS http://127.0.0.1:5001/api/v1/health` returns HTTP 200.
- Verify `SequelizeMeta` matches pre-deployment state and check `journalctl -u quotemetrip-backend.service` for clean startup.
