# QuoteMeTrip — Code Corrections Implemented

All corrections below were implemented in the release checkout and verified via ESLint, offline unit/regression suites, and frontend Vite builds.

---

## 1. Booking & Booking Reference Hardening
- **`backend/src/modules/bookings/booking.service.js`**
  - Replaced `quoteRequest.userId` with `quoteRequest.travellerId ?? quoteRequest.userId` and removed silent `customerId = initiatingUserId` fallback (now fails closed with `ValidationError` if missing).
  - Added `quotation.validUntil` expiry validation and moved idempotent `existing` booking return **after** customer ownership verification.
  - Added `crypto.randomBytes` reference generation and bounded 5-attempt retry ONLY on `booking_reference` unique-constraint collisions.
  - Moved `emitNotificationEvent()` calls **after** `withTransaction(...)` commit in `initiateBookingFromQuotation`, `partnerConfirmBooking`, `partnerRejectBooking`, `updateBookingStatus`, and `recordBookingPayment`.
  - Fixed `updateBookingStatus()` authorization (`role !== 'admin'` instead of `role !== 'admin' && role !== null`) and removed non-existent `partnerRejectedAt` field.
- **`backend/src/modules/bookings/booking-handoff.service.js`**
  - Replaced undefined `BOOKING_ERROR_CODES.INVALID_TRANSITION` with `BOOKING_ERROR_CODES.INVALID_STATUS`.
  - Added bounded 5-attempt retry ONLY on `booking_reference` unique-constraint collisions.

## 2. Booking Payments & Reconciliation
- **`backend/src/modules/bookings/booking.validation.js`**
  - `validatePaymentPayload()` now rejects `NaN`, non-finite, `0`, and negative amounts (`amount <= 0`).
- **`backend/src/modules/bookings/booking.service.js` (`recordBookingPayment`)**
  - Enforced `valid.currency === bookingCurrency`, rejected non-refund payments on `rejected`/`cancelled` bookings, rejected overpayments exceeding remaining balance, and removed the no-op `booking.update` of non-existent columns.
- **`backend/src/modules/bookings/booking-payments.service.js`**
  - `createPendingBookingPayment()` rejects `rejected`/`cancelled` bookings, subtracts `totalPending` from available balance (`outstandingBalance - totalPending`), and checks `paymentType`/`paymentMethod`/`currency` on duplicate `paymentReference`.
  - `reconcileBookingPayment()` blocks completing payments on `rejected`/`cancelled` bookings or when completion would exceed `booking.totalAmount`.

## 3. Commission Module
- **`backend/src/modules/bookings/booking.service.js`**
  - Fixed `commissionType === 'fixed'` to throw `ValidationError` when `fixedCommissionAmount` is missing/invalid instead of silently falling back to percentage; preserved `0%` `commissionRate` and used `round2()`.
- **`backend/src/modules/commissions/commission.constants.js` & `commission.service.js`**
  - Added `COMMISSION_STATUSES` and `COMMISSION_TRANSITIONS`; enforced valid transitions in `updateCommissionStatus()`.
  - Preserved `0%` rate in `calculateCommission()`; validated `receivedAmount` (`0 <= receivedAmount <= expectedAmount`) and `adjustedAmount` (`>= 0`); populated `CommissionStatusHistory.amountChange`.
- **`backend/src/modules/commissions/commission.repository.js`**
  - Excluded `cancelled` and `waived` from active totals in `getCommissionSummaryData()` and fixed `outstandingAmount: 0` falsy fallback.

## 4. Auth & Notifications
- **`backend/src/modules/auth/auth.service.js`**
  - `updateProfile()` normalizes/validates email and resets `isEmailVerified = false` and `emailVerifiedAt = null` on email change.
  - `changePassword()` revokes all active refresh sessions via `repository.revokeAllUserSessions(userId)`.
- **`backend/src/modules/notifications/email-notification-handler.js`**
  - Included `QuoteRequest` (`as: 'quoteRequest'`) in `QUOTATION_SUBMITTED` / `QUOTATION_ACCEPTED` so standalone `quote_requests` quotations trigger emails; scoped unique-constraint retry lookup by `deduplicationKey`.

## 5. Migrations & Runner
- **`backend/src/db/runner.js`**: Added `HELD_MIGRATIONS` gate blocking `202611050003-add-deduplication-key-to-notifications.js` unless `ALLOW_HELD_MIGRATIONS=true`.
- **`202611050002`**: Fixed `columnName: 'user_id'` in `EXPECTED_FOREIGN_KEYS`.
- **`202611170003`**: Fixed `validateExistingColumns` object argument and replaced silent `catch` on `travel_requests.route_id` with explicit `tableExists` check.
- **`202611170007`**: Added data-preservation checks in `down()` before `NOT NULL` / `ENUM` revert.
- **`202611180002`**: Aligned `expected_amount`, `received_amount`, `outstanding_amount`, `adjusted_amount` to `DECIMAL(12, 2)` and added `describeTable` column guards.
- **`202611230001`**: Scoped `bulkUpdate` to rows still holding legacy `/travel-services/...` URLs and added `tableExists` check.
- **`202611270001`, `202611270002`, `202611270004`, `202611280001`, `202611280002`, `202611280003`**: Replaced silent early-returns on missing prerequisite tables with explicit errors; ensured `idx_bsh_service_item` via `ensureIndex` when supported.

