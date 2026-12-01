import test from 'node:test';
import assert from 'node:assert/strict';
import { initModels } from '../../src/db/models/index.js';
import { validateQuoteRequestPayload } from '../../src/modules/quote-requests/quote-request.validation.js';
import { quoteRequestService } from '../../src/modules/quote-requests/quote-request.service.js';
import { PartnerMatchingService } from '../../src/modules/quote-requests/partner-matching.service.js';
import * as quotationService from '../../src/modules/quotations/quotation.service.js';
import { acceptQuotation } from '../../src/modules/acceptance/acceptance.service.js';
import * as bookingService from '../../src/modules/bookings/booking.service.js';
import { ForbiddenError, ValidationError } from '../../src/utils/errors.js';

let testSeq = 1;

async function createAuditTestFixtures() {
  const models = initModels();
  const seq = testSeq++;
  const timestamp = Date.now();

  // Create admin
  const admin = await models.User.create({
    email: `phase5_admin_${timestamp}_${seq}@audit.com`,
    passwordHash: 'dummyhash',
    name: `Admin User ${seq}`,
    role: 'admin',
    status: 'active',
  });

  // Create traveller
  const customer = await models.User.create({
    email: `phase5_cust_${timestamp}_${seq}@audit.com`,
    passwordHash: 'dummyhash',
    name: `Audit Customer ${seq}`,
    role: 'traveller',
    status: 'active',
  });

  // Create another traveller (rival)
  const rivalCustomer = await models.User.create({
    email: `phase5_rival_${timestamp}_${seq}@audit.com`,
    passwordHash: 'dummyhash',
    name: `Rival Customer ${seq}`,
    role: 'traveller',
    status: 'active',
  });

  const plan = (await models.MembershipPlan.findOne()) || (await models.MembershipPlan.create({
    name: 'Audit Partner Plan',
    slug: `audit-plan-${timestamp}-${seq}`,
    price: 150,
    durationMonths: 12,
  }));

  // Create partner agency 1
  const partnerUser1 = await models.User.create({
    email: `phase5_p1_${timestamp}_${seq}@audit.com`,
    passwordHash: 'dummyhash',
    name: `Partner User 1 ${seq}`,
    role: 'agency',
    status: 'active',
  });

  const agency1 = await models.AgencyProfile.create({
    userId: partnerUser1.id,
    agencyName: `Audit Yacht Charters ${seq}`,
    businessEmail: partnerUser1.email,
    commissionType: 'percentage',
    commissionRate: 12.0, // 12%
    status: 'approved',
  });

  await models.AgencyMembership.create({
    agencyId: agency1.id,
    planId: plan.id,
    status: 'active',
    startsAt: new Date(Date.now() - 5 * 86400000),
    endsAt: new Date(Date.now() + 60 * 86400000),
  });

  // Create partner agency 2 (rival)
  const partnerUser2 = await models.User.create({
    email: `phase5_p2_${timestamp}_${seq}@audit.com`,
    passwordHash: 'dummyhash',
    name: `Partner User 2 ${seq}`,
    role: 'agency',
    status: 'active',
  });

  const agency2 = await models.AgencyProfile.create({
    userId: partnerUser2.id,
    agencyName: `Rival Agency ${seq}`,
    businessEmail: partnerUser2.email,
    commissionType: 'fixed',
    fixedCommissionAmount: 350.0, // $350 fixed
    status: 'approved',
  });

  await models.AgencyMembership.create({
    agencyId: agency2.id,
    planId: plan.id,
    status: 'active',
    startsAt: new Date(Date.now() - 5 * 86400000),
    endsAt: new Date(Date.now() + 60 * 86400000),
  });

  return { admin, customer, rivalCustomer, partnerUser1, agency1, partnerUser2, agency2 };
}

async function createTestQuoteRequest(customer, destinations = ['Bodrum'], serviceConfigs = [{ serviceType: 'blue_cruise', serviceData: {} }]) {
  const payload = validateQuoteRequestPayload({
    contactName: customer.name,
    contactEmail: customer.email,
    contactPhone: '+90 555 123 4567',
    startDate: '2026-08-01',
    endDate: '2026-08-08',
    totalDays: 7,
    adultsCount: 2,
    childrenCount: 0,
    destinations,
    services: serviceConfigs,
  });

  const res = await quoteRequestService.createQuoteRequest({
    payload,
    userId: customer.id,
  });
  return res.quoteRequest;
}

