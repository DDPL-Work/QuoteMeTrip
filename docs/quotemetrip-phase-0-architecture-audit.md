# QuoteMeTrip Multi-Service Quote Request 2.0 & Marketplace
## Phase 0 — Architecture Audit, Technical Gap Analysis & Implementation Blueprint

**Document Version:** 1.0.0  
**Date:** November 17, 2026  
**Status:** Approved for Implementation (Phase 0 Complete)  
**Target Repository:** `troublefree-holiday` (`QuoteMeTrip`)  
**Primary Authorities:** Client Specification (`quote-request-form2.pdf`), Existing Codebase (`@troublefree/backend`, `@troublefree/traveller-web`, `@troublefree/agency-web`, `@troublefree/admin-web`)

---

## 1. Executive Summary & Existing Application Architecture

QuoteMeTrip is an established, production-grade international travel marketplace connecting global travellers with verified Turkish travel agencies and licensed service providers. 

### Monorepo Architecture Overview
The repository is organized as an `npm-workspaces` monorepo:

```text
                                 ┌──────────────────────────────────────────────┐
                                 │                QuoteMeTrip                   │
                                 │                 Monorepo                     │
                                 └──────────────────────┬───────────────────────┘
                                                        │
                      ┌─────────────────────────────────┼─────────────────────────────────┐
                      │                                 │                                 │
                      ▼                                 ▼                                 ▼
           ┌──────────────────────┐          ┌──────────────────────┐          ┌──────────────────────┐
           │   Traveller Portal   │          │    Agency Portal     │          │     Admin Portal     │
           │  web/apps/traveller  │          │   web/apps/agency    │          │    web/apps/admin    │
           │  (React 18 / Vite 5) │          │  (React 18 / Vite 5) │          │ (React 18 / Vite 5)  │
           └──────────┬───────────┘          └──────────┬───────────┘          └──────────┬───────────┘
                      │                                 │                                 │
                      └────────────────────────┬────────┴─────────────────────────────────┘
                                               │ HTTP / REST (/api/v1) + WebSockets
                                               ▼
                                    ┌──────────────────────┐
                                    │   Express Backend    │
                                    │     backend/src      │
                                    │ (Node.js ES Modules) │
                                    └──────────┬───────────┘
                                               │
                      ┌────────────────────────┼────────────────────────┐
                      ▼                        ▼                        ▼
           ┌──────────────────────┐ ┌──────────────────────┐ ┌──────────────────────┐
           │      MySQL 8.0       │ │   Resend / Nodemailer│ │     Google Places    │
           │    Sequelize ORM     │ │     Transactional    │ │      Routing /       │
           │     ACID Storage     │ │         Email        │ │    Translation APIs  │
           └──────────────────────┘ └──────────────────────┘ └──────────────────────┘
```

### Architectural Realities vs. Proposed Architecture
The client's PDF proposal suggested a greenfield Next.js App Router + PostgreSQL + Prisma stack. However, the repository contains a mature, battle-tested modular monolith:
1. **Frontend:** Three separate Vite 5 + React 18 single-page applications sharing `@troublefree/ui`, `@troublefree/i18n`, and `@troublefree/api-client` packages.
2. **Backend:** An Express.js 4.21 ES-module modular monolith organized into strict business domain modules under `backend/src/modules/`.
3. **Database:** MySQL 8.0 managed via Sequelize 6.37 with 48 automated versioned migrations tracked in `SequelizeMeta`.
4. **Test Suite:** 103 backend automated tests (`node:test`) and 145 frontend automated tests (`vitest` + React Testing Library).

**Architectural Recommendation:** Rewriting or replacing the entire working monorepo to Next.js/PostgreSQL would discard months of stable development, break 248 passing automated tests, dismantle Socket.io real-time chat, and invalidate existing production deployment configs. The correct, non-destructive approach is to **implement 100% of the client's Multi-Service Quote Request 2.0 and Marketplace requirements within the existing React/Express/Sequelize architecture**, maintaining complete backwards compatibility while supporting full JSONB/relational capabilities.

---

## 2. Existing Directory Structure