## 6. Frontend Contract Fixes
- **`web/packages/api-client/src/index.js`**: Added `listBookingsWithPagination()`.
- **`web/apps/admin/src/pages/AdminBookingsPage.jsx`**: Fixed `{ status, reason }` payload, `pageSize: 15` + pagination metadata, `paymentType`/`paymentMethod` enums, `p.status === 'completed'` badge, and `h.reason || h.note`.
- **`web/apps/agency/src/pages/AgencyBookingsPage.jsx`**: Fixed `{ status: 'completed', reason }` payload.
- **`web/apps/admin/src/lib/api.js`**: Fixed `apiClient.http.post(...)`.
- **`web/apps/traveller/src/pages/quotation-detail.jsx`**: Wired confirmation modal, surfaced handoff errors, fixed `$0.00` formatting.
- **`web/apps/admin/src/pages/CommissionsPage.jsx`**: Replaced hardcoded `$` with currency-aware formatting and fixed `0%` rate display.

---

## 7. Pre-Staging Gap Closure Additions
- **`backend/src/modules/bookings/booking.service.js` & `booking-handoff.service.js`**
  - Extracted `createCommissionSnapshotForBooking()` and wired it into both `initiateBookingFromQuotation()` and `handoffQuoteRequestToBooking()` so every booking creates an idempotent commission snapshot without duplicates.
- **`backend/src/modules/bookings/booking-lifecycle.service.js` & `web/apps/agency/src/pages/AgencyBookingsPage.jsx`**
  - Exported `toPartnerBookingDto` for serialization testing and updated `AgencyBookingsPage.jsx` to read `commercialSnapshot.quotation.totalAmount`, `destinationsSummary`, `travelStartDate`/`travelEndDate`, and guarded `outstandingBalance` without exposing private customer PII or internal commission fields.
- **`backend/src/middleware/authenticate.js`**
  - Added `createAuthenticateMiddleware()` checking `User.status === 'active'` and `AuthSession.revokedAt` / `expiresAt` in strict environments (`staging`/`production` or `AUTH_ENFORCE_SESSION_CHECK=true`), preserving fast synchronous stateless unit tests in `test`/local mode.
- **`backend/src/middleware/uploadAccess.js`**
  - Blocked executable/active extensions (`.html`, `.htm`, `.svg`, `.js`, `.php`, `.sh`, `.exe`, `.bat`, etc.) from direct serving, added `Attachment` lookup alongside `AgencyDocument`, and normalized leading-slash path matching.
- **`202611170005`, `202611180001`, `202611180003`**
  - Added prerequisite `tableExists` checks, `validateExistingColumns` on existing tables, `ensureIndex` idempotency, and non-empty-table protection in `down()`.

---

## 8. Steps 1–3 Hardening & Legacy Payment Compatibility Plan
- **`PAY-01` ([booking-payments.service.js](file:///C:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/src/modules/bookings/booking-payments.service.js)):** `createPendingBookingPayment()` now throws `ConflictError` when `idempotencyKey` is reused with a different `amount`, `currency`, `paymentType`, or `paymentMethod`.
- **`CR-01` & `CR-02` ([booking-change-requests.service.js](file:///C:/Users/ashish%20kathait/Downloads/troublefree-holiday/backend/src/modules/bookings/booking-change-requests.service.js)):**
  - Approved `modification` requests validate and apply structured operational fields (`startDate`, `endDate`, `durationDays`, `passengerCount`, `destinationCity`, operational notes) onto `BookingServiceItem` / `Booking` while keeping pricing and commission unchanged, recording `beforeValues`/`afterValues` in `BookingStatusHistory.metadata`.
  - Approved full `cancellation` sets `Booking.cancelledAt` and cancels eligible unpaid `Commission` (`pending`/`confirmed`/`invoiced`) with `CommissionStatusHistory` (never overwriting `paid` commissions). Approved single-item cancellation preserves the commission amount and flags it for manual review.
- **Frontend & ESLint Fixes:**
  - `CommissionsPage.jsx` now renders server-driven pagination controls; `TravellerBookingsPage.jsx` displays `detailLoading` state, replaces `alert()` with inline error state, and passes `travelRequestId` / `quoteRequestId` accurately; all `11` pre-existing ESLint errors across `traveller` (`search-trip-mapping.js`, `public-api.js`) and `agency` (`firebase-messaging-sw.js`) are resolved.
- **Legacy Payment Endpoint Compatibility & Deprecation Plan:**
  - Legacy `POST /api/v1/bookings/:id/payments` (`recordBookingPayment`) is retained temporarily for backward compatibility with `AdminBookingsPage.jsx` and existing Phase 4 tests.
  - **Migration Path:** (1) Update `AdminBookingsPage.jsx` to call `POST /api/v1/bookings/:id/payments/pending` followed by `POST /api/v1/bookings/:id/payments/:paymentId/reconcile` (two-step manual verification matching the traveller-direct-to-agency payment model); (2) emit `Deprecation` / `Sunset` response headers on legacy `POST /api/v1/bookings/:id/payments`; (3) remove legacy `recordBookingPayment` only after confirming zero callers in staging/production logs.
