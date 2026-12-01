# QuoteMeTrip — Client Staging Demonstration Walkthrough

**Document:** QUOTE_MeTrip_CLIENT_STAGING_DEMO.md  
**Audience:** Client Stakeholders & QA Verification Team  
**Date:** 2026-11-26  

---

## 1. Overview & Demonstration Objectives

This walkthrough guides client stakeholders and quality assurance teams through validating the newly implemented enhancements and end-to-end quotation marketplace workflows on the staging environment.

---

## 2. Step-by-Step Demonstration Script

### Step 1: Homepage & Admin-Controlled Hero Service Tabs
- **URL:** `http://localhost:5173/` (or staging domain)
- **Role:** Public Visitor
- **Action:**
  1. Observe the hero section displaying service tabs: "Blue Cruise", "Full Package", "Hotel Only", "Vehicle + Driver", "Guide & Activities", "Airport Transfer".
  2. Click any tab (e.g., "Hotel Only").
  3. Verify the browser navigates directly to `/book/hotels` as a dedicated, responsive full-page form (no small popup modal).
- **Admin CMS Synchronization Test:**
  1. In a separate tab, log into Admin Web (`http://localhost:5175/`).
  2. Navigate to **Travel Services CMS** -> **Hero CTAs**.
  3. Toggle "Active" to OFF for "Vehicle + Driver".
  4. Refresh the public homepage. Verify "Vehicle + Driver" is cleanly omitted from the public hero tabs.
  5. Re-enable "Vehicle + Driver" in Admin; verify it immediately reappears.

### Step 2: Hotel Reservation Dedicated Form
- **URL:** `/book/hotels`
- **Role:** Traveller
- **Action:**
  1. In **Destination Country**, begin typing (e.g., "Tur" or "Gre"). Observe Google Places Autocomplete providing country predictions with flags and country codes.
  2. In **City / Destination**, type "Bodrum" or "Istanbul". Observe Google Places Autocomplete resolving structured place data (`placeId`, formatted address, city, district).
  3. Select Check-In and Check-Out dates.
  4. Select **Room Type** (e.g., Family Suite, Connecting Rooms, Double).
  5. Select **Bed Preference** (e.g., King bed, Twin singles).
  6. Select **Board Basis** (e.g., Bed & Breakfast, All-Inclusive).
  7. Fill in traveller details and submit.
  8. Verify immediate redirection to `/book/success/QMT-YYYYMMDD-XXXX` with a generated quotation reference.

### Step 3: Centralized Multi-Service Quote Request 2.0
- **URL:** `/book` or `/book/multi-service`
- **Role:** Traveller
- **Action:**
  1. Notice the top service selector cards allowing multi-selection.
  2. Toggle on "Blue Cruise Charter" AND "Airport Transfer".
  3. Notice that common details (overall trip dates, adults, children, budget currency, contact info) are entered only once in the common section.
  4. Notice the Blue Cruise panel and Airport Transfer panel mount dynamically with their service-specific options.
  5. Review the summary in the Review & Submission card.
  6. Submit the form. Verify successful creation and unique `QMT-YYYYMMDD-XXXX` reference.

### Step 4: Route-First Master Trip Planner (`/plan-trip`)
- **URL:** `/plan-trip`
- **Role:** Traveller
- **Action:**
  1. Add multiple stops on the interactive route map (e.g., Istanbul -> Cappadocia -> Antalya).
  2. Click "Calculate Route" to compute driving distances, segments, and recommended durations.
  3. Proceed to Step 2 (Trip Details). Notice the Destination Country is Google-connected (`CountryAutocomplete`).
  4. Advance to Step 3 (Day-by-Day itinerary planner) and Step 4 (Final Review & Submission).
  5. Submit the travel request.

### Step 5: Agency Marketplace Quotation Workflow
- **URL:** `http://localhost:5174/` (Agency Portal)
- **Role:** Verified Partner Agency
- **Action:**
  1. In the Agency Inbox, observe newly matched quote requests.
  2. Open the request and click "Accept Request" or "Build Quotation".
  3. In the Quotation Builder, add structured line items:
     - Accommodation: Boutique Cave Hotel (quantity, unit price, total price).
     - Activities: Cappadocia Sunrise Balloon Flight.
     - Transport: Private Mercedes Sprinter Transfer.
  4. Enter terms, validity date (future date), and submit the quotation.
  5. Notice the server-side price calculation and quotation version (v1).

### Step 6: Traveller Quotation Comparison & Acceptance
- **URL:** `http://localhost:5173/` (Traveller Portal)
- **Role:** Traveller
- **Action:**
  1. Navigate to **My Trips** / **Quotations**.
  2. Review the partner's submitted quotation with breakdown.
  3. Click "Accept Quotation".
  4. Observe instant confirmation, request locking (rival quotes rejected), and creation of the Booking Record (`BK-YYYYMMDD-XXXX`).

### Step 7: Booking Handoff, Commission & Payment Reconciliation
- **URL:** `http://localhost:5175/` (Admin Portal)
- **Role:** Administrator
- **Action:**
  1. Navigate to **Bookings & Handoffs**. Observe the newly created booking with customer snapshot and partner details.
  2. Navigate to **Commission Ledger**. Observe the calculated commission recorded automatically.
  3. Open **Payments Ledger** for the booking.
  4. Record a manual payment (e.g., Bank Wire deposit of $1,000).
  5. Verify the remaining balance updates accurately and refund bounds prevent exceeding total received funds.