### Monorepo Workspaces (`package.json`)
```text
troublefree-holiday/
├── backend/                         # Express API Modular Monolith
│   ├── scripts/                     # db-migrate, db-seed, admin-create
│   ├── src/
│   │   ├── config/                  # database.js, cors.js, env.js
│   │   ├── db/
│   │   │   ├── migrations/          # 48 versioned Sequelize migrations
│   │   │   ├── models/              # 27 Sequelize models
│   │   │   ├── runner.js            # Safe migration/seeder runner
│   │   │   └── sequelize.js         # Singleton connection pool
│   │   ├── integrations/            # email (Resend/SMTP), maps, weather
│   │   ├── middleware/              # authenticate, authorize, requireVerifiedEmail
│   │   ├── modules/                 # Modular domains (auth, quotations, etc.)
│   │   ├── routes/                  # Central API router (/api/v1)
│   │   └── server.js                # HTTP + Socket.io server bootstrapper
│   └── tests/                       # Unit & integration test suites (103 tests)
├── web/
│   ├── apps/
│   │   ├── admin/                   # Admin Portal (React 18 / Vite 5)
│   │   ├── agency/                  # Agency Portal (React 18 / Vite 5)
│   │   └── traveller/               # Traveller Portal (React 18 / Vite 5)
│   └── packages/
│       ├── api-client/              # Axios-based typed client with JWT refresh
│       ├── i18n/                    # English & Turkish locale dictionaries
│       └── ui/                      # Shared design system components & styles
└── docs/                            # Architecture and deployment specifications
```

---

## 3. Existing Database & ORM Audit

The backend uses **MySQL 8.0** with **Sequelize 6.37**. All migrations are executed sequentially in filename order and logged to `SequelizeMeta`. `sequelize.sync({ alter: true })` is strictly forbidden.

### Core Tables & Models Matrix
| Model | Table | Purpose |
| :--- | :--- | :--- |
| `User` | `users` | Accounts across traveller, agency, admin roles |
| `AgencyProfile` | `agency_profiles` | Partner agency verification, business details, tiers |
| `TravelRequest` | `travel_requests` | Existing trip requests (single packageType) |
| `TravelRequestDay` | `travel_request_days` | Day-by-day itinerary breakdown for requests |
| `TravelRequestAgency` | `travel_request_agencies` | Partner matching & assignment (`matched`, `quoted`, `declined`) |
| `Quotation` | `quotations` | Agency offers, line items, versioning (`parent_quotation_id`) |
| `QuotationItem` | `quotation_items` | Pricing line items |
| `Job` | `jobs` | Booking handoffs generated upon quotation acceptance |
| `Commission` | `commissions` | 10% platform commission records |
| `Notification` | `notifications` | Transactional email & in-app alerts with deduplication |
| `TravelGuideDestination`| `travel_guide_destinations`| Destinations CMS |

---

## 4. Existing Authentication & RBAC

1. **Authentication:**
   - Double-token architecture: Short-lived access JWT (15m) in Authorization header; long-lived refresh JWT (7d) in `HttpOnly`, `SameSite: Lax`, `Secure` cookie.
   - SHA-256 session rotation with family invalidation on reuse.
   - Dual-step email verification via cryptographically secure 6-digit OTP hashed with SHA-256 (`requireVerifiedEmail` middleware).
2. **RBAC Roles:**
   - `traveller`: Submit requests, view quotations, message agencies, accept offers, rate jobs.
   - `agency`: Onboard, submit KYC documents, receive matched leads, submit quotations, manage active bookings.
   - `admin`: Superuser access to approve agencies, view all requests, adjust commissions, manage CMS.

---

## 5. Existing Booking & Quotation Functionality

1. **Request Flow:**
   - Traveller designs a route on `/plan-trip` $\rightarrow$ creates `travel_requests` draft $\rightarrow$ submits request.
   - Auto-matching triggers via `agency-matching` module $\rightarrow$ populates `travel_request_agencies`.
2. **Quotation Flow:**
   - Agency prepares quotation with line items $\rightarrow$ submits $\rightarrow$ traveller receives notification.
   - Single acceptance rule: Traveller accepts quotation $\rightarrow$ atomic transaction transitions request to `accepted`, creates `jobs` record, creates `commissions` record, rejects competing quotes, and reveals contact details.
3. **Current Limitations:**
   - Existing `travel_requests` table assumes a single primary `package_type`. It cannot cleanly accommodate a multi-service composite request (e.g., Blue Cruise + Cappadocia Hotel + Balloon Tour + Airport Transfer) without service-specific child entities.
   - Quotation status workflow lacks explicit "Under Review" and "Offers Ready" states requested in the client specification.

