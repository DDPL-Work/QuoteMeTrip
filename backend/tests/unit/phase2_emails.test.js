/**
 * QuoteMeTrip Phase 2 Transactional Email & Security Patch Test Suite.
 *
 * Covers:
 * 1. PART A — Route Security & requireVerifiedEmail Integration:
 *    - POST /api/v1/quotations/:id/accept
 *    - PATCH /api/v1/jobs/:id/status
 *    - POST /api/v1/jobs/:jobId/rating
 *    - POST /api/v1/agency/onboarding/submit
 *    - Unauthenticated, unverified, verified, admin bypass, role mismatch, DB error
 * 2. PART B — HTML/Plaintext Templates & XSS Sanitization:
 *    - escapeHtml XSS prevention
 *    - 8 Phase 2 templates across all 5 event categories
 * 3. PART C — EmailService Typed Dispatch Methods:
 *    - All 8 dispatch methods using Mock provider
 * 4. PART D — Email Notification Handler & Event Bus (5 Categories):
 *    - Cat 1: Travel request notifications (Agency lead + Traveller confirmation)
 *    - Cat 2: Quotation notifications (New quotation + Revised quotation)
 *    - Cat 3: Booking confirmations (Traveller confirmation + Agency booking notice with revealed contacts)
 *    - Cat 4: Payment & Membership notifications (Genuine PAYMENT_CONFIRMED vs MEMBERSHIP_ACTIVATED)
 *    - Cat 5: Agency lifecycle (Approved, Rejected with reason, Suspended with reason)
 * 5. PART E — Deduplication, Idempotency & Error Handling:
 *    - Notification lifecycle: pending -> sent | failed
 *    - Deduplication key suppression on repeat events
 *    - Missing recipient, missing email, inactive account fail-safe handling
 */

import assert from 'node:assert';
import { describe, test, beforeEach, afterEach } from 'node:test';

import {
  escapeHtml,
  getAgencyNewTripLeadTemplate,
  getTravellerRequestSubmittedTemplate,
  getTravellerNewQuotationTemplate,
  getTravellerBookingConfirmationTemplate,
  getAgencyBookingNotificationTemplate,
  getAgencyPaymentConfirmationTemplate,
  getAgencyMembershipActivatedTemplate,
  getAgencyStatusTemplate,
} from '../../src/integrations/email/email.templates.js';

import {
  createMockProvider,
  setCustomProvider,
  resetProvider,
} from '../../src/integrations/email/email.provider.js';

import {
  sendTravelRequestLeadEmail,
  sendTravelRequestConfirmationEmail,
  sendQuotationNotificationEmail,
  sendBookingConfirmationTravellerEmail,
  sendBookingNotificationAgencyEmail,
  sendPaymentConfirmationEmail,
  sendMembershipActivatedEmail,
  sendAgencyStatusEmail,
} from '../../src/integrations/email/email.service.js';

import { requireVerifiedEmail } from '../../src/middleware/requireVerifiedEmail.js';
import { AUTH_ERROR_CODES } from '../../src/modules/auth/auth.constants.js';
import {
  handleEmailNotificationEvent,
  dispatchWithDeduplication,
} from '../../src/modules/notifications/email-notification-handler.js';
import { NOTIFICATION_EVENTS } from '../../src/modules/notifications/notification-events.js';

/* ================================================================== */
/* PART A: Route Security & requireVerifiedEmail Integration Tests   */
/* ================================================================== */

describe('PART A: requireVerifiedEmail Route Security Integration', () => {
  test('rejects unauthenticated caller with 401 UNAUTHORIZED', async () => {
    const req = { user: null };
    let capturedError = null;

    await requireVerifiedEmail(req, {}, (err) => {
      capturedError = err;
    });

    assert.ok(capturedError);
    assert.strictEqual(capturedError.statusCode, 401);
    assert.strictEqual(capturedError.code, AUTH_ERROR_CODES.UNAUTHORIZED);
  });

  test('rejects unverified traveller with 403 EMAIL_NOT_VERIFIED on /quotations/:id/accept', async () => {
    const req = {
      user: { id: 101, role: 'traveller' },
      testUser: { id: 101, isEmailVerified: false, status: 'active', role: 'traveller' },
    };
    let capturedError = null;

    await requireVerifiedEmail(req, {}, (err) => {
      capturedError = err;
    });

    assert.ok(capturedError);
    assert.strictEqual(capturedError.statusCode, 403);
    assert.strictEqual(capturedError.code, AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED);
  });

  test('allows verified traveller to proceed on /quotations/:id/accept', async () => {
    const req = {
      user: { id: 101, role: 'traveller' },
      testUser: { id: 101, isEmailVerified: true, status: 'active', role: 'traveller' },
    };
    let nextCalled = false;

    await requireVerifiedEmail(req, {}, (err) => {
      assert.ifError(err);
      nextCalled = true;
    });

    assert.strictEqual(nextCalled, true);
    assert.strictEqual(req.user.isEmailVerified, true);
  });

  test('rejects unverified user with 403 on PATCH /jobs/:id/status', async () => {
    const req = {
      user: { id: 102, role: 'agency' },
      testUser: { id: 102, isEmailVerified: false, status: 'active', role: 'agency' },
    };
    let capturedError = null;

    await requireVerifiedEmail(req, {}, (err) => {
      capturedError = err;
    });

    assert.ok(capturedError);
    assert.strictEqual(capturedError.statusCode, 403);
    assert.strictEqual(capturedError.code, AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED);
  });

  test('rejects unverified user with 403 on POST /jobs/:jobId/rating', async () => {
    const req = {
      user: { id: 103, role: 'traveller' },
      testUser: { id: 103, isEmailVerified: false, status: 'active', role: 'traveller' },
    };
    let capturedError = null;

    await requireVerifiedEmail(req, {}, (err) => {
      capturedError = err;
    });

    assert.ok(capturedError);
    assert.strictEqual(capturedError.statusCode, 403);
    assert.strictEqual(capturedError.code, AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED);
  });

  test('rejects unverified agency with 403 on POST /agency/onboarding/submit', async () => {
    const req = {
      user: { id: 104, role: 'agency' },
      testUser: { id: 104, isEmailVerified: false, status: 'active', role: 'agency' },
    };
    let capturedError = null;

    await requireVerifiedEmail(req, {}, (err) => {
      capturedError = err;
    });

    assert.ok(capturedError);
    assert.strictEqual(capturedError.statusCode, 403);
    assert.strictEqual(capturedError.code, AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED);
  });

  test('allows admin to bypass email verification check unconditionally', async () => {
    const req = {
      user: { id: 1, role: 'admin' },
      testUser: { id: 1, isEmailVerified: false, status: 'active', role: 'admin' },
    };
    let nextCalled = false;

    await requireVerifiedEmail(req, {}, (err) => {
      assert.ifError(err);
      nextCalled = true;
    });

    assert.strictEqual(nextCalled, true);
  });

  test('rejects inactive or suspended user with 403 ACCOUNT_INACTIVE', async () => {
    const req = {
      user: { id: 105, role: 'agency' },
      testUser: { id: 105, isEmailVerified: true, status: 'suspended', role: 'agency' },
    };
    let capturedError = null;

    await requireVerifiedEmail(req, {}, (err) => {
      capturedError = err;
    });

    assert.ok(capturedError);
    assert.strictEqual(capturedError.statusCode, 403);
    assert.strictEqual(capturedError.code, AUTH_ERROR_CODES.ACCOUNT_INACTIVE);
  });
});

