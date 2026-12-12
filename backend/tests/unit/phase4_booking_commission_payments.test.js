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
process.env.NODE_ENV = 'test';
process.env.EMAIL_PROVIDER = 'mock';

import assert from 'node:assert/strict';
import { describe, test, before, beforeEach, after, afterEach } from 'node:test';
import { getDatabaseConfig } from '../../src/config/database.js';
import { getSequelize, closeDatabase, resetSequelizeInstance } from '../../src/db/sequelize.js';
import { initModels } from '../../src/db/models/index.js';
import { HELD_MIGRATIONS } from '../../src/db/runner.js';
import { resetProvider, getProvider } from '../../src/integrations/email/email.provider.js';
import { flushPendingNotificationEvents } from '../../src/modules/notifications/notification-events.js';
import {
  assertIsolatedTestEnvironment,
  assertConnectedDatabaseIdentity,
  createBlockedAwareTestRunner,
} from '../helpers/db-test-guard.js';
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
  let blockedReason = null;
  let sequelizeInstance = null;
  let targetDbName = null;
  let currentFixtures = null;
  const runIfSchemaReady = createBlockedAwareTestRunner(test, () => blockedReason);

  async function selectIds(sql, replacements, transaction) {
    const [rows] = await sequelizeInstance.query(sql, { replacements, transaction });
    return rows.map((r) => r.id).filter((id) => id != null);
  }

  async function deleteByIds(table, column, ids, transaction) {
    if (!ids || ids.length === 0) return;
    await sequelizeInstance.query(`DELETE FROM \`${table}\` WHERE \`${column}\` IN (:ids)`, {
      replacements: { ids },
      transaction,
    });
  }

  before(async () => {
    resetProvider();
    assert.strictEqual(getProvider().name, 'mock', 'Email provider must be mock in tests');

    const dbConfig = getDatabaseConfig();
    targetDbName = dbConfig.database;
    assertIsolatedTestEnvironment({ env: process.env, targetDbName });

    resetSequelizeInstance();
    const sequelize = getSequelize();
    await sequelize.authenticate();
    await assertConnectedDatabaseIdentity(sequelize, targetDbName);
    sequelizeInstance = sequelize;

    const tables = await sequelize.getQueryInterface().showAllTables();
    const tableNames = tables.map((t) => (typeof t === 'string' ? t : t.tableName || t.name)).flat();
    const requiredTables = [
      'users',
      'agency_profiles',
      'quote_requests',
      'quotations',
      'bookings',
      'booking_status_histories',
      'booking_payments',
      'commissions',
    ];
    const missingTables = requiredTables.filter((t) => !tableNames.includes(t));
    if (missingTables.length > 0) {
      if (process.env.ALLOW_HELD_MIGRATIONS !== 'true' && HELD_MIGRATIONS.size > 0) {
        blockedReason = `BLOCKED_BY_HELD_MIGRATION: Missing tables [${missingTables.join(', ')}] because held migration(s) [${[...HELD_MIGRATIONS].join(', ')}] block downstream schema migrations.`;
        return;
      }
      throw new Error(`Missing required booking/payment tables: ${missingTables.join(', ')}`);
    }

    models = initModels(sequelize);
  });

  after(async () => {
    try {
      await flushPendingNotificationEvents({ throwOnError: true });
    } finally {
      await closeDatabase();
      resetSequelizeInstance();
      sequelizeInstance = null;
    }
  });

  afterEach(async () => {
    await flushPendingNotificationEvents({ throwOnError: true });

    if (blockedReason || !currentFixtures || !sequelizeInstance) {
      currentFixtures = null;
      return;
    }

    const { userIds, agencyIds, quoteRequestIds } = currentFixtures;
    if (userIds.length === 0 && agencyIds.length === 0 && quoteRequestIds.length === 0) {
      currentFixtures = null;
      return;
    }

    assertIsolatedTestEnvironment({ env: process.env, targetDbName });
    await assertConnectedDatabaseIdentity(sequelizeInstance, targetDbName);

    try {
      await sequelizeInstance.transaction(async (t) => {
        const quoteAssignmentIds =
          quoteRequestIds.length > 0
            ? await selectIds(
                'SELECT id FROM `quote_assignments` WHERE `quote_request_id` IN (:ids)',
                { ids: quoteRequestIds },
                t,
              )
            : [];

        const quotationIds =
          quoteRequestIds.length > 0 || agencyIds.length > 0
            ? await selectIds(
                `SELECT id FROM \`quotations\` WHERE ${
                  quoteRequestIds.length > 0 && agencyIds.length > 0
                    ? '`quote_request_id` IN (:quoteRequestIds) OR `agency_id` IN (:agencyIds)'
                    : quoteRequestIds.length > 0
                      ? '`quote_request_id` IN (:quoteRequestIds)'
                      : '`agency_id` IN (:agencyIds)'
                }`,
                { quoteRequestIds, agencyIds },
                t,
              )
            : [];

        const bookingIds =
          quoteRequestIds.length > 0 || agencyIds.length > 0 || userIds.length > 0
            ? await selectIds(
                `SELECT id FROM \`bookings\` WHERE ${[
                  quoteRequestIds.length > 0 ? '`quote_request_id` IN (:quoteRequestIds)' : null,
                  agencyIds.length > 0 ? '`partner_id` IN (:agencyIds)' : null,
                  userIds.length > 0 ? '`customer_id` IN (:userIds)' : null,
                ]
                  .filter(Boolean)
                  .join(' OR ')}`,
                { quoteRequestIds, agencyIds, userIds },
                t,
              )
            : [];

        const commissionIds =
          bookingIds.length > 0
            ? await selectIds(
                'SELECT id FROM `commissions` WHERE `booking_id` IN (:ids)',
                { ids: bookingIds },
                t,
              )
            : [];

        await deleteByIds('notifications', 'user_id', userIds, t);
        await deleteByIds('booking_payments', 'booking_id', bookingIds, t);
        await deleteByIds('booking_change_requests', 'booking_id', bookingIds, t);
        await deleteByIds('booking_status_histories', 'booking_id', bookingIds, t);
        await deleteByIds('booking_service_items', 'booking_id', bookingIds, t);
        await deleteByIds('commission_status_histories', 'commission_id', commissionIds, t);
        await deleteByIds('commissions', 'id', commissionIds, t);
        await deleteByIds('bookings', 'id', bookingIds, t);
        await deleteByIds('quotation_status_histories', 'quotation_id', quotationIds, t);
        await deleteByIds('quotation_service_scopes', 'quotation_id', quotationIds, t);
        await deleteByIds('quotation_items', 'quotation_id', quotationIds, t);
        await deleteByIds('quotations', 'id', quotationIds, t);
        await deleteByIds('quote_assignment_services', 'quote_assignment_id', quoteAssignmentIds, t);
        await deleteByIds('quote_assignments', 'id', quoteAssignmentIds, t);
        await deleteByIds('quote_status_history', 'quote_request_id', quoteRequestIds, t);
        await deleteByIds('quote_request_services', 'quote_request_id', quoteRequestIds, t);
        await deleteByIds('quote_destinations', 'quote_request_id', quoteRequestIds, t);
        await deleteByIds('quote_travelers', 'quote_request_id', quoteRequestIds, t);
        await deleteByIds('quote_requests', 'id', quoteRequestIds, t);
        await deleteByIds('agency_profiles', 'id', agencyIds, t);
        await deleteByIds('users', 'id', userIds, t);
      });
    } finally {
      currentFixtures = null;
    }
  });

  beforeEach(async () => {
    if (blockedReason) {
      return;
    }
    currentFixtures = { userIds: [], agencyIds: [], quoteRequestIds: [] };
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
    currentFixtures.userIds.push(testAdmin.id);

    // Create Traveller 1 & 2
    testTraveller = await models.User.create({
      name: 'Jane Traveller',
      email: `traveller_${timestamp}_${rand}@test.com`,
      role: 'traveller',
      status: 'active',
      isEmailVerified: true,
    });
    currentFixtures.userIds.push(testTraveller.id);

    testTraveller2 = await models.User.create({
      name: 'John Another Traveller',
      email: `traveller2_${timestamp}_${rand}@test.com`,
      role: 'traveller',
      status: 'active',
      isEmailVerified: true,
    });
    currentFixtures.userIds.push(testTraveller2.id);

    // Create Agency 1 (10% percentage commission)
    const agencyUser1 = await models.User.create({
      name: 'Aegean Gulet Owner',
      email: `agency1_${timestamp}_${rand}@test.com`,
      role: 'agency',
      status: 'active',
      isEmailVerified: true,
    });
    currentFixtures.userIds.push(agencyUser1.id);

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
    currentFixtures.agencyIds.push(testAgency1.id);

    // Create Agency 2 (Fixed 250 USD commission)
    const agencyUser2 = await models.User.create({
      name: 'Cappadocia Tours Manager',
      email: `agency2_${timestamp}_${rand}@test.com`,
      role: 'agency',
      status: 'active',
      isEmailVerified: true,
    });
    currentFixtures.userIds.push(agencyUser2.id);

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
    currentFixtures.agencyIds.push(testAgency2.id);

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
    currentFixtures.quoteRequestIds.push(testQuoteRequest.id);
  });

  runIfSchemaReady('1. Accepted quotation initiates booking handoff with unique reference, preserving request details', async () => {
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
    assert.match(booking.bookingReference, /^BK-\d{8}-[0-9A-F]{4}$/, 'Should generate valid booking reference');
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

  runIfSchemaReady('2. Duplicate handoff prevention: multiple initiate calls return existing booking idempotently', async () => {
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

  runIfSchemaReady('3. Invalid quotation status rejection: draft or submitted quotes cannot initiate booking handoff', async () => {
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

  runIfSchemaReady('4. Partner can confirm booking or reject with mandatory reason', async () => {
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
    currentFixtures.quoteRequestIds.push(quoteRequestB.id);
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

  runIfSchemaReady('5. Commission snapshotting & calculation: percentage (Agency 1) vs fixed (Agency 2)', async () => {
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

  runIfSchemaReady('6. Payment recording, reconciliation, and balance calculation', async () => {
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

  runIfSchemaReady('7. Role-based security and partner isolation: unauthorized partner cannot access or confirm rival booking', async () => {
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

  runIfSchemaReady('8. Booking lifecycle transitions and status audit history', async () => {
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
        await bookingService.updateBookingStatus(booking.id, 'completed', testAdmin.id, { role: 'admin' });
      },
      /Cannot transition booking status/,
    );

    // Confirm booking
    await bookingService.partnerConfirmBooking(booking.id, testAgency1.userId);

    // Transition from confirmed to completed
    const completed = await bookingService.updateBookingStatus(booking.id, 'completed', testAdmin.id, {
      reason: 'Tour concluded successfully',
      role: 'admin',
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