---

## 6. Existing Admin Capabilities

The Admin Portal (`web/apps/admin`) currently provides:
- **Agencies Management:** Review KYC documents, approve/reject/suspend agencies with reason.
- **Travel Guide CMS:** Manage regions, destinations, and multi-language articles.
- **Operational Dashboards:** View global requests, monitor active jobs, track commissions.
- **Announcements:** Global broadcast banners with rich-text editor.
- **Gaps:** Zero CMS controls for the `/travel-services` page or the public Homepage hero CTAs.

---

## 7. Existing Service Management Implementation

- **Current Implementation:** Completely hardcoded.
  - `web/apps/traveller/src/services/public-api.js` returns a static array (`MOCK_SERVICES`) with 5 services: `private-tours`, `private-transfer`, `minibus-with-driver`, `guide`, `hot-air-balloon`.
  - `HeroSearchPanel.jsx` contains hardcoded tabs (`TravelScopeTabs.jsx`): Blue Cruise, Full Package, Hotel Only, Vehicle + Driver, Guide & Activities.
  - Clicking any service tab opens `TripRequestModal.jsx` (modal popup), which the client explicitly rejected in favor of dedicated full-page responsive forms.

---

## 8. Existing `/plan-trip` Workflow

- The master planning engine uses `TripContext.jsx` with four steps:
  1. `RoutePlanner`: Route calculation via Google Maps / OSRM routing engine.
  2. `TravelRequestForm`: General trip details, hotel requirements, driver requirements, dates, travellers.
  3. `DayPlanner`: Add, edit, remove day-by-day itinerary stops.
  4. `RequestReview`: Summary and submission.
- **Gap:** Does not yet support composing multiple independent services with service-specific dates (e.g. 4 days on a cruise followed by 3 days in a hotel).

---

## 9. Existing API Endpoints Audit

Key endpoints currently mounted under `/api/v1`:
- **Auth:** `POST /auth/login`, `POST /auth/register/traveller`, `POST /auth/register/agency`, `POST /auth/verify-email`, `POST /auth/send-verification-otp`
- **Travel Requests:** `POST /travel-requests`, `GET /travel-requests/my`, `GET /travel-requests/:id`, `PATCH /travel-requests/:id`, `POST /travel-requests/:id/submit`
- **Agency Matching:** `GET /agency/travel-requests`, `POST /agency/travel-requests/:id/decline`
- **Quotations:** `POST /agency/travel-requests/:id/quotations`, `GET /quotations/requests/:id`, `POST /quotations/:id/accept`
- **Admin:** `/admin/agencies`, `/admin/commissions`, `/admin/travel-guide`

---

## 10. Existing Integrations

1. **Google Maps / Places:** Server-side geocoding and route calculation adapters (`backend/src/integrations/maps`).
2. **Weather API:** OpenWeather API integration with caching in `weather_cache`.
3. **Email Provider:** Resend SDK with SMTP and mock fallback abstraction (`email.provider.js`, `email.service.js`).
4. **Push Notifications:** Firebase Cloud Messaging (FCM) admin SDK.
5. **Real-time Messaging:** Socket.io with in-memory / redis adapter.

---

## 11. Technical Gap Analysis Against Client PDF

| Requirement in Client PDF | Current Codebase Status | Gap & Required Implementation |
| :--- | :--- | :--- |
| **Travel Services CMS** | Hardcoded `MOCK_SERVICES` | Build `TravelService` model, Admin CRUD UI, API endpoints |
| **Hero CTA Management** | Hardcoded `TravelScopeTabs` | Build `HeroCtaConfig` table & Admin management panel |
| **No Popup Forms** | `TripRequestModal` popup modal | Build 6 dedicated responsive full-page forms |
| **Multi-Service Quote 2.0** | Single `package_type` only | Build composite request model with child service entries |
| **Unique Reference ID** | Auto-increment numeric ID | Server-side generator: `QMT-YYYY-XXXXX` format |
| **Google Places on Hotel** | Basic text input | Places Autocomplete with country-city binding |
| **Complete Package Quoting** | Line-item quotes exist | Support single comprehensive package quote covering all requested services |
| **Quotation Marketplace** | Basic single-quote view | Multi-partner side-by-side comparison & offer expiry |
| **DestinationDetailPage Error**| Runtime crash on `popularPlaces` | Resolve undefined property and region object typing |

---