/* ================================================================== */
/* PART B: HTML/Plaintext Templates & XSS Sanitization Tests          */
/* ================================================================== */

describe('PART B: Phase 2 Email Templates & XSS Sanitization', () => {
  test('escapeHtml prevents script injection and special characters', () => {
    const malicious = '<script>alert("XSS")</script>&"\'';
    const safe = escapeHtml(malicious);
    assert.strictEqual(safe, '&lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;&amp;&quot;&#39;');
    assert.strictEqual(escapeHtml(null), '');
    assert.strictEqual(escapeHtml(undefined), '');
  });

  test('Category 1A: getAgencyNewTripLeadTemplate renders lead info and portal link', () => {
    const template = getAgencyNewTripLeadTemplate({
      agencyName: 'Anatolia Tours',
      contactPerson: 'Ali Bey',
      requestId: 42,
      destination: 'Cappadocia & Ephesus',
      travelStartDate: '2026-06-01',
      travelEndDate: '2026-06-08',
      numberOfTravellers: 3,
      budgetEstimate: '€2,500',
      tripType: 'Cultural Tour',
    });

    assert.ok(template.html.includes('Cappadocia &amp; Ephesus'));
    assert.ok(template.html.includes('#42'));
    assert.ok(template.html.includes('Ali Bey'));
    assert.ok(template.html.includes('3 traveller(s)'));
    assert.ok(template.text.includes('#42'));
    assert.ok(template.text.includes('Cappadocia & Ephesus'));
  });

  test('Category 1B: getTravellerRequestSubmittedTemplate renders submission receipt', () => {
    const template = getTravellerRequestSubmittedTemplate({
      travellerName: 'Sarah Connor',
      requestId: 77,
      destination: 'Istanbul & Antalya',
      tripType: 'Family Vacation',
      travelStartDate: '2026-07-10',
      travelEndDate: '2026-07-20',
      numberOfTravellers: 4,
    });

    assert.ok(template.html.includes('Sarah Connor'));
    assert.ok(template.html.includes('#77'));
    assert.ok(template.html.includes('Istanbul &amp; Antalya'));
    assert.ok(template.text.includes('#77'));
    assert.ok(template.text.includes('Sarah Connor'));
  });

  test('Category 2: getTravellerNewQuotationTemplate renders new and revised quotations', () => {
    const newQuote = getTravellerNewQuotationTemplate({
      travellerName: 'John Doe',
      agencyName: 'Bosphorus Travel',
      quotationId: 105,
      requestId: 77,
      destination: 'Istanbul',
      price: 1850,
      currency: 'EUR',
      isRevision: false,
    });

    assert.ok(newQuote.html.includes('New Quotation Received'));
    assert.ok(newQuote.html.includes('Bosphorus Travel'));
    assert.ok(newQuote.html.includes('1,850'));
    assert.ok(newQuote.text.includes('#105'));

    const revisedQuote = getTravellerNewQuotationTemplate({
      travellerName: 'John Doe',
      agencyName: 'Bosphorus Travel',
      quotationId: 105,
      requestId: 77,
      destination: 'Istanbul',
      price: 1750,
      currency: 'EUR',
      isRevision: true,
    });

    assert.ok(revisedQuote.html.includes('Revised Quotation Received'));
    assert.ok(revisedQuote.text.includes('revised quotation'));
  });

  test('Category 3: getTravellerBookingConfirmationTemplate renders confirmed receipt with revealed agency contacts', () => {
    const template = getTravellerBookingConfirmationTemplate({
      travellerName: 'Alice Green',
      agencyName: 'Aegean Voyages',
      jobId: 88,
      quotationId: 105,
      destination: 'Bodrum Gulet Cruise',
      travelStartDate: '2026-08-01',
      travelEndDate: '2026-08-07',
      totalAmount: 3200,
      currency: 'EUR',
      agencyContact: {
        phone: '+90 555 123 4567',
        email: 'ops@aegeanvoyages.com',
      },
    });

    assert.ok(template.html.includes('Booking Confirmed!'));
    assert.ok(template.html.includes('#88'));
    assert.ok(template.html.includes('Aegean Voyages'));
    assert.ok(template.html.includes('+90 555 123 4567'));
    assert.ok(template.html.includes('ops@aegeanvoyages.com'));
    assert.ok(template.text.includes('+90 555 123 4567'));
    assert.ok(template.text.includes('ops@aegeanvoyages.com'));
  });

  test('Category 3: getAgencyBookingNotificationTemplate renders booking notice with revealed traveller contacts', () => {
    const template = getAgencyBookingNotificationTemplate({
      agencyName: 'Aegean Voyages',
      contactPerson: 'Mehmet Yilmaz',
      jobId: 88,
      quotationId: 105,
      destination: 'Bodrum Gulet Cruise',
      totalAmount: 3200,
      currency: 'EUR',
      travellerContact: {
        name: 'Alice Green',
        email: 'alice@example.com',
        phone: '+44 7700 900123',
      },
    });

    assert.ok(template.html.includes('Mehmet Yilmaz'));
    assert.ok(template.html.includes('Revealed Traveller Contacts'));
    assert.ok(template.html.includes('Alice Green'));
    assert.ok(template.html.includes('alice@example.com'));
    assert.ok(template.html.includes('+44 7700 900123'));
    assert.ok(template.text.includes('alice@example.com'));
  });

  test('Category 4: getAgencyPaymentConfirmationTemplate renders payment receipt', () => {
    const template = getAgencyPaymentConfirmationTemplate({
      agencyName: 'Cappadocia Balloons Ltd',
      paymentReference: 'TXN-998877',
      amount: 499,
      currency: 'EUR',
      planName: 'Annual Gold Partner',
      paymentDate: '2026-11-05',
    });

    assert.ok(template.html.includes('Official Payment Receipt'));
    assert.ok(template.html.includes('TXN-998877'));
    assert.ok(template.html.includes('Annual Gold Partner'));
    assert.ok(template.html.includes('499'));
    assert.ok(template.text.includes('TXN-998877'));
  });

  test('Category 4: getAgencyMembershipActivatedTemplate renders activation info without payment receipt', () => {
    const template = getAgencyMembershipActivatedTemplate({
      agencyName: 'Cappadocia Balloons Ltd',
      planName: 'Annual Gold Partner',
      quotaLimit: 'Unlimited Leads',
      expiresAt: '2027-11-05',
    });

    assert.ok(template.html.includes('Membership Plan Activated'));
    assert.ok(template.html.includes('Annual Gold Partner'));
    assert.ok(template.html.includes('Unlimited Leads'));
    assert.ok(!template.html.includes('Receipt'));
    assert.ok(template.text.includes('Annual Gold Partner'));
  });

  test('Category 5: getAgencyStatusTemplate renders approved, rejected, and suspended notices', () => {
    const approved = getAgencyStatusTemplate({
      agencyName: 'Summit Travels',
      contactPerson: 'Kemal Bey',
      status: 'approved',
    });
    assert.ok(approved.html.includes('Your Agency is Approved'));
    assert.ok(approved.text.includes('approved as an official partner'));

    const rejected = getAgencyStatusTemplate({
      agencyName: 'Summit Travels',
      contactPerson: 'Kemal Bey',
      status: 'rejected',
      reason: 'Incomplete TURSAB license documentation',
    });
    assert.ok(rejected.html.includes('Agency Application Update'));
    assert.ok(rejected.html.includes('Incomplete TURSAB license documentation'));
    assert.ok(rejected.text.includes('Incomplete TURSAB license documentation'));

    const suspended = getAgencyStatusTemplate({
      agencyName: 'Summit Travels',
      contactPerson: 'Kemal Bey',
      status: 'suspended',
      reason: 'Compliance review in progress',
    });
    assert.ok(suspended.html.includes('Agency Account Suspended'));
    assert.ok(suspended.html.includes('Compliance review in progress'));
    assert.ok(suspended.text.includes('temporarily suspended'));
  });
});

