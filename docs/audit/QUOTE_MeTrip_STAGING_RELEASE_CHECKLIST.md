# QuoteMeTrip — Staging Release Readiness Checklist

**Document:** QUOTE_MeTrip_STAGING_RELEASE_CHECKLIST.md  
**Date:** 2026-11-26  
**Auditor:** Independent Engineering Team  
**Milestone:** Post-Implementation Staging Acceptance  

---

## 1. Application Build & Runtime Verification

- [x] **Traveller Web Production Build:** `npm --prefix web/apps/traveller run build` exits with code 0.
- [x] **Agency Web Production Build:** `npm --prefix web/apps/agency run build` exits with code 0.
- [x] **Admin Web Production Build:** `npm --prefix web/apps/admin run build` exits with code 0.
- [x] **Backend Boot & Model Initialization:** Sequelize initializes all 27+ models and associations with exit code 0.
- [x] **Monorepo Workspace Integrity:** Root npm workspaces resolve dependencies without conflicts.

---

## 2. Functional Acceptance

- [x] **Six Dedicated Full-Page Booking Routes:**
  - `/book/blue-cruise`: Gulet & private charter form.
  - `/book/full-turkey`: Door-to-door curated itinerary package.
  - `/book/hotels`: Complete hotel reservation form with room types & bed preferences.
  - `/book/vehicle-driver`: Private executive minivan with chauffeur.
  - `/book/guide-activities`: Ministry-licensed guides and activities.
  - `/book/airport-transfer`: Flight-tracked VIP arrivals.
- [x] **Centralized Multi-Service Quote Request 2.0:**
  - Accessible at `/book` and `/book/multi-service`.
  - Common travel info collected only once; service-specific panels mounted dynamically.
  - Generates unified quotation reference number (`QMT-YYYYMMDD-XXXX`).
- [x] **Hotel Reservation Redesign:**
  - Google Places-connected Destination Country and City.
  - Room type options (Single, Double, Twin, Triple, Family Suite, Executive Suite, Connecting, Custom).
  - Bed preference options (King, Queen, Twin Singles, Multiple Doubles, Rollaway, Crib).
  - Board basis options (Room Only, B&B, Half Board, Full Board, All-Inclusive, Ultra All-Inclusive).
  - Deduplicated date inputs between panel and common details.
- [x] **Google Places & Country Integration:**
  - `CountryAutocomplete.jsx` provides worldwide Google Places countries with fallback presets.
  - `DestinationAutocomplete.jsx` resolves structured `placeId`, `city`, `district`, `country`, and coordinates.
- [x] **Route-First Planner (`/plan-trip`):**
  - Bidirectional state compatibility with `BookingRequestContext` and `TripContext`.
  - Canonical request structure normalized for backend persistence.
- [x] **DestinationDetailPage Runtime Safety:**
  - Defensively guards `destination.popularPlaces` and `destination.bestTimeToVisit`.
  - Merges live database records with static metadata fallbacks.
- [x] **Admin Travel Services & Hero CTA Management:**
  - Live active/published toggles filter public CTAs instantly.
  - Drag-and-drop / arrow reordering updates homepage tab order.
  - Past quote requests and bookings remain intact when services are modified.

---

## 3. Security, RBAC & Data Integrity

- [x] **Authentication & Token Rotation:** 15-minute access JWT, 7-day refresh token in HttpOnly cookie.
- [x] **Role-Based Access Control:** Strict role segregation between travellers, agencies, and admins.
- [x] **IDOR Prevention:** Travellers can only access their own requests and bookings; agencies cannot access rival quotations or bookings.
- [x] **Idempotency Protection:** Client-generated idempotency keys prevent duplicate quotation submissions and double booking handoffs.
- [x] **Email Challenge Security:** 6-digit numeric OTP with SHA-256 timing-safe verification, 15-minute expiration, and rate limiting.

---

## 4. Database & Migrations

- [x] **Migration History:** All 11 migrations applied and recorded in `SequelizeMeta`.
- [x] **Hero CTA Route Migration:** `202611230001-update-hero-ctas-booking-routes.js` verified; destination URLs point to `/book/*`.
- [x] **Referential Integrity:** Foreign keys enforce cascading deletions on child items and `SET NULL` on audit snapshots.
- [x] **Financial Bounds:** Payments cannot exceed total booking amounts; refund bounds strictly enforced.

---

## 5. Deployment & Configuration Checklist

- [x] **Backend Environment:** `PORT`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` configured.
- [x] **Google Maps API:** `VITE_GOOGLE_MAPS_API_KEY` present in `web/apps/traveller/.env`.
- [x] **Email Provider:** Resend / SMTP configured in `backend/.env`.
- [x] **Reverse Proxy / CORS:** CORS configured for traveller (`:5173`), agency (`:5174`), and admin (`:5175`).