## 12. Potential Breaking Changes & Safeguards

1. **TravelRequest Schema Extension:**
   - Existing single-service `travel_requests` rows must not break.
   - Solution: Keep `travel_requests` as the parent record; add `reference_number` column and create dedicated relational child tables: `quote_request_services`, `quote_destinations`, `quote_travelers`.
2. **Route Handoffs from Homepage:**
   - Existing `/plan-trip` query string links must continue to hydrate correctly.
3. **Quotation Acceptance Invariants:**
   - The established Phase 6 atomic acceptance transaction (`QUOTATION_ACCEPTED` $\rightarrow$ `Job` $\rightarrow$ `Commission`) must remain intact.

---

## 13. Proposed Database Modifications & ERD

### Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    users ||--o{ quote_requests : submits
    users ||--o{ agency_profiles : owns
    
    quote_requests ||--|{ quote_request_services : contains
    quote_requests ||--|{ quote_destinations : specifies
    quote_requests ||--o{ quote_travelers : lists
    quote_requests ||--o{ quote_assignments : matches
    quote_requests ||--o{ partner_quotes : receives
    quote_requests ||--o{ quote_status_history : tracks
    quote_requests ||--o{ bookings : results_in
    
    agency_profiles ||--o{ quote_assignments : assigned_to
    agency_profiles ||--o{ partner_quotes : prepares
    agency_profiles ||--o{ bookings : confirms
    
    partner_quotes ||--|{ quote_items : details
    partner_quotes ||--o{ bookings : accepted_as
    
    bookings ||--|| commission_records : generates
    
    travel_services ||--o{ quote_request_services : classifies
    travel_services ||--o{ hero_cta_configs : linked_to
```

### Proposed New Tables
1. **`travel_services`**:
   - `id`, `slug`, `title`, `tagline`, `description`, `icon`, `image`, `features` (JSON), `inclusions` (JSON), `exclusions` (JSON), `display_order`, `status` (`draft`, `published`, `archived`), `cta_label`, `cta_url`, `is_active`, `seo_title`, `seo_description`, timestamps.
2. **`hero_cta_configs`**:
   - `id`, `service_id`, `cta_key`, `label`, `destination_url`, `display_order`, `is_enabled`, `badge_text`, timestamps.
3. **`quote_request_services`**:
   - `id`, `quote_request_id`, `service_type` (enum), `service_id` (FK nullable), `start_date`, `end_date`, `duration_days`, `service_data` (JSON: hotel rooms, flight details, cabin type, activities), `special_requests`, timestamps.
4. **`quote_destinations`**:
   - `id`, `quote_request_id`, `country`, `city`, `place_id`, `arrival_date`, `departure_date`, `order_index`, timestamps.
5. **`quote_travelers`**:
   - `id`, `quote_request_id`, `traveler_type` (`adult`, `child`), `age`, timestamps.
6. **`quote_status_history`**:
   - `id`, `quote_request_id`, `previous_status`, `new_status`, `changed_by_user_id`, `reason`, `metadata` (JSON), `created_at`.

---

## 14. Proposed API Architecture

### New / Extended Endpoints

#### 1. Travel Services & Hero CTA CMS
- `GET /api/v1/travel-services` — Public published services listing
- `GET /api/v1/travel-services/:slug` — Public service details
- `GET /api/v1/hero-ctas` — Public active hero CTAs
- `GET /api/v1/admin/travel-services` — Admin services management list
- `POST /api/v1/admin/travel-services` — Create travel service
- `PUT /api/v1/admin/travel-services/:id` — Update travel service
- `PATCH /api/v1/admin/travel-services/:id/status` — Publish/unpublish/archive service
- `GET /api/v1/admin/hero-ctas` — Admin hero CTAs list
- `PUT /api/v1/admin/hero-ctas` — Bulk update hero CTA ordering, labels, visibility

#### 2. Multi-Service Quote Requests 2.0
- `POST /api/v1/quote-requests` — Create composite multi-service quote request
- `GET /api/v1/quote-requests/:referenceOrId` — Fetch complete composite request
- `GET /api/v1/quote-requests/my` — Customer dashboard requests
- `PATCH /api/v1/quote-requests/:id/status` — Status transition with history audit

#### 3. Marketplace & Quotations
- `GET /api/v1/agency/quote-requests` — Assigned requests inbox for partners
- `POST /api/v1/agency/quote-requests/:id/quotes` — Submit complete package quotation
- `GET /api/v1/quote-requests/:id/comparison` — Customer quotation comparison matrix
- `POST /api/v1/quote-requests/:id/accept-quote` — Booking handoff transition

---

## 15. Investigation of `DestinationDetailPage.jsx` Runtime Error

### Exact Exception & Root Cause Analysis
- **Location:** [`web/apps/traveller/src/pages/public/DestinationDetailPage.jsx`](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/web/apps/traveller/src/pages/public/DestinationDetailPage.jsx#L232)
- **Root Cause 1:** Line 232 executes `destination.popularPlaces.map(...)`. In `travel_guide_destinations`, the database schema does not store `popularPlaces`. When live destination data is fetched from the backend API via `travelGuideApi.getDestinationBySlug`, `destination.popularPlaces` is `undefined`, triggering:
  ```text
  TypeError: Cannot read properties of undefined (reading 'map')
  ```
- **Root Cause 2:** In [`services/public-api.js`](file:///c:/Users/ashish%20kathait/Downloads/troublefree-holiday/web/apps/traveller/src/services/public-api.js#L105), the API response returns `{ destination: liveItem, relatedGuides: related, services: MOCK_SERVICES }`. However, `DestinationDetailPage.jsx` destructures `const { relatedGuides, relevantServices } = data`, leaving `relevantServices` undefined.
- **Root Cause 3:** Lines 118-133 execute `destination.region.toLowerCase()`. If `region` is included as a Sequelize model object (`{ id: 1, name: 'Aegean' }`), calling `.toLowerCase()` throws a TypeError.

### Proper Architectural Fix (Phase 13)
1. Add safe array normalization: `const popularPlaces = Array.isArray(destination?.popularPlaces) ? destination.popularPlaces : [];`
2. Safe region string normalization: `const rawRegion = typeof destination?.region === 'string' ? destination.region : destination?.region?.name || '';`
3. Normalize service array property: return `relevantServices: liveItem.services || MOCK_SERVICES`.
4. Implement dedicated loading skeletons, empty states, 404 destination not found views, and an error boundary wrapper.

---

## 16. Implementation Roadmap & Execution Checklist

### Phase Breakdown

- [x] **Phase 0:** Complete Repository Audit, Architecture Blueprint & Gap Analysis
- [ ] **Phase 1:** Dynamic Travel Services Management & Hero CTA CMS (Backend models, migrations, admin CRUD, public API)
- [ ] **Phase 2:** Full-Page Individual Service Forms (6 responsive full-page forms replacing popups, Google Places city binding)
- [ ] **Phase 3:** Multi-Service Quote Request Form 2.0 (Composite multi-step form, QMT reference generator, atomic transaction)
- [ ] **Phase 4:** Complete `/plan-trip` Integration (Shared canonical request data model and bidirectional sync)
- [ ] **Phase 5:** Database Schema Finalization & Migration Verification (Incremental migrations, ERD documentation)
- [ ] **Phase 6:** Partner Matching and Assignment Engine (Multi-service criteria, admin manual overrides)
- [ ] **Phase 7:** Complete Package Quotation Model (Partner full-package quotes, line-item breakdowns, versioning)
- [ ] **Phase 8:** Partner Dashboard Enhancements (Assigned requests view, complete quotation editor)
- [ ] **Phase 9:** Customer Quotation Comparison & Selection Dashboard (Comparison matrix, offer expiry, accept CTA)
- [ ] **Phase 10:** Admin Operations Dashboard (Global filterable requests, partner reassignment, commission monitoring)
- [ ] **Phase 11:** Booking Handoff & Commission Tracking (Payment collection direct by partner, 10% platform commission)
- [ ] **Phase 12:** Status Workflow & Notification Integration (Controlled status history, deduplicated email notifications)
- [ ] **Phase 13:** DestinationDetailPage Runtime Error Fix (Safe arrays, object normalization, error boundary)
- [ ] **Phase 14:** UI/UX & Responsive Optimization (Tailwind/CSS, accessibility, no horizontal overflow)
- [ ] **Phase 15:** Security & Compliance Hardening (RBAC, SQL injection protection, rate limiting, audit logging)
- [ ] **Phase 16:** Automated Testing & Production Build Verification (Unit, integration, E2E tests, Vite build)

---
*End of Phase 0 Architecture Audit. Ready to proceed to Phase 1 upon confirmation.*