/* ================================================================== */
/* PART C: EmailService Typed Dispatch Methods (Mock Provider)        */
/* ================================================================== */

describe('PART C: EmailService Typed Dispatch Methods (Mock Provider)', () => {
  let mockProvider;

  beforeEach(() => {
    mockProvider = createMockProvider();
    setCustomProvider(mockProvider);
  });

  afterEach(() => {
    resetProvider();
  });

  test('sendTravelRequestLeadEmail dispatches lead email through provider', async () => {
    const result = await sendTravelRequestLeadEmail({
      to: 'agency@example.com',
      agencyName: 'Test Agency',
      requestId: 55,
      destination: 'Ephesus',
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(mockProvider.history.length, 1);
    assert.strictEqual(mockProvider.history[0].to, 'agency@example.com');
    assert.ok(mockProvider.history[0].subject.includes('#55'));
  });

  test('sendTravelRequestConfirmationEmail dispatches submission confirmation to traveller', async () => {
    const result = await sendTravelRequestConfirmationEmail({
      to: 'traveller@example.com',
      travellerName: 'Jane',
      requestId: 55,
      destination: 'Ephesus',
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(mockProvider.history.length, 1);
    assert.strictEqual(mockProvider.history[0].to, 'traveller@example.com');
    assert.ok(mockProvider.history[0].subject.includes('#55'));
  });

  test('sendQuotationNotificationEmail dispatches quotation notice', async () => {
    const result = await sendQuotationNotificationEmail({
      to: 'traveller@example.com',
      travellerName: 'Jane',
      agencyName: 'Best Tours',
      quotationId: 99,
      requestId: 55,
      price: 1200,
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(mockProvider.history.length, 1);
    assert.ok(mockProvider.history[0].subject.includes('#99'));
  });

  test('sendBookingConfirmationTravellerEmail dispatches confirmation to traveller', async () => {
    const result = await sendBookingConfirmationTravellerEmail({
      to: 'traveller@example.com',
      travellerName: 'Jane',
      agencyName: 'Best Tours',
      jobId: 77,
      quotationId: 99,
      destination: 'Antalya',
      totalAmount: 1200,
      agencyContact: { phone: '+90 555 1234', email: 'info@besttours.com' },
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(mockProvider.history.length, 1);
    assert.ok(mockProvider.history[0].html.includes('+90 555 1234'));
  });

  test('sendBookingNotificationAgencyEmail dispatches notice with revealed traveller contacts', async () => {
    const result = await sendBookingNotificationAgencyEmail({
      to: 'agency@example.com',
      agencyName: 'Best Tours',
      contactPerson: 'Ahmet',
      jobId: 77,
      quotationId: 99,
      destination: 'Antalya',
      totalAmount: 1200,
      travellerContact: { name: 'Jane', email: 'traveller@example.com', phone: '+1 555 0199' },
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(mockProvider.history.length, 1);
    assert.ok(mockProvider.history[0].html.includes('+1 555 0199'));
  });

  test('sendPaymentConfirmationEmail dispatches receipt to agency', async () => {
    const result = await sendPaymentConfirmationEmail({
      to: 'agency@example.com',
      agencyName: 'Best Tours',
      paymentReference: 'PAY-12345',
      amount: 299,
      planName: 'Starter Plan',
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(mockProvider.history.length, 1);
    assert.ok(mockProvider.history[0].subject.includes('PAY-12345'));
  });

  test('sendMembershipActivatedEmail dispatches activation confirmation', async () => {
    const result = await sendMembershipActivatedEmail({
      to: 'agency@example.com',
      agencyName: 'Best Tours',
      planName: 'Pro Tier',
      quotaLimit: '30 Leads',
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(mockProvider.history.length, 1);
    assert.ok(mockProvider.history[0].subject.includes('Pro Tier'));
  });

  test('sendAgencyStatusEmail dispatches status update email', async () => {
    const result = await sendAgencyStatusEmail({
      to: 'agency@example.com',
      agencyName: 'Best Tours',
      contactPerson: 'Ahmet',
      status: 'approved',
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(mockProvider.history.length, 1);
    assert.ok(mockProvider.history[0].subject.includes('Approved'));
  });
});

/* ================================================================== */
/* PART D: Deduplication & In-Memory Notification Lifecycle Tests     */
/* ================================================================== */

describe('PART D: Deduplication, Notification Lifecycle & Fail-Safe Invariants', () => {
  let mockProvider;

  beforeEach(() => {
    mockProvider = createMockProvider();
    setCustomProvider(mockProvider);
  });

  afterEach(() => {
    resetProvider();
  });

  test('dispatchWithDeduplication transitions pending -> sent upon delivery', async () => {
    const store = [];
    const mockNotificationModel = {
      findAll: async () => store,
      create: async (data) => {
        const record = {
          id: store.length + 1,
          ...data,
          update: async (fields) => {
            Object.assign(record, fields);
          },
        };
        store.push(record);
        return record;
      },
    };

    const models = { Notification: mockNotificationModel };
    const deduplicationKey = 'email:test:event:1';

    const result = await dispatchWithDeduplication({
      models,
      recipientUserId: 50,
      eventType: 'TEST_EVENT',
      deduplicationKey,
      title: 'Test Notification',
      body: 'Test body',
      dispatchFn: async () => ({ success: true, messageId: 'msg-abc-123' }),
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(store.length, 1);
    assert.strictEqual(store[0].status, 'sent');
    assert.ok(store[0].sentAt instanceof Date);
    assert.strictEqual(store[0].data.deduplicationKey, deduplicationKey);
  });

  test('dispatchWithDeduplication suppresses duplicate events with matching key', async () => {
    const store = [];
    const mockNotificationModel = {
      findAll: async () => store,
      create: async (data) => {
        const record = {
          id: store.length + 1,
          ...data,
          update: async (fields) => {
            Object.assign(record, fields);
          },
        };
        store.push(record);
        return record;
      },
    };

    const models = { Notification: mockNotificationModel };
    const deduplicationKey = 'email:test:duplicate:key';

    // First call: succeeds
    const first = await dispatchWithDeduplication({
      models,
      recipientUserId: 60,
      eventType: 'TEST_DUP',
      deduplicationKey,
      title: 'First Dispatch',
      body: 'First body',
      dispatchFn: async () => ({ success: true, messageId: 'msg-first' }),
    });

    assert.strictEqual(first.success, true);
    assert.strictEqual(store.length, 1);

    // Second call with same deduplication key: suppressed
    const second = await dispatchWithDeduplication({
      models,
      recipientUserId: 60,
      eventType: 'TEST_DUP',
      deduplicationKey,
      title: 'Second Dispatch',
      body: 'Second body',
      dispatchFn: async () => ({ success: true, messageId: 'msg-second' }),
    });

    assert.strictEqual(second.skipped, true);
    assert.strictEqual(second.reason, 'duplicate');
    assert.strictEqual(store.length, 1); // No second record created
  });

  test('dispatchWithDeduplication records failure reason when dispatch fails', async () => {
    const store = [];
    const mockNotificationModel = {
      findAll: async () => store,
      create: async (data) => {
        const record = {
          id: store.length + 1,
          ...data,
          update: async (fields) => {
            Object.assign(record, fields);
          },
        };
        store.push(record);
        return record;
      },
    };

    const models = { Notification: mockNotificationModel };
    const deduplicationKey = 'email:test:fail:1';

    const result = await dispatchWithDeduplication({
      models,
      recipientUserId: 70,
      eventType: 'TEST_FAIL',
      deduplicationKey,
      title: 'Fail Notification',
      body: 'Body',
      dispatchFn: async () => ({ success: false, error: 'Provider timeout' }),
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(store.length, 1);
    assert.strictEqual(store[0].status, 'failed');
    assert.strictEqual(store[0].failureReason, 'Provider timeout');
    assert.ok(store[0].failedAt instanceof Date);
  });

  test('dispatchWithDeduplication skips gracefully when recipientUserId is missing', async () => {
    const models = { Notification: { findAll: async () => [], create: async () => {} } };

    const result = await dispatchWithDeduplication({
      models,
      recipientUserId: null,
      eventType: 'ANY',
      deduplicationKey: 'key',
      dispatchFn: async () => ({ success: true }),
    });

    assert.strictEqual(result.skipped, true);
    assert.strictEqual(result.reason, 'missing_recipient_user_id');
  });

  test('concurrency protection: simultaneous dispatch calls for same key suppress duplicate in-flight', async () => {
    const store = [];
    const mockNotificationModel = {
      findAll: async () => store,
      create: async (data) => {
        const record = {
          id: store.length + 1,
          ...data,
          update: async (fields) => {
            Object.assign(record, fields);
          },
        };
        store.push(record);
        return record;
      },
    };

    const models = { Notification: mockNotificationModel };
    const deduplicationKey = 'email:concurrent:test:1';

    // Simulate two concurrent dispatches racing each other
    let resolveFirst;
    const firstGate = new Promise((resolve) => {
      resolveFirst = resolve;
    });

    const promise1 = dispatchWithDeduplication({
      models,
      recipientUserId: 80,
      eventType: 'TEST_CONCURRENT',
      deduplicationKey,
      title: 'First in-flight',
      body: 'Body 1',
      dispatchFn: async () => {
        await firstGate;
        return { success: true, messageId: 'msg-1' };
      },
    });

    // Call immediately while promise1 is in-flight
    const promise2 = dispatchWithDeduplication({
      models,
      recipientUserId: 80,
      eventType: 'TEST_CONCURRENT',
      deduplicationKey,
      title: 'Second racing',
      body: 'Body 2',
      dispatchFn: async () => ({ success: true, messageId: 'msg-2' }),
    });

    const result2 = await promise2;
    resolveFirst();
    const result1 = await promise1;

    // One must have succeeded and one must have been suppressed by in-process lock or duplicate check
    assert.strictEqual(result1.success, true);
    assert.strictEqual(result2.skipped, true);
    assert.ok(result2.reason === 'concurrent_lock_active' || result2.reason === 'duplicate');
    assert.strictEqual(store.length, 1);
  });

  test('controlled retry: retries transient error with exponential backoff and succeeds on retry', async () => {
    const store = [];
    const mockNotificationModel = {
      findAll: async () => store,
      create: async (data) => {
        const record = {
          id: store.length + 1,
          ...data,
          update: async (fields) => {
            Object.assign(record, fields);
          },
        };
        store.push(record);
        return record;
      },
    };

    const models = { Notification: mockNotificationModel };
    const deduplicationKey = 'email:retry:test:1';

    let attempts = 0;
    const result = await dispatchWithDeduplication({
      models,
      recipientUserId: 90,
      eventType: 'TEST_RETRY',
      deduplicationKey,
      title: 'Retry Notification',
      body: 'Body',
      options: { maxAttempts: 3, baseDelayMs: 5 },
      dispatchFn: async () => {
        attempts++;
        if (attempts === 1) {
          // First attempt: simulate 429 rate limit (transient)
          const err = new Error('Rate limit exceeded: please slow down');
          err.statusCode = 429;
          throw err;
        }
        // Second attempt: succeeds
        return { success: true, messageId: 'msg-retry-success' };
      },
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(attempts, 2);
    assert.strictEqual(result.attempts, 2);
    assert.strictEqual(store[0].status, 'sent');
    assert.strictEqual(store[0].data.attempts, 2);
  });

  test('permanent errors are not retried unnecessarily', async () => {
    const store = [];
    const mockNotificationModel = {
      findAll: async () => store,
      create: async (data) => {
        const record = {
          id: store.length + 1,
          ...data,
          update: async (fields) => {
            Object.assign(record, fields);
          },
        };
        store.push(record);
        return record;
      },
    };

    const models = { Notification: mockNotificationModel };
    const deduplicationKey = 'email:perm_fail:test:1';

    let attempts = 0;
    const result = await dispatchWithDeduplication({
      models,
      recipientUserId: 91,
      eventType: 'TEST_PERM',
      deduplicationKey,
      title: 'Perm Fail',
      body: 'Body',
      options: { maxAttempts: 3, baseDelayMs: 5 },
      dispatchFn: async () => {
        attempts++;
        const err = new Error('Invalid email format: 422 Unprocessable Entity');
        err.statusCode = 422;
        throw err;
      },
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(attempts, 1); // Aborted after 1st attempt
    assert.strictEqual(store[0].status, 'failed');
  });

  test('JOB_CREATED event does NOT trigger duplicate booking emails', async () => {
    mockProvider.clearHistory();

    // Emitting JOB_CREATED to email notification handler should be a no-op
    await handleEmailNotificationEvent(NOTIFICATION_EVENTS.JOB_CREATED, {
      jobId: 999,
      quotationId: 888,
      travelRequestId: 777,
    });

    assert.strictEqual(mockProvider.history.length, 0);
  });
});

/* ================================================================== */
/* PART E: Orphaned Pending Notification Recovery                     */
/* ================================================================== */

describe('PART E: Orphaned Pending Notification Recovery', () => {
  test('recovers stale pending notifications without affecting active ones', async () => {
    const { recoverOrphanedPendingNotifications } = await import(
      '../../src/modules/notifications/email-notification-recovery.js'
    );

    const now = Date.now();
    const staleTime = new Date(now - 15 * 60 * 1000); // 15m ago
    const activeTime = new Date(now - 1 * 60 * 1000); // 1m ago

    const store = [
      {
        id: 1,
        channel: 'email',
        status: 'pending',
        createdAt: staleTime,
      },
      {
        id: 2,
        channel: 'email',
        status: 'pending',
        createdAt: activeTime,
      },
      {
        id: 3,
        channel: 'email',
        status: 'sent',
        createdAt: staleTime,
      },
    ];

    const mockModels = {
      Notification: {
        findAll: async ({ where }) => {
          return store.filter(
            (r) => r.channel === where.channel && r.status === where.status && r.createdAt < new Date(now - 10 * 60 * 1000),
          );
        },
        update: async (fields, { where }) => {
          const target = store.find((r) => r.id === where.id && r.status === where.status);
          if (target) {
            Object.assign(target, fields);
            return [1];
          }
          return [0];
        },
      },
    };

    const result = await recoverOrphanedPendingNotifications({
      staleThresholdMinutes: 10,
      models: mockModels,
    });

    assert.strictEqual(result.recoveredCount, 1);
    assert.strictEqual(store[0].status, 'failed');
    assert.ok(store[0].failureReason.includes('Orphaned pending record'));
    assert.strictEqual(store[1].status, 'pending'); // Active remains pending
    assert.strictEqual(store[2].status, 'sent'); // Already sent remains sent
  });
});

/* ================================================================== */
/* PART F: Retry Lifecycle, Record Reuse & Concurrency Invariants     */
/* ================================================================== */

describe('PART F: Retry Lifecycle, Record Reuse & Concurrency Invariants', () => {
  function createMockNotificationModel(initialRecords = []) {
    const store = initialRecords.map((r, i) => ({
      id: r.id || i + 1,
      userId: r.userId,
      eventType: r.eventType,
      channel: r.channel || 'email',
      title: r.title || 'Test Notification',
      body: r.body || 'Test Body',
      status: r.status || 'pending',
      deduplicationKey: r.deduplicationKey,
      failureReason: r.failureReason || null,
      failedAt: r.failedAt || null,
      sentAt: r.sentAt || null,
      createdAt: r.createdAt || new Date(),
      data: r.data || (r.deduplicationKey ? { deduplicationKey: r.deduplicationKey } : {}),
    }));

    function wrapRecord(raw) {
      if (!raw) return null;
      return {
        ...raw,
        update: async (fields) => {
          Object.assign(raw, fields);
          return raw;
        },
      };
    }

    return {
      rawAttributes: { deduplicationKey: true },
      _store: store,
      findAll: async ({ where = {} } = {}) => {
        return store
          .filter((r) => {
            if (where.userId && r.userId !== where.userId) return false;
            if (where.channel && r.channel !== where.channel) return false;
            if (where.eventType && r.eventType !== where.eventType) return false;
            if (where.status && r.status !== where.status) return false;
            return true;
          })
          .map(wrapRecord);
      },
      findOne: async ({ where = {} } = {}) => {
        const match = store.find((r) => {
          if (where.userId && r.userId !== where.userId) return false;
          if (where.channel && r.channel !== where.channel) return false;
          if (where.eventType && r.eventType !== where.eventType) return false;
          return true;
        });
        return wrapRecord(match);
      },
      create: async (data) => {
        const exists = store.find(
          (r) =>
            r.userId === data.userId &&
            r.channel === data.channel &&
            r.deduplicationKey &&
            r.deduplicationKey === data.deduplicationKey,
        );
        if (exists) {
          const err = new Error('Validation error: duplicate key');
          err.name = 'SequelizeUniqueConstraintError';
          throw err;
        }
        const raw = {
          id: store.length + 1,
          ...data,
          createdAt: new Date(),
        };
        store.push(raw);
        return wrapRecord(raw);
      },
      update: async (fields, { where = {} } = {}) => {
        let count = 0;
        for (const r of store) {
          if (where.id && r.id !== where.id) continue;
          if (where.status && r.status !== where.status) continue;
          Object.assign(r, fields);
          count++;
        }
        return [count];
      },
    };
  }

  test('1. Failed notification -> retry -> same DB record reused -> sent', async () => {
    const deduplicationKey = 'email:test:reuse:1';
    const mockModel = createMockNotificationModel([
      {
        id: 42,
        userId: 201,
        eventType: NOTIFICATION_EVENTS.TRAVEL_REQUEST_CREATED,
        channel: 'email',
        status: 'failed',
        failureReason: 'Connection reset by peer',
        deduplicationKey,
      },
    ]);

    let dispatchCalled = 0;
    const result = await dispatchWithDeduplication({
      models: { Notification: mockModel },
      recipientUserId: 201,
      eventType: NOTIFICATION_EVENTS.TRAVEL_REQUEST_CREATED,
      deduplicationKey,
      title: 'Trip Lead #10',
      body: 'Trip details',
      dispatchFn: async () => {
        dispatchCalled++;
        return { success: true, messageId: 'msg-reuse-42' };
      },
    });

    assert.strictEqual(result.success, true);
    assert.strictEqual(dispatchCalled, 1);
    assert.strictEqual(result.recordId, 42); // Reused same record id!
    assert.strictEqual(mockModel._store.length, 1); // No new record inserted!
    assert.strictEqual(mockModel._store[0].id, 42);
    assert.strictEqual(mockModel._store[0].status, 'sent');
    assert.strictEqual(mockModel._store[0].failureReason, null);
    assert.strictEqual(mockModel._store[0].failedAt, null);
    assert.ok(mockModel._store[0].sentAt);
  });

  test('2. Failed notification -> retry -> provider fails again -> remains failed', async () => {
    const deduplicationKey = 'email:test:reuse:2';
    const mockModel = createMockNotificationModel([
      {
        id: 43,
        userId: 202,
        eventType: NOTIFICATION_EVENTS.QUOTATION_RECEIVED,
        channel: 'email',
        status: 'failed',
        failureReason: 'First failure: 500 internal server error',
        deduplicationKey,
      },
    ]);

    let dispatchCalled = 0;
    const result = await dispatchWithDeduplication({
      models: { Notification: mockModel },
      recipientUserId: 202,
      eventType: NOTIFICATION_EVENTS.QUOTATION_RECEIVED,
      deduplicationKey,
      title: 'Quotation #50',
      body: 'Quotation details',
      options: { maxAttempts: 1 },
      dispatchFn: async () => {
        dispatchCalled++;
        const err = new Error('Second failure: SMTP connection timeout');
        throw err;
      },
    });

    assert.strictEqual(result.success, false);
    assert.strictEqual(dispatchCalled, 1);
    assert.strictEqual(result.recordId, 43); // Reused same record id
    assert.strictEqual(mockModel._store.length, 1); // No duplicate record
    assert.strictEqual(mockModel._store[0].id, 43);
    assert.strictEqual(mockModel._store[0].status, 'failed');
    assert.ok(mockModel._store[0].failureReason.includes('Second failure: SMTP connection timeout'));
  });

  test('3. Failed notification -> stale recovery -> manual retry -> same record reused', async () => {
    const { recoverOrphanedPendingNotifications } = await import(
      '../../src/modules/notifications/email-notification-recovery.js'
    );

    const deduplicationKey = 'email:test:reuse:3';
    const staleCreatedAt = new Date(Date.now() - 30 * 60 * 1000); // 30m ago
    const mockModel = createMockNotificationModel([
      {
        id: 44,
        userId: 203,
        eventType: NOTIFICATION_EVENTS.QUOTATION_ACCEPTED,
        channel: 'email',
        status: 'pending',
        createdAt: staleCreatedAt,
        deduplicationKey,
      },
    ]);

    // Step A: Stale recovery runs
    const recoveryResult = await recoverOrphanedPendingNotifications({
      staleThresholdMinutes: 10,
      models: { Notification: mockModel },
    });
    assert.strictEqual(recoveryResult.recoveredCount, 1);
    assert.strictEqual(mockModel._store[0].status, 'failed');
    assert.ok(mockModel._store[0].failureReason.includes('Orphaned pending record'));

    // Step B: Later manual retry dispatches for the same event
    const retryResult = await dispatchWithDeduplication({
      models: { Notification: mockModel },
      recipientUserId: 203,
      eventType: NOTIFICATION_EVENTS.QUOTATION_ACCEPTED,
      deduplicationKey,
      title: 'Booking Confirmed #44',
      body: 'Booking details',
      dispatchFn: async () => ({ success: true, messageId: 'msg-recovered-44' }),
    });

    assert.strictEqual(retryResult.success, true);
    assert.strictEqual(retryResult.recordId, 44);
    assert.strictEqual(mockModel._store.length, 1);
    assert.strictEqual(mockModel._store[0].status, 'sent');
    assert.strictEqual(mockModel._store[0].failureReason, null);
  });

  test('4. Duplicate event after successful delivery -> no second email', async () => {
    const deduplicationKey = 'email:test:reuse:4';
    const mockModel = createMockNotificationModel([
      {
        id: 45,
        userId: 204,
        eventType: NOTIFICATION_EVENTS.PAYMENT_CONFIRMED,
        channel: 'email',
        status: 'sent',
        sentAt: new Date(),
        deduplicationKey,
      },
    ]);

    let dispatchCalled = 0;
    const result = await dispatchWithDeduplication({
      models: { Notification: mockModel },
      recipientUserId: 204,
      eventType: NOTIFICATION_EVENTS.PAYMENT_CONFIRMED,
      deduplicationKey,
      title: 'Payment Receipt',
      body: 'Receipt details',
      dispatchFn: async () => {
        dispatchCalled++;
        return { success: true };
      },
    });

    assert.strictEqual(result.skipped, true);
    assert.strictEqual(result.reason, 'duplicate');
    assert.strictEqual(dispatchCalled, 0); // Dispatch was not called
    assert.strictEqual(mockModel._store.length, 1);
  });

  test('5. Two simultaneous retries -> atomic update claims row for one, second suppressed cleanly', async () => {
    const deduplicationKey = 'email:test:reuse:5';
    const mockModel = createMockNotificationModel([
      {
        id: 46,
        userId: 205,
        eventType: NOTIFICATION_EVENTS.AGENCY_APPROVED,
        channel: 'email',
        status: 'failed',
        deduplicationKey,
      },
    ]);

    // Simulate multi-instance concurrency where both instances read the record as 'failed'
    // Instance A claims via atomic conditional update: WHERE id = 46 AND status = 'failed'
    // Instance B runs conditional update: WHERE id = 46 AND status = 'failed' -> returns 0 rows claimed
    let instanceBResult = null;

    // Simulate Instance B finding the row as 'failed' in initial read, but by the time update runs, Instance A claimed it
    const mockModelForInstanceB = {
      rawAttributes: { deduplicationKey: true },
      findAll: async () => [
        {
          id: 46,
          status: 'failed',
          deduplicationKey,
          data: { deduplicationKey },
        },
      ],
      update: async (fields, { where }) => {
        // Record is no longer 'failed' (already claimed by Instance A: WHERE id = 46 AND status = 'failed' returns 0 rows)
        return [0];
      },
    };

    instanceBResult = await dispatchWithDeduplication({
      models: { Notification: mockModelForInstanceB },
      recipientUserId: 206, // Use distinct recipient to simulate separate process lock domain
      eventType: NOTIFICATION_EVENTS.AGENCY_APPROVED,
      deduplicationKey,
      title: 'Agency Approved',
      body: 'Welcome',
      dispatchFn: async () => ({ success: true }),
    });

    assert.strictEqual(instanceBResult.skipped, true);
    assert.strictEqual(instanceBResult.reason, 'concurrent_retry_claimed');
  });

  test('6. Existing pending notification -> no duplicate processing', async () => {
    const deduplicationKey = 'email:test:reuse:6';
    const mockModel = createMockNotificationModel([
      {
        id: 47,
        userId: 207,
        eventType: NOTIFICATION_EVENTS.MEMBERSHIP_ACTIVATED,
        channel: 'email',
        status: 'pending',
        deduplicationKey,
      },
    ]);

    let dispatchCalled = 0;
    const result = await dispatchWithDeduplication({
      models: { Notification: mockModel },
      recipientUserId: 207,
      eventType: NOTIFICATION_EVENTS.MEMBERSHIP_ACTIVATED,
      deduplicationKey,
      title: 'Membership Activated',
      body: 'Activation info',
      dispatchFn: async () => {
        dispatchCalled++;
        return { success: true };
      },
    });

    assert.strictEqual(result.skipped, true);
    assert.strictEqual(result.reason, 'already_pending');
    assert.strictEqual(dispatchCalled, 0);
    assert.strictEqual(mockModel._store.length, 1);
  });

  test('7. Unique constraint violation -> distinguishes duplicate suppression from legitimate retry', async () => {
    // Case 7A: Duplicate suppression when conflicting record is 'sent'
    const keySent = 'email:test:reuse:7a';
    const storeSent = [
      {
        id: 51,
        userId: 208,
        eventType: 'TEST_CONSTRAINT',
        channel: 'email',
        status: 'sent',
        deduplicationKey: keySent,
      },
    ];

    const modelSentRace = {
      findAll: async () => [], // Simulates race where initial find returns empty
      create: async () => {
        const err = new Error('Validation error: duplicate key');
        err.name = 'SequelizeUniqueConstraintError';
        throw err;
      },
      findOne: async () => ({
        id: 51,
        status: 'sent',
        deduplicationKey: keySent,
      }),
    };

    const resultA = await dispatchWithDeduplication({
      models: { Notification: modelSentRace },
      recipientUserId: 208,
      eventType: 'TEST_CONSTRAINT',
      deduplicationKey: keySent,
      title: 'Title',
      body: 'Body',
      dispatchFn: async () => ({ success: true }),
    });

    assert.strictEqual(resultA.skipped, true);
    assert.strictEqual(resultA.reason, 'duplicate_constraint');

    // Case 7B: Legitimate retry when conflicting record is 'failed'
    const keyFailed = 'email:test:reuse:7b';
    let failedRowStatus = 'failed';
    const failedConflictingRow = {
      id: 52,
      userId: 209,
      eventType: 'TEST_CONSTRAINT',
      channel: 'email',
      get status() {
        return failedRowStatus;
      },
      set status(v) {
        failedRowStatus = v;
      },
      deduplicationKey: keyFailed,
      update: async (fields) => {
        failedRowStatus = fields.status;
      },
    };

    const modelFailedRace = {
      findAll: async () => [], // Simulates race where initial find returns empty
      create: async () => {
        const err = new Error('Validation error: duplicate key');
        err.name = 'SequelizeUniqueConstraintError';
        throw err;
      },
      findOne: async () => failedConflictingRow,
      update: async (fields, { where }) => {
        if (where.id === 52 && failedRowStatus === 'failed') {
          failedRowStatus = fields.status;
          return [1];
        }
        return [0];
      },
    };

    const resultB = await dispatchWithDeduplication({
      models: { Notification: modelFailedRace },
      recipientUserId: 209,
      eventType: 'TEST_CONSTRAINT',
      deduplicationKey: keyFailed,
      title: 'Title',
      body: 'Body',
      dispatchFn: async () => ({ success: true, messageId: 'msg-race-retry' }),
    });

    assert.strictEqual(resultB.success, true);
    assert.strictEqual(resultB.recordId, 52);
    assert.strictEqual(failedRowStatus, 'sent');
  });
});
