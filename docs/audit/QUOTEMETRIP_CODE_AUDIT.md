# QuoteMeTrip — Complete Code Audit

**Branch:** `main` (base `f82c55b27f379ce217ba9e9a49adcf4485d3b86f`)
**Scope:** Booking, Commission, Booking Payments, Migrations & Runner, Auth/RBAC, Notifications/Email, Frontend Integrations, and Test Coverage.

---

## 1. Severity Summary
- **Critical:** 8 findings (Booking ownership fallback, payment negative/currency/non-existent-column bugs, held migration gate missing, `202611170003` & `202611050002` validation bugs, `202611170007` unsafe rollback, `202611180002` decimal precision mismatch, `updateProfile` email-verification bypass).
- **High:** 18 findings (Divergent booking paths, fixed-commission silent fallback, over-reconciliation via `totalPending`, commission status/NaN/history gaps, silent early-returns & missing table guards in migrations, CTA overwrites, pre-commit notifications in `booking.service.js`, standalone `quote_requests` emails skipped, `changePassword` session revocation, 5 frontend contract mismatches, 4 DB/integration test gaps).
- **Medium:** 16 findings (`bookingReference` collision handling, summary including cancelled/waived commissions, `updateBookingStatus` null-role/non-existent field, `INVALID_TRANSITION` undefined constant, unsafe rollbacks, email dedup/OTP delivery handling, `uploadAccess.js` `/uploads` gap, 5 frontend UI/API mismatches, commission test gaps).
- **Low:** 6 findings (multi-partner sub-partner payment scope, duplicate reference payload check, commission summary fallback shape, admin-only `/:id` route, `requireVerifiedEmail` test hook, in-memory rate limiting / `req.user.email`).

---

## 2. Verified Facts vs. Outstanding Risks
- **Verified Facts:** All Critical/High backend booking, commission, payment, auth, notification, migration-safety, and frontend contract defects listed in `QUOTEMETRIP_CODE_CORRECTIONS.md` were directly observed in source and corrected.
- **Outstanding Risks (Not Yet Remediated / Require Separate Phase):**
  1. Legacy `POST /api/v1/bookings/initiate` (`initiateBookingFromQuotation`) and B7 `POST /api/v1/quote-requests/:quoteRequestId/booking-handoff` (`handoffQuoteRequestToBooking`) remain two distinct endpoints; consolidating them or adding `Commission` creation to B7 handoff should be reviewed with product/finance requirements.
  2. Live MySQL execution of the hardened migrations (`20261105*`–`20261128*`) and `db-migrate` against a production-like clone has not been run in this phase (prohibited without separate DB authorization).
  3. `AgencyBookingsPage.jsx` mixing `/bookings/partner/assigned` DTO with legacy fields (`totalAmount`, `customer`, `quoteRequest`) and `TravellerBookingsPage.jsx` `travelRequestId` messaging payload should be aligned in a targeted UI follow-up.
  4. `uploadAccess.js` serving non-`AgencyDocument` files under `/uploads` and `authenticate.js` stateless JWT revocation checks remain architectural items for hardening.
