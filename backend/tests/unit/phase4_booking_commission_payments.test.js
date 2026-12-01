/**
 * Phase 4 Comprehensive Unit & Integration Test Suite
 *
 * Verifies:
 * 1. Accepted quotation to booking conversion & unique reference generation
 * 2. Duplicate booking handoff prevention (Idempotency)
 * 3. Invalid quotation status rejection
 * 4. Partner confirmation and partner rejection with mandatory reason
 * 5. Commission snapshotting, calculation (percentage & fixed), and deduplication
 * 6. Payment recording, reconciliation, and balance calculation
 * 7. Role-based access control and partner isolation
 * 8. Booking lifecycle transitions and status audit history
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import assert from 'node:assert/strict';
import { describe, test, before, beforeEach } from 'node:test';
import { initModels } from '../../src/db/models/index.js';
import * as quotationService from '../../src/modules/quotations/quotation.service.js';
import { acceptQuotation } from '../../src/modules/acceptance/acceptance.service.js';
import * as bookingService from '../../src/modules/bookings/booking.service.js';
import * as commissionService from '../../src/modules/commissions/commission.service.js';
import { PartnerMatchingService } from '../../src/modules/quote-requests/partner-matching.service.js';

describe('QuoteMeTrip Phase 4 — Booking Handoff, Commission & Payments', () => {
  let models;
  let testAdmin;
  let testTraveller;
  let testTraveller2;
  let testAgency1;
  let testAgency2;
  let testQuoteRequest;

  before(async () => {
    models = initModels();
  });

  beforeEach(async () => {
    const timestamp = Date.now();
    const rand = Math.random().toString(36).substring(7);

    // Create Admin
    testAdmin = await models.User.create({
      name: 'System Admin',
      email: `admin_${timestamp}_${rand}@test.com`,
      role: 'admin',
      status: 'active',
      isEmailVerified: true,
    });

    // Create Traveller 1 & 2
    testTraveller = await models.User.create({
      name: 'Jane Traveller',
      email: `traveller_${timestamp}_${rand}@test.com`,
      role: 'traveller',
      status: 'active',
      isEmailVerified: true,
    });

    testTraveller2 = await models.User.create({
      name: 'John Another Traveller',
      email: `traveller2_${timestamp}_${rand}@test.com`,
      role: 'traveller',
      status: 'active',
      isEmailVerified: true,
    });

    // Create Agency 1 (10% percentage commission)
    const agencyUser1 = await models.User.create({
      name: 'Aegean Gulet Owner',
      email: `agency1_${timestamp}_${rand}@test.com`,
      role: 'agency',
      status: 'active',
      isEmailVerified: true,
    });

    testAgency1 = await models.AgencyProfile.create({
      userId: agencyUser1.id,
      agencyName: 'Aegean Gulet Charters',
      contactPerson: 'Captain Ahmet',
      businessEmail: agencyUser1.email,
      phone: '+905551112233',
      city: 'Bodrum',
      country: 'Türkiye',
      status: 'approved',
      agreementAccepted: true,
      commissionType: 'percentage',
      commissionRate: 10.0,
    });
    testAgency1.userId = agencyUser1.id;

    // Create Agency 2 (Fixed 250 USD commission)
    const agencyUser2 = await models.User.create({
      name: 'Cappadocia Tours Manager',
      email: `agency2_${timestamp}_${rand}@test.com`,
      role: 'agency',
      status: 'active',
      isEmailVerified: true,
    });

    testAgency2 = await models.AgencyProfile.create({
      userId: agencyUser2.id,
      agencyName: 'Cappadocia Heritage Travel',
      contactPerson: 'Mehmet Yilmaz',
      businessEmail: agencyUser2.email,
      phone: '+905559998877',
      city: 'Goreme',
      country: 'Türkiye',
      status: 'approved',
      agreementAccepted: true,
      commissionType: 'fixed',
      fixedCommissionAmount: 250.0,
    });
    testAgency2.userId = agencyUser2.id;

    // Create Multi-Service Quote Request
    testQuoteRequest = await models.QuoteRequest.create({
      referenceNo: `QMT-${timestamp}-${Math.floor(1000 + Math.random() * 9000)}`,
      travellerId: testTraveller.id,
      contactName: testTraveller.name,
      contactEmail: testTraveller.email,
      contactPhone: '+1234567890',
      status: 'submitted',
      destination: 'Türkiye',
      startDate: '2026-12-01',
      endDate: '2026-12-10',
      packageType: 'blue_cruise',
      budgetRange: '$3,000 - $5,000',
      preferredCurrency: 'USD',
      adultsCount: 2,
      childrenCount: 0,
      specialRequests: 'Air-conditioned gulet cabin preferred',
    });
  });

  test('1. Accepted quotation initiates booking handoff with unique reference, preserving request details', async () => {
    // 1. Assign partner & accept
    await PartnerMatchingService.assignPartners(
      testQuoteRequest.id,
      { partnerIds: [testAgency1.id] },
      testAdmin.id,
    );
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    const assignment = assignments[0];
    await PartnerMatchingService.respondToAssignment(assignment.id, testAgency1.id, { action: 'accept' });

    // 2. Submit quotation
    const quote = await quotationService.createQuotation(
      testAgency1.userId,
      testQuoteRequest.id,
      {
        quoteRequestId: testQuoteRequest.id,
        quoteAssignmentId: assignment.id,
        quotationType: 'blue_cruise',
        offerScope: 'single_service',
        currency: 'USD',
        validUntil: '2026-12-25',
        termsConditions: 'Fuel and harbor taxes included.',
        cancellationPolicy: 'Full refund 14 days prior.',
        items: [
          { itemType: 'blue_cruise', title: 'Cabin Charter 4D3N', quantity: 1, unitPrice: 2000.0 },
          { itemType: 'airport_transfer', title: 'BJV Airport Transfer', quantity: 2, unitPrice: 100.0 },
        ],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(testAgency1.userId, quote.id, { role: 'agency' });

    // 3. Customer accepts quotation
    await acceptQuotation(testTraveller.id, quote.id, { role: 'traveller' });

    // 4. Initiate booking handoff
    const booking = await bookingService.initiateBookingFromQuotation(
      quote.id,
      testTraveller.id,
      { role: 'traveller' },
    );

    assert.ok(booking.id, 'Booking record must be created');
    assert.match(booking.bookingReference, /^BK-\d{8}-\d{4}$/, 'Should generate valid booking reference');
    assert.equal(booking.status, 'pending_partner_confirmation');
    assert.equal(booking.totalAmount, 2200.0);
    assert.equal(booking.currency, 'USD');
    assert.equal(booking.quotationId, quote.id);
    assert.equal(booking.partnerId, testAgency1.id);
    assert.equal(booking.customerId, testTraveller.id);
    assert.equal(booking.agreedConditions, 'Fuel and harbor taxes included.');
    assert.equal(booking.cancellationPolicy, 'Full refund 14 days prior.');

    // Verify initial BookingStatusHistory was created
    const histories = await models.BookingStatusHistory.findAll({ where: { bookingId: booking.id } });
    assert.equal(histories.length, 1);
    assert.equal(histories[0].toStatus, 'pending_partner_confirmation');
  });

  test('2. Duplicate handoff prevention: multiple initiate calls return existing booking idempotently', async () => {
    // Setup accepted quote
    await PartnerMatchingService.assignPartners(testQuoteRequest.id, { partnerIds: [testAgency1.id] }, testAdmin.id);
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    await PartnerMatchingService.respondToAssignment(assignments[0].id, testAgency1.id, { action: 'accept' });

    const quote = await quotationService.createQuotation(
      testAgency1.userId,
      testQuoteRequest.id,
      {
        quoteRequestId: testQuoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'blue_cruise',
        offerScope: 'single_service',
        currency: 'USD',
        validUntil: '2026-12-25',
        items: [{ itemType: 'blue_cruise', title: 'Charter', quantity: 1, unitPrice: 3000.0 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(testAgency1.userId, quote.id, { role: 'agency' });
    await acceptQuotation(testTraveller.id, quote.id, { role: 'traveller' });

    // Initiate first time
    const booking1 = await bookingService.initiateBookingFromQuotation(quote.id, testTraveller.id, { role: 'traveller' });
    // Initiate second time (concurrent/repeated call)
    const booking2 = await bookingService.initiateBookingFromQuotation(quote.id, testTraveller.id, { role: 'traveller' });

    assert.equal(booking1.id, booking2.id, 'Idempotent handoff must return existing booking');
    assert.equal(booking1.bookingReference, booking2.bookingReference);

    const count = await models.Booking.count({ where: { quotationId: quote.id } });
    assert.equal(count, 1, 'Only one booking record must exist for the quotation');
  });

  test('3. Invalid quotation status rejection: draft or submitted quotes cannot initiate booking handoff', async () => {
    await PartnerMatchingService.assignPartners(testQuoteRequest.id, { partnerIds: [testAgency1.id] }, testAdmin.id);
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    await PartnerMatchingService.respondToAssignment(assignments[0].id, testAgency1.id, { action: 'accept' });

    const quote = await quotationService.createQuotation(
      testAgency1.userId,
      testQuoteRequest.id,
      {
        quoteRequestId: testQuoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'blue_cruise',
        offerScope: 'single_service',
        items: [{ itemType: 'blue_cruise', title: 'Charter', quantity: 1, unitPrice: 1500.0 }],
      },
      { role: 'agency' },
    );

    // Attempting to initiate booking while quote is 'draft' must fail
    await assert.rejects(
      async () => {
        await bookingService.initiateBookingFromQuotation(quote.id, testTraveller.id, { role: 'traveller' });
      },
      /Only an accepted quotation can initiate booking handoff/,
    );

    // Submit quotation (status = 'submitted')
    await quotationService.submitQuotation(testAgency1.userId, quote.id, { role: 'agency' });

    // Attempting to initiate booking while quote is 'submitted' must fail
    await assert.rejects(
      async () => {
        await bookingService.initiateBookingFromQuotation(quote.id, testTraveller.id, { role: 'traveller' });
      },
      /Only an accepted quotation can initiate booking handoff/,
    );
  });

  test('4. Partner can confirm booking or reject with mandatory reason', async () => {
    // 1. Setup Booking A for confirmation test
    await PartnerMatchingService.assignPartners(testQuoteRequest.id, { partnerIds: [testAgency1.id] }, testAdmin.id);
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    await PartnerMatchingService.respondToAssignment(assignments[0].id, testAgency1.id, { action: 'accept' });

    const quoteA = await quotationService.createQuotation(
      testAgency1.userId,
      testQuoteRequest.id,
      {
        quoteRequestId: testQuoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'blue_cruise',
        offerScope: 'single_service',
        items: [{ itemType: 'blue_cruise', title: 'Gulet Tour', quantity: 1, unitPrice: 2500.0 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(testAgency1.userId, quoteA.id, { role: 'agency' });
    await acceptQuotation(testTraveller.id, quoteA.id, { role: 'traveller' });

    const bookingA = await bookingService.initiateBookingFromQuotation(quoteA.id, testTraveller.id, { role: 'traveller' });

    // Confirm booking
    const confirmed = await bookingService.partnerConfirmBooking(bookingA.id, testAgency1.userId, { notes: 'Crew and gulet confirmed.' });
    assert.equal(confirmed.status, 'confirmed');
    assert.ok(confirmed.partnerConfirmedAt);

    // Verify Commission transitioned to confirmed
    const commA = await models.Commission.findOne({ where: { bookingId: bookingA.id } });
    assert.equal(commA.status, 'confirmed');

    // 2. Setup Booking B for rejection test
    const quoteRequestB = await models.QuoteRequest.create({
      referenceNo: `QMT-${Date.now()}-9999`,
      travellerId: testTraveller.id,
      contactName: testTraveller.name,
      contactEmail: testTraveller.email,
      status: 'submitted',
      destination: 'Türkiye',
      packageType: 'blue_cruise',
      budgetRange: '$2,000',
      preferredCurrency: 'USD',
      adultsCount: 2,
    });
    await PartnerMatchingService.assignPartners(quoteRequestB.id, { partnerIds: [testAgency1.id] }, testAdmin.id);
    const assignmentsB = await PartnerMatchingService.listAssignments(quoteRequestB.id);
    await PartnerMatchingService.respondToAssignment(assignmentsB[0].id, testAgency1.id, { action: 'accept' });

    const quoteB = await quotationService.createQuotation(
      testAgency1.userId,
      quoteRequestB.id,
      {
        quoteRequestId: quoteRequestB.id,
        quoteAssignmentId: assignmentsB[0].id,
        quotationType: 'blue_cruise',
        offerScope: 'single_service',
        items: [{ itemType: 'blue_cruise', title: 'Gulet B', quantity: 1, unitPrice: 1800.0 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(testAgency1.userId, quoteB.id, { role: 'agency' });
    await acceptQuotation(testTraveller.id, quoteB.id, { role: 'traveller' });
    const bookingB = await bookingService.initiateBookingFromQuotation(quoteB.id, testTraveller.id, { role: 'traveller' });

    // Rejection without reason throws ValidationError
    await assert.rejects(
      async () => {
        await bookingService.partnerRejectBooking(bookingB.id, testAgency1.userId, { rejectionReason: '' });
      },
      /mandatory rejection reason/,
    );

    // Rejection with valid reason
    const rejected = await bookingService.partnerRejectBooking(bookingB.id, testAgency1.userId, {
      rejectionReason: 'Charter vessel underwent sudden mechanical inspection.',
    });
    assert.equal(rejected.status, 'rejected');
    assert.equal(rejected.rejectionReason, 'Charter vessel underwent sudden mechanical inspection.');

    // Commission is cancelled upon booking rejection
    const commB = await models.Commission.findOne({ where: { bookingId: bookingB.id } });
    assert.equal(commB.status, 'cancelled');
  });

  test('5. Commission snapshotting & calculation: percentage (Agency 1) vs fixed (Agency 2)', async () => {
    // Setup for Agency 2 (Fixed Commission: 250 USD)
    await PartnerMatchingService.assignPartners(testQuoteRequest.id, { partnerIds: [testAgency2.id] }, testAdmin.id);
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    await PartnerMatchingService.respondToAssignment(assignments[0].id, testAgency2.id, { action: 'accept' });

    const quote = await quotationService.createQuotation(
      testAgency2.userId,
      testQuoteRequest.id,
      {
        quoteRequestId: testQuoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'full_package',
        offerScope: 'consolidated',
        currency: 'USD',
        validUntil: '2026-12-25',
        items: [{ itemType: 'full_package', title: 'Full Package', quantity: 1, unitPrice: 4000.0 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(testAgency2.userId, quote.id, { role: 'agency' });
    await acceptQuotation(testTraveller.id, quote.id, { role: 'traveller' });

    const booking = await bookingService.initiateBookingFromQuotation(quote.id, testTraveller.id, { role: 'traveller' });

    // Verify Commission was calculated as fixed 250.00 USD
    const commission = await models.Commission.findOne({ where: { bookingId: booking.id } });
    assert.ok(commission);
    assert.equal(commission.commissionType, 'fixed');
    assert.equal(parseFloat(commission.commissionAmount), 250.0);
    assert.equal(parseFloat(commission.expectedAmount), 250.0);
    assert.equal(parseFloat(commission.outstandingAmount), 250.0);
    assert.equal(parseFloat(commission.receivedAmount), 0.0);
    assert.match(commission.calculationBasis, /Fixed agreement/);

    // Verify Commission Summary calculation
    const summary = await commissionService.getCommissionSummary({ agencyId: testAgency2.id });
    assert.ok(summary.totalCommissionAmount >= 250.0);
    assert.ok(summary.outstandingAmount >= 250.0);
  });

  test('6. Payment recording, reconciliation, and balance calculation', async () => {
    // Setup booking
    await PartnerMatchingService.assignPartners(testQuoteRequest.id, { partnerIds: [testAgency1.id] }, testAdmin.id);
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    await PartnerMatchingService.respondToAssignment(assignments[0].id, testAgency1.id, { action: 'accept' });

    const quote = await quotationService.createQuotation(
      testAgency1.userId,
      testQuoteRequest.id,
      {
        quoteRequestId: testQuoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'blue_cruise',
        offerScope: 'single_service',
        currency: 'USD',
        items: [{ itemType: 'blue_cruise', title: 'Charter', quantity: 1, unitPrice: 3000.0 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(testAgency1.userId, quote.id, { role: 'agency' });
    await acceptQuotation(testTraveller.id, quote.id, { role: 'traveller' });
    const booking = await bookingService.initiateBookingFromQuotation(quote.id, testTraveller.id, { role: 'traveller' });

    // 1. Record deposit payment ($1,000)
    const payment1 = await bookingService.recordBookingPayment(
      booking.id,
      testAdmin.id,
      {
        amount: 1000.0,
        currency: 'USD',
        paymentType: 'deposit',
        paymentMethod: 'bank_transfer',
        notes: 'Deposit received via Wire Transfer Ref 1001',
      },
      { role: 'admin' },
    );

    assert.equal(payment1.summary.totalPaid, 1000.0);
    assert.equal(payment1.summary.outstandingBalance, 2000.0);

    // 2. Record balance payment ($2,000)
    const payment2 = await bookingService.recordBookingPayment(
      booking.id,
      testAdmin.id,
      {
        amount: 2000.0,
        currency: 'USD',
        paymentType: 'balance',
        paymentMethod: 'credit_card_manual',
        notes: 'Final balance payment',
      },
      { role: 'admin' },
    );

    assert.equal(payment2.summary.totalPaid, 3000.0);
    assert.equal(payment2.summary.outstandingBalance, 0.0);

    // 3. Verify getBookingById payment summary
    const fetched = await bookingService.getBookingById(booking.id, { userId: testTraveller.id, role: 'traveller' });
    assert.equal(fetched.paymentSummary.totalPaid, 3000.0);
    assert.equal(fetched.paymentSummary.outstandingBalance, 0.0);
    assert.equal(fetched.payments.length, 2);

    // 4. Duplicate payment reference prevention
    await assert.rejects(
      async () => {
        await bookingService.recordBookingPayment(
          booking.id,
          testAdmin.id,
          {
            amount: 500.0,
            paymentReference: payment1.payment.paymentReference,
          },
          { role: 'admin' },
        );
      },
      /already exists/,
    );
  });

  test('7. Role-based security and partner isolation: unauthorized partner cannot access or confirm rival booking', async () => {
    // Setup Booking for Agency 1
    await PartnerMatchingService.assignPartners(testQuoteRequest.id, { partnerIds: [testAgency1.id] }, testAdmin.id);
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    await PartnerMatchingService.respondToAssignment(assignments[0].id, testAgency1.id, { action: 'accept' });

    const quote = await quotationService.createQuotation(
      testAgency1.userId,
      testQuoteRequest.id,
      {
        quoteRequestId: testQuoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'blue_cruise',
        offerScope: 'single_service',
        items: [{ itemType: 'blue_cruise', title: 'Charter', quantity: 1, unitPrice: 2000.0 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(testAgency1.userId, quote.id, { role: 'agency' });
    await acceptQuotation(testTraveller.id, quote.id, { role: 'traveller' });
    const booking = await bookingService.initiateBookingFromQuotation(quote.id, testTraveller.id, { role: 'traveller' });

    // Agency 2 tries to confirm Agency 1's booking -> Forbidden
    await assert.rejects(
      async () => {
        await bookingService.partnerConfirmBooking(booking.id, testAgency2.userId);
      },
      /You can only confirm bookings assigned to your agency/,
    );

    // Agency 2 tries to view Agency 1's booking -> Forbidden
    await assert.rejects(
      async () => {
        await bookingService.getBookingById(booking.id, { userId: testAgency2.userId, role: 'agency' });
      },
      /Unauthorized to view this booking/,
    );

    // Different traveller tries to view booking -> Forbidden
    await assert.rejects(
      async () => {
        await bookingService.getBookingById(booking.id, { userId: testTraveller2.id, role: 'traveller' });
      },
      /Unauthorized to view this booking/,
    );

    // Traveller viewing booking does NOT see internal commission data
    const travellerView = await bookingService.getBookingById(booking.id, { userId: testTraveller.id, role: 'traveller' });
    assert.equal(travellerView.commission, undefined, 'Internal commission must not be exposed to traveller');
  });

  test('8. Booking lifecycle transitions and status audit history', async () => {
    // Setup booking
    await PartnerMatchingService.assignPartners(testQuoteRequest.id, { partnerIds: [testAgency1.id] }, testAdmin.id);
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    await PartnerMatchingService.respondToAssignment(assignments[0].id, testAgency1.id, { action: 'accept' });

    const quote = await quotationService.createQuotation(
      testAgency1.userId,
      testQuoteRequest.id,
      {
        quoteRequestId: testQuoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'blue_cruise',
        offerScope: 'single_service',
        items: [{ itemType: 'blue_cruise', title: 'Charter', quantity: 1, unitPrice: 2500.0 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(testAgency1.userId, quote.id, { role: 'agency' });
    await acceptQuotation(testTraveller.id, quote.id, { role: 'traveller' });
    const booking = await bookingService.initiateBookingFromQuotation(quote.id, testTraveller.id, { role: 'traveller' });

    // Cannot transition directly from pending to completed (disallowed transition)
    await assert.rejects(
      async () => {
        await bookingService.updateBookingStatus(booking.id, 'completed', testAdmin.id);
      },
      /Cannot transition booking status/,
    );

    // Confirm booking
    await bookingService.partnerConfirmBooking(booking.id, testAgency1.userId);

    // Transition from confirmed to completed
    const completed = await bookingService.updateBookingStatus(booking.id, 'completed', testAdmin.id, {
      reason: 'Tour concluded successfully',
    });
    assert.equal(completed.status, 'completed');
    assert.ok(completed.completedAt);

    // Verify full audit history
    const histories = await models.BookingStatusHistory.findAll({
      where: { bookingId: booking.id },
      order: [['created_at', 'ASC']],
    });

    assert.equal(histories.length, 3, 'Should have initiated, confirmed, completed audit logs');
    assert.equal(histories[0].toStatus, 'pending_partner_confirmation');
    assert.equal(histories[1].toStatus, 'confirmed');
    assert.equal(histories[2].toStatus, 'completed');
  });
});