test('QuoteMeTrip Phase 5 — Comprehensive QA, Security & Staging Audit', async (t) => {
  await t.test('1. Complete End-to-End Workflow: Request -> Assignment -> Quotation -> Revision -> Accept -> Booking -> Confirm -> Payment -> Complete', async () => {
    const { admin, customer, partnerUser1, agency1 } = await createAuditTestFixtures();

    // 1. Customer submits multi-service quote request
    const quoteRequest = await createTestQuoteRequest(
      customer,
      ['Bodrum', 'Marmaris'],
      [
        { serviceType: 'blue_cruise', serviceData: { cabinType: 'Standard Gulet' } },
        { serviceType: 'airport_transfer', serviceData: { airport: 'Bodrum-Milas (BJV)' } },
      ],
    );
    assert.ok(quoteRequest.id);
    assert.match(quoteRequest.referenceNo, /^QMT-/);

    // 2. Admin assigns partner
    await PartnerMatchingService.assignPartners(
      quoteRequest.id,
      { partnerIds: [agency1.id] },
      admin.id,
    );
    const assignments = await PartnerMatchingService.listAssignments(quoteRequest.id);
    assert.equal(assignments.length, 1);
    const assignment = assignments[0];

    // 3. Partner accepts request
    await PartnerMatchingService.respondToAssignment(assignment.id, agency1.id, {
      action: 'accept',
    });

    // 4. Partner submits complete quotation (version 1)
    const quoteV1 = await quotationService.createQuotation(
      agency1.userId,
      quoteRequest.id,
      {
        quoteRequestId: quoteRequest.id,
        quoteAssignmentId: assignment.id,
        quotationType: 'blue_cruise',
        currency: 'USD',
        validUntil: '2026-12-30',
        items: [
          { itemType: 'blue_cruise', title: 'Luxury Gulet Charter', quantity: 1, unitPrice: 3600.0 },
          { itemType: 'airport_transfer', title: 'Mercedes VIP Transfer', quantity: 1, unitPrice: 400.0 },
        ],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(agency1.userId, quoteV1.id, { role: 'agency' });
    assert.equal(quoteV1.version, 1);

    // 5. Partner creates revised quotation (version 2) with seasonal discount
    const quoteV2 = await quotationService.reviseQuotation(
      agency1.userId,
      quoteV1.id,
      {
        validUntil: '2026-12-30',
        reason: 'Applied seasonal package discount',
        items: [
          { itemType: 'blue_cruise', title: 'Luxury Gulet Charter (Discounted)', quantity: 1, unitPrice: 3400.0 },
          { itemType: 'airport_transfer', title: 'Mercedes VIP Transfer', quantity: 1, unitPrice: 400.0 },
        ],
      },
      { role: 'agency' },
    );
    assert.equal(quoteV2.version, 2);

    // 6. Customer accepts winning quotation
    const acceptRes = await acceptQuotation(customer.id, quoteV2.id);
    assert.equal(acceptRes.quotation.status, 'accepted');

    // 7. Booking handoff initiated
    const booking = await bookingService.initiateBookingFromQuotation(
      quoteV2.id,
      customer.id,
      { role: 'traveller' },
    );
    assert.ok(booking.id);
    assert.match(booking.bookingReference, /^BK-/);
    assert.equal(booking.status, 'pending_partner_confirmation');
    assert.equal(parseFloat(booking.totalAmount), 3800.0);

    // 8. Commission snapshot verified (agency1 has 12% rate)
    const models = initModels();
    const commission = await models.Commission.findOne({ where: { bookingId: booking.id } });
    assert.ok(commission);
    assert.equal(commission.commissionType, 'percentage');
    assert.equal(parseFloat(commission.commissionRate), 12.0);
    // 12% of 3800 = 456.00
    assert.equal(parseFloat(commission.commissionAmount), 456.0);
    assert.equal(commission.status, 'pending');

    // 9. Partner confirms booking
    const confirmedBooking = await bookingService.partnerConfirmBooking(
      booking.id,
      partnerUser1.id,
      { notes: 'Vessel reservation locked and crew confirmed' },
    );
    assert.equal(confirmedBooking.status, 'confirmed');
    assert.ok(confirmedBooking.partnerConfirmedAt);

    // Check commission updated to confirmed
    await commission.reload();
    assert.equal(commission.status, 'confirmed');

    // 10. Record Deposit Payment ($1,500)
    const pay1 = await bookingService.recordBookingPayment(
      booking.id,
      partnerUser1.id,
      {
        amount: 1500.0,
        paymentType: 'deposit',
        paymentMethod: 'bank_transfer',
        paymentReference: `WIRE-DEP-${Date.now()}`,
      },
      { role: 'agency' },
    );
    assert.equal(pay1.summary.totalPaid, 1500.0);
    assert.equal(pay1.summary.outstandingBalance, 2300.0);

    // 11. Record Balance Payment ($2,300)
    const pay2 = await bookingService.recordBookingPayment(
      booking.id,
      partnerUser1.id,
      {
        amount: 2300.0,
        paymentType: 'balance',
        paymentMethod: 'credit_card_manual',
        paymentReference: `CARD-BAL-${Date.now()}`,
      },
      { role: 'agency' },
    );
    assert.equal(pay2.summary.totalPaid, 3800.0);
    assert.equal(pay2.summary.outstandingBalance, 0.0);
    assert.equal(pay2.summary.paymentStatus, 'paid');

    // Verify persisted state and payment summary via getBookingById
    const fetchedBooking = await bookingService.getBookingById(booking.id, {
      userId: customer.id,
      role: 'traveller',
    });
    assert.equal(fetchedBooking.paymentSummary.totalPaid, 3800.0);
    assert.equal(fetchedBooking.paymentSummary.outstandingBalance, 0.0);
    assert.equal(fetchedBooking.paymentSummary.paymentStatus, 'paid');

    // 12. Partner marks booking as completed upon trip conclusion
    const completedBooking = await bookingService.updateBookingStatus(
      booking.id,
      'completed',
      partnerUser1.id,
      { reason: 'Cruise completed successfully', role: 'agency' },
    );
    assert.equal(completedBooking.status, 'completed');
    assert.ok(completedBooking.completedAt);
  });

  await t.test('2. Security & RBAC: Customer & Partner isolation, IDOR prevention', async () => {
    const { admin, customer, rivalCustomer, partnerUser1, agency1, partnerUser2 } =
      await createAuditTestFixtures();

    // Create a booking for customer & agency1
    const quoteRequest = await createTestQuoteRequest(
      customer,
      ['Antalya'],
      [{ serviceType: 'blue_cruise', serviceData: {} }],
    );
    await PartnerMatchingService.assignPartners(quoteRequest.id, { partnerIds: [agency1.id] }, admin.id);
    const assignments = await PartnerMatchingService.listAssignments(quoteRequest.id);
    await PartnerMatchingService.respondToAssignment(assignments[0].id, agency1.id, { action: 'accept' });

    const q = await quotationService.createQuotation(
      agency1.userId,
      quoteRequest.id,
      {
        quoteRequestId: quoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'blue_cruise',
        currency: 'USD',
        validUntil: '2026-12-30',
        items: [{ itemType: 'blue_cruise', title: 'Antalya Coast Cruise', quantity: 1, unitPrice: 2000.0 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(agency1.userId, q.id, { role: 'agency' });
    await acceptQuotation(customer.id, q.id);
    const booking = await bookingService.initiateBookingFromQuotation(q.id, customer.id, { role: 'traveller' });

    // Rival customer cannot view booking (IDOR check)
    await assert.rejects(
      bookingService.getBookingById(booking.id, { userId: rivalCustomer.id, role: 'traveller' }),
      ForbiddenError,
    );

    // Rival partner cannot view booking (Partner isolation check)
    await assert.rejects(
      bookingService.getBookingById(booking.id, { userId: partnerUser2.id, role: 'agency' }),
      ForbiddenError,
    );

    // Rival partner cannot confirm booking
    await assert.rejects(
      bookingService.partnerConfirmBooking(booking.id, partnerUser2.id),
      ForbiddenError,
    );

    // Rival partner cannot reject booking
    await assert.rejects(
      bookingService.partnerRejectBooking(booking.id, partnerUser2.id, { rejectionReason: 'Rival attempt' }),
      ForbiddenError,
    );

    // Rival partner cannot record payments
    await assert.rejects(
      bookingService.recordBookingPayment(booking.id, partnerUser2.id, { amount: 500.0, paymentType: 'deposit' }, { role: 'agency' }),
      ForbiddenError,
    );
  });

  await t.test('3. Status Transition Matrix & RBAC enforcement on PATCH /status', async () => {
    const { admin, customer, partnerUser1, agency1 } = await createAuditTestFixtures();

    const quoteRequest = await createTestQuoteRequest(
      customer,
      ['Bodrum'],
      [{ serviceType: 'blue_cruise', serviceData: {} }],
    );
    await PartnerMatchingService.assignPartners(quoteRequest.id, { partnerIds: [agency1.id] }, admin.id);
    const assignments = await PartnerMatchingService.listAssignments(quoteRequest.id);
    await PartnerMatchingService.respondToAssignment(assignments[0].id, agency1.id, { action: 'accept' });

    const q = await quotationService.createQuotation(
      agency1.userId,
      quoteRequest.id,
      {
        quoteRequestId: quoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'blue_cruise',
        currency: 'USD',
        validUntil: '2026-12-30',
        items: [{ itemType: 'blue_cruise', title: 'Resort Stay & Sail', quantity: 1, unitPrice: 1500.0 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(agency1.userId, q.id, { role: 'agency' });
    await acceptQuotation(customer.id, q.id);
    const booking = await bookingService.initiateBookingFromQuotation(q.id, customer.id, { role: 'traveller' });

    // 1. Traveller CANNOT mark their own booking as 'confirmed'
    await assert.rejects(
      bookingService.updateBookingStatus(booking.id, 'confirmed', customer.id, { role: 'traveller' }),
      ForbiddenError,
    );

    // 2. Traveller CANNOT mark their own booking as 'completed'
    await assert.rejects(
      bookingService.updateBookingStatus(booking.id, 'completed', customer.id, { role: 'traveller' }),
      ForbiddenError,
    );

    // 3. Partner CANNOT reject without a mandatory reason
    await assert.rejects(
      bookingService.updateBookingStatus(booking.id, 'rejected', partnerUser1.id, { reason: '', role: 'agency' }),
      ValidationError,
    );

    // 4. Traveller CAN cancel their booking while pending confirmation
    const cancelledBooking = await bookingService.updateBookingStatus(
      booking.id,
      'cancelled',
      customer.id,
      { reason: 'Trip plans changed', role: 'traveller' },
    );
    assert.equal(cancelledBooking.status, 'cancelled');

    // Commission should be cancelled automatically
    const models = initModels();
    const commission = await models.Commission.findOne({ where: { bookingId: booking.id } });
    assert.equal(commission.status, 'cancelled');
  });

  await t.test('4. Decimal-Safe Arithmetic, Partial Payments, and Refund Bounds Validation', async () => {
    const { admin, customer, partnerUser1, agency1 } = await createAuditTestFixtures();

    const quoteRequest = await createTestQuoteRequest(
      customer,
      ['Istanbul'],
      [{ serviceType: 'blue_cruise', serviceData: {} }],
    );
    await PartnerMatchingService.assignPartners(quoteRequest.id, { partnerIds: [agency1.id] }, admin.id);
    const assignments = await PartnerMatchingService.listAssignments(quoteRequest.id);
    await PartnerMatchingService.respondToAssignment(assignments[0].id, agency1.id, { action: 'accept' });

    const q = await quotationService.createQuotation(
      agency1.userId,
      quoteRequest.id,
      {
        quoteRequestId: quoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'blue_cruise',
        currency: 'USD',
        validUntil: '2026-12-30',
        items: [{ itemType: 'blue_cruise', title: 'Bosphorus Yacht Tour', quantity: 1, unitPrice: 1000.0 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(agency1.userId, q.id, { role: 'agency' });
    await acceptQuotation(customer.id, q.id);
    const booking = await bookingService.initiateBookingFromQuotation(q.id, customer.id, { role: 'traveller' });

    // Step 1: Deposit of $300.25
    const pay1 = await bookingService.recordBookingPayment(
      booking.id,
      admin.id,
      { amount: 300.25, paymentType: 'deposit', paymentMethod: 'bank_transfer' },
      { role: 'admin' },
    );
    assert.equal(pay1.summary.totalPaid, 300.25);
    assert.equal(pay1.summary.outstandingBalance, 699.75);
    assert.equal(pay1.summary.paymentStatus, 'partially_paid');

    // Step 2: Attempting a refund that exceeds net paid ($500 refund when only $300.25 was paid) MUST fail
    await assert.rejects(
      bookingService.recordBookingPayment(
        booking.id,
        admin.id,
        { amount: 500.0, paymentType: 'refund', paymentMethod: 'bank_transfer' },
        { role: 'admin' },
      ),
      ValidationError,
    );

    // Step 3: Valid partial refund of $100.10
    const refundPay = await bookingService.recordBookingPayment(
      booking.id,
      admin.id,
      { amount: 100.1, paymentType: 'refund', paymentMethod: 'bank_transfer' },
      { role: 'admin' },
    );
    // Net paid: 300.25 - 100.10 = 200.15
    assert.equal(refundPay.summary.totalPaid, 200.15);
    assert.equal(refundPay.summary.totalRefunded, 100.1);
    // Outstanding balance: 1000.00 - 200.15 = 799.85
    assert.equal(refundPay.summary.outstandingBalance, 799.85);

    // Step 4: Pay remainder $799.85
    const payFinal = await bookingService.recordBookingPayment(
      booking.id,
      admin.id,
      { amount: 799.85, paymentType: 'balance', paymentMethod: 'credit_card_manual' },
      { role: 'admin' },
    );
    assert.equal(payFinal.summary.totalPaid, 1000.0);
    assert.equal(payFinal.summary.outstandingBalance, 0.0);
    assert.equal(payFinal.summary.paymentStatus, 'paid');
  });

  await t.test('5. Concurrency & Idempotency: Multiple and concurrent booking handoff requests', async () => {
    const { admin, customer, partnerUser1, agency1 } = await createAuditTestFixtures();

    const quoteRequest = await createTestQuoteRequest(
      customer,
      ['Cappadocia'],
      [{ serviceType: 'blue_cruise', serviceData: {} }],
    );
    await PartnerMatchingService.assignPartners(quoteRequest.id, { partnerIds: [agency1.id] }, admin.id);
    const assignments = await PartnerMatchingService.listAssignments(quoteRequest.id);
    await PartnerMatchingService.respondToAssignment(assignments[0].id, agency1.id, { action: 'accept' });

    const q = await quotationService.createQuotation(
      agency1.userId,
      quoteRequest.id,
      {
        quoteRequestId: quoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'blue_cruise',
        currency: 'USD',
        validUntil: '2026-12-30',
        items: [{ itemType: 'blue_cruise', title: 'Charter Service', quantity: 1, unitPrice: 2500.0 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(agency1.userId, q.id, { role: 'agency' });
    await acceptQuotation(customer.id, q.id);

    // Concurrently trigger booking handoff 3 times
    const [b1, b2, b3] = await Promise.all([
      bookingService.initiateBookingFromQuotation(q.id, customer.id, { role: 'traveller' }),
      bookingService.initiateBookingFromQuotation(q.id, customer.id, { role: 'traveller' }),
      bookingService.initiateBookingFromQuotation(q.id, customer.id, { role: 'traveller' }),
    ]);

    // All three calls resolve to the exact same booking reference and ID
    assert.equal(b1.id, b2.id);
    assert.equal(b2.id, b3.id);
    assert.equal(b1.bookingReference, b2.bookingReference);

    // Verify only ONE booking row exists in database for this quotation
    const models = initModels();
    const count = await models.Booking.count({ where: { quotationId: q.id } });
    assert.equal(count, 1);

    // Verify only ONE commission row exists
    const commCount = await models.Commission.count({ where: { bookingId: b1.id } });
    assert.equal(commCount, 1);
  });

  await t.test('6. Database Rollback Safety on error during booking creation', async () => {
    const { customer } = await createAuditTestFixtures();
    const models = initModels();

    const beforeCount = await models.Booking.count();

    // Calling initiate with non-existent quotation must rollback cleanly
    await assert.rejects(
      bookingService.initiateBookingFromQuotation(999999, customer.id, { role: 'traveller' }),
    );

    const afterCount = await models.Booking.count();
    assert.equal(beforeCount, afterCount);
  });
});
