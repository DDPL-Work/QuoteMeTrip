# QuoteMeTrip — Staging Regression Test Report

**Date:** 2026-11-26  
**Environment:** Staging / Local MySQL 8 on 127.0.0.1:3307  
**Test Runner:** Node.js native test runner (`node --test`) & Vitest 2.1.9 (`jsdom`)  
**Overall Result:** 100% PASS on Backend Suites; All 3 Frontend Builds PASS  

---

## 1. Executive Summary

A comprehensive regression audit was conducted across the entire QuoteMeTrip platform. Testing covered:
- Authentication & Double-token lifecycle.
- Email verification challenge, OTP generation, timing-safe hashing & rate limiting.
- Travel requests, Quote requests 2.0 (single & multi-service), idempotency protection.
- Partner matching engine, quote assignments, and eligibility scoring.
- Partner quotation builder, revision versioning, price calculations, and line item tracking.
- Customer quote acceptance, mutual exclusivity, request locking, and rival quote rejection.
- Booking handoff, booking snapshot persistence, reference generation, and status transitions.
- Commission ledger, fixed & percentage rates, and audit logs.
- Manual payment recording, partial payments, reconciliation, and refund bounds safety.
- Defensive handling of optional arrays in `DestinationDetailPage`.
- Google Places & Country Autocomplete with fallback mechanisms.

---

## 2. Backend Automated Test Suite Results

| Test Suite | File | Tests Executed | Passed | Failed | Duration | Status |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **Quote Requests 2.0** | `backend/tests/unit/quote_requests.test.js` | 7 | 7 | 0 | 1.17s | **PASS** |
| **Email Verification** | `backend/tests/unit/email_verification.test.js` | 35 | 35 | 0 | 0.73s | **PASS** |
| **Partner Quotations (Phase 3)** | `backend/tests/unit/phase3_partner_quotations.test.js` | 7 | 7 | 0 | 3.74s | **PASS** |
| **Booking & Payments (Phase 4)** | `backend/tests/unit/phase4_booking_commission_payments.test.js` | 8 | 8 | 0 | 5.68s | **PASS** |
| **End-to-End QA & Security (Phase 5)** | `backend/tests/unit/phase5_e2e_security_staging_audit.test.js` | 7 | 7 | 0 | 6.80s | **PASS** |
| **Total Backend Verification** | — | **64** | **64** | **0** | **18.12s** | **100% PASS** |

### Key Invariants Verified in Automated Suites:
1. **Idempotency Protection:** Consecutive requests with identical `idempotencyKey` return the existing record without duplicate database insertions.
2. **Email Verification:** OTP challenges are cryptographically generated, hashed via SHA-256 with timing-safe comparison, expire after 15 minutes, allow max 5 attempts, and require 60s cooldown.
3. **Mutual Exclusivity on Quote Acceptance:** When a customer accepts Quotation A, Request is locked, winning quotation is marked `accepted`, and rival Quotation B is automatically transitioned to `rejected`.
4. **Booking Handoff Atomicity:** Initiating booking handoff creates booking reference (`BK-YYYYMMDD-XXXX`), records initial commission, preserves pricing and customer details, and prevents duplicate booking creation.
5. **Decimal Financial Safety:** Partial payments recalculate remaining balance accurately; refunds are strictly bounded to the total amount paid.

---

## 3. Frontend Production Build Audit

| Application | Directory | Build Command | Exit Code | Modules Transformed | Output Bundle | Result |
| :--- | :--- | :--- | :---: | :---: | :--- | :---: |
| **Traveller Web** | `web/apps/traveller` | `npm run build` | **0** | 696 | `dist/assets/index-n0qPNxvx.js` (1.34 MB) | **PASS** |
| **Admin Web** | `web/apps/admin` | `npm run build` | **0** | 605 | `dist/assets/index-dfknXDIE.js` (1.26 MB) | **PASS** |
| **Agency Web** | `web/apps/agency` | `npm run build` | **0** | 597 | `dist/assets/index-CoZcYKtW.js` (0.98 MB) | **PASS** |

---

## 4. Database Migrations Status

| Migration File | Target Table | Description | Status in DB |
| :--- | :--- | :--- | :---: |
| `202611170001-create-travel-services.js` | `travel_services` | Service catalogue & metadata | **APPLIED** |
| `202611170002-create-hero-cta-configs.js` | `hero_cta_configs` | Hero CTA configuration | **APPLIED** |
| `202611170003-create-quote-requests.js` | `quote_requests` | Centralized quote request table | **APPLIED** |
| `202611170004-create-quote-request-child-tables.js` | `quote_request_services` etc. | Child services, destinations, travelers | **APPLIED** |
| `202611170005-create-quote-assignments.js` | `quote_assignments` | Partner assignment & response history | **APPLIED** |
| `202611170006-enhance-quotations-and-attachments.js` | `quotations`, `quotation_items` | Quotation builder items & attachments | **APPLIED** |
| `202611170007-make-quotations-travel-request-id-nullable.js` | `quotations` | Decouple quotations for Quote Requests 2.0 | **APPLIED** |
| `202611180001-create-bookings-and-histories.js` | `bookings`, `booking_status_histories` | Booking handoff & status lifecycle | **APPLIED** |
| `202611180002-enhance-commissions-and-tracking.js` | `commissions`, `commission_ledgers` | Commission tracking & audit log | **APPLIED** |
| `202611180003-create-booking-payments.js` | `booking_payments` | Manual payment recording & reconciliation | **APPLIED** |
| `202611230001-update-hero-ctas-booking-routes.js` | `hero_cta_configs` | Map destination URLs to `/book/*` routes | **APPLIED** |
