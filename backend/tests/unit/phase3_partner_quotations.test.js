/**
 * Unit Tests: QuoteMeTrip Phase 3 — Partner Matching, Assignment & Complete Package Quotations
 */
import test, { describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { initModels } from '../../src/db/models/index.js';
import { PartnerMatchingService } from '../../src/modules/quote-requests/partner-matching.service.js';
import * as quotationService from '../../src/modules/quotations/quotation.service.js';
import { acceptQuotation } from '../../src/modules/acceptance/acceptance.service.js';

describe('QuoteMeTrip Phase 3 — Unit Test Suite', () => {
  let models;
  let testTraveller;
  let testAdmin;
  let testAgency1;
  let testAgency2;
  let testQuoteRequest;

  beforeEach(async () => {
    models = initModels();

    // 0. Create Admin User
    testAdmin = await models.User.create({
      email: `admin_${Date.now()}_${Math.random().toString(36).substring(7)}@test.com`,
      passwordHash: 'dummyhash',
      role: 'admin',
      status: 'active',
      name: 'Super Admin',
    });

    // 1. Create Traveller User
    testTraveller = await models.User.create({
      email: `traveller_${Date.now()}_${Math.random().toString(36).substring(7)}@test.com`,
      passwordHash: 'dummyhash',
      role: 'traveller',
      status: 'active',
      name: 'Traveler Jane',
    });

    const plan = (await models.MembershipPlan.findOne()) || (await models.MembershipPlan.create({
      name: 'Standard Partner',
      slug: `partner-${Date.now()}`,
      price: 100,
      durationMonths: 12,
    }));

    // 2. Create Agency 1 (Approved, Full Coverage, Hotel + Tour capabilities)
    const agencyUser1 = await models.User.create({
      email: `agency1_${Date.now()}_${Math.random().toString(36).substring(7)}@test.com`,
      passwordHash: 'dummyhash',
      role: 'agency',
      status: 'active',
      name: 'Aegean Gulet & Tours',
    });
    testAgency1 = await models.AgencyProfile.create({
      userId: agencyUser1.id,
      agencyName: 'Aegean Gulet & Tours',
      contactPerson: 'Capt. Mehmet',
      phone: '+90 532 111 2233',
      businessEmail: agencyUser1.email,
      city: 'Bodrum',
      country: 'Türkiye',
      status: 'approved',
    });
    await models.AgencyMembership.create({
      agencyId: testAgency1.id,
      planId: plan.id,
      status: 'active',
      startsAt: new Date(Date.now() - 10 * 86400000),
      endsAt: new Date(Date.now() + 30 * 86400000),
    });
    await models.AgencyCapability.create({
      agencyId: testAgency1.id,
      serviceType: 'blue_cruise',
      isEnabled: true,
    });
    await models.AgencyCapability.create({
      agencyId: testAgency1.id,
      serviceType: 'full_package',
      isEnabled: true,
    });
    await models.AgencyCoverage.create({
      agencyId: testAgency1.id,
      locationName: 'Bodrum',
    });

    // 3. Create Agency 2 (Approved, Cappadocia Focus)
    const agencyUser2 = await models.User.create({
      email: `agency2_${Date.now()}_${Math.random().toString(36).substring(7)}@test.com`,
      passwordHash: 'dummyhash',
      role: 'agency',
      status: 'active',
      name: 'Cappadocia Wonders Ltd',
    });
    testAgency2 = await models.AgencyProfile.create({
      userId: agencyUser2.id,
      agencyName: 'Cappadocia Wonders Ltd',
      contactPerson: 'Selin Kaya',
      phone: '+90 544 333 4455',
      businessEmail: agencyUser2.email,
      city: 'Göreme',
      country: 'Türkiye',
      status: 'approved',
    });
    await models.AgencyMembership.create({
      agencyId: testAgency2.id,
      planId: plan.id,
      status: 'active',
      startsAt: new Date(Date.now() - 5 * 86400000),
      endsAt: new Date(Date.now() + 60 * 86400000),
    });
    await models.AgencyCapability.create({
      agencyId: testAgency2.id,
      serviceType: 'hotel',
      isEnabled: true,
    });
    await models.AgencyCoverage.create({
      agencyId: testAgency2.id,
      locationName: 'Cappadocia',
    });

    // 4. Create Multi-Service Quote Request
    testQuoteRequest = await models.QuoteRequest.create({
      referenceNo: `QMT-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}`,
      travellerId: testTraveller.id,
      title: 'Bodrum Blue Cruise + Boutique Stay',
      status: 'submitted',
      overallStartDate: '2026-12-01',
      overallEndDate: '2026-12-08',
      totalDays: 7,
      adultsCount: 2,
      childrenCount: 0,
      preferredCurrency: 'EUR',
      contactName: 'Traveler Jane',
      contactEmail: testTraveller.email,
      contactPhone: '+1 555 987 6543',
    });

    await models.QuoteRequestService.create({
      quoteRequestId: testQuoteRequest.id,
      serviceType: 'blue_cruise',
      orderIndex: 0,
      serviceConfig: { cruiseDays: 4, cruiseCabinType: 'standard_cabin' },
    });
    await models.QuoteDestination.create({
      quoteRequestId: testQuoteRequest.id,
      city: 'Bodrum',
      country: 'Türkiye',
      orderIndex: 0,
    });
  });

  test('1. Partner Matching Engine suggests best-fit partners with eligibility scoring', async () => {
    const suggestionsResult = await PartnerMatchingService.getSuggestionsForRequest(testQuoteRequest.id);
    assert.equal(suggestionsResult.quoteRequestId, testQuoteRequest.id);
    assert.ok(suggestionsResult.suggestions.length >= 2);

    const agency1Suggestion = suggestionsResult.suggestions.find((s) => s.partnerId === testAgency1.id);
    assert.ok(agency1Suggestion);
    assert.equal(agency1Suggestion.isEligible, true);
    assert.ok(agency1Suggestion.matchScore >= 80, 'Agency 1 matching Bodrum Blue Cruise should have high score');
    assert.deepEqual(agency1Suggestion.matchedServices, ['blue_cruise']);
    assert.deepEqual(agency1Suggestion.matchedDestinations, ['bodrum']);
  });

  test('2. Manual assignment of partners creates QuoteAssignment records with deadlines', async () => {
    const deadline = new Date(Date.now() + 48 * 3600 * 1000);
    const assignResult = await PartnerMatchingService.assignPartners(
      testQuoteRequest.id,
      {
        partnerIds: [testAgency1.id, testAgency2.id],
        deadlineAt: deadline.toISOString(),
        notes: 'Priority VIP client request',
      },
      testAdmin.id,
    );

    assert.equal(assignResult.assignedCount, 2);

    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    assert.equal(assignments.length, 2);
    assert.equal(assignments[0].status, 'assigned');
    assert.ok(assignments[0].deadlineAt);
  });

  test('3. Partner can accept an assigned request and record response timestamp', async () => {
    await PartnerMatchingService.assignPartners(
      testQuoteRequest.id,
      { partnerIds: [testAgency1.id] },
      testAdmin.id,
    );
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    const assignment = assignments[0];

    const accepted = await PartnerMatchingService.respondToAssignment(
      assignment.id,
      testAgency1.id,
      { action: 'accept' },
    );

    assert.equal(accepted.status, 'accepted');
    assert.ok(accepted.respondedAt);
  });

  test('4. Partner can decline an assignment with mandatory decline reason', async () => {
    await PartnerMatchingService.assignPartners(
      testQuoteRequest.id,
      { partnerIds: [testAgency2.id] },
      testAdmin.id,
    );
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    const assignment = assignments.find((a) => a.partnerId === testAgency2.id);

    // Declining without reason throws ValidationError
    await assert.rejects(
      async () => {
        await PartnerMatchingService.respondToAssignment(
          assignment.id,
          testAgency2.id,
          { action: 'decline', declineReason: '' },
        );
      },
      /reason must be provided/,
    );

    const declined = await PartnerMatchingService.respondToAssignment(
      assignment.id,
      testAgency2.id,
      { action: 'decline', declineReason: 'Fully booked on requested travel dates' },
    );

    assert.equal(declined.status, 'declined');
    assert.equal(declined.declineReason, 'Fully booked on requested travel dates');
  });

  test('5. Complete package quotation submission enforces server-side price calculation and future validity', async () => {
    await PartnerMatchingService.assignPartners(
      testQuoteRequest.id,
      { partnerIds: [testAgency1.id] },
      testAdmin.id,
    );
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    const assignment = assignments[0];
    await PartnerMatchingService.respondToAssignment(assignment.id, testAgency1.id, { action: 'accept' });

    // Quotation with valid line items
    const quotePayload = {
      quoteRequestId: testQuoteRequest.id,
      quoteAssignmentId: assignment.id,
      quotationType: 'blue_cruise',
      currency: 'EUR',
      validUntil: '2026-12-15',
      cancellationPolicy: 'Full refund up to 14 days before charter date.',
      termsConditions: 'Fuel and harbor taxes included.',
      itinerarySummary: '4 Days Bodrum - Marmaris scenic gulet route.',
      inclusions: ['Breakfast & Lunch', 'Harbor Fees', 'Crew Service'],
      exclusions: ['Alcoholic Beverages', 'Tips'],
      items: [
        {
          itemType: 'blue_cruise',
          title: 'Gulet Charter (4 Days / 3 Nights)',
          description: 'Standard double cabin on air-conditioned wooden gulet',
          quantity: 1,
          unitPrice: 2400.0,
        },
        {
          itemType: 'service',
          title: 'Airport Meet & Greet',
          description: 'Bodrum BJV to Marina transfer',
          quantity: 2,
          unitPrice: 150.0,
        },
      ],
    };

    const quotation = await quotationService.createQuotation(
      testAgency1.userId,
      testQuoteRequest.id,
      quotePayload,
      { role: 'agency' },
    );

    assert.equal(quotation.status, 'draft');
    assert.equal(quotation.subtotal, 2700.0);
    assert.equal(quotation.totalAmount, 2700.0);
    assert.equal(quotation.currency, 'EUR');
    assert.equal(quotation.items.length, 2);

    // Submit quotation
    const submitted = await quotationService.submitQuotation(
      testAgency1.userId,
      quotation.id,
      { role: 'agency' },
    );

    assert.equal(submitted.status, 'submitted');
    assert.ok(submitted.submittedAt);

    // Verify QuoteAssignment transitioned to quotation_submitted
    const refreshedAssignment = await models.QuoteAssignment.findByPk(assignment.id);
    assert.equal(refreshedAssignment.status, 'quotation_submitted');

    // Verify status history audit entry was written
    const histories = await models.QuotationStatusHistory.findAll({
      where: { quotationId: quotation.id },
    });
    assert.ok(histories.length >= 2, 'Should have draft and submitted history logs');
  });

  test('6. Partner can create a revision for a submitted quotation with version tracking', async () => {
    await PartnerMatchingService.assignPartners(
      testQuoteRequest.id,
      { partnerIds: [testAgency1.id] },
      testAdmin.id,
    );
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);
    const assignment = assignments[0];

    const initialQuote = await quotationService.createQuotation(
      testAgency1.userId,
      testQuoteRequest.id,
      {
        quoteRequestId: testQuoteRequest.id,
        quoteAssignmentId: assignment.id,
        quotationType: 'blue_cruise',
        currency: 'EUR',
        validUntil: '2026-12-20',
        items: [
          {
            itemType: 'blue_cruise',
            title: 'Initial Gulet Charter',
            quantity: 1,
            unitPrice: 3000.0,
          },
        ],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(testAgency1.userId, initialQuote.id, { role: 'agency' });

    // Create revision v2 with discounted rate
    const revisedQuote = await quotationService.reviseQuotation(
      testAgency1.userId,
      initialQuote.id,
      {
        validUntil: '2026-12-25',
        reason: 'Applied 10% special promotional discount',
        items: [
          {
            itemType: 'blue_cruise',
            title: 'Revised Gulet Charter (Discounted)',
            quantity: 1,
            unitPrice: 2700.0,
          },
        ],
      },
      { role: 'agency' },
    );

    assert.equal(revisedQuote.version, 2);
    assert.equal(revisedQuote.isRevised, true);
    assert.equal(revisedQuote.parentQuotationId, initialQuote.id);
    assert.equal(revisedQuote.totalAmount, 2700.0);

    // Old quote should be marked revised
    const oldQuote = await models.Quotation.findByPk(initialQuote.id);
    assert.equal(oldQuote.status, 'revised');
  });

  test('7. Customer selection accepts winning quotation, locks request, and rejects rival quotes', async () => {
    // 1. Assign Agency 1 and Agency 2
    await PartnerMatchingService.assignPartners(
      testQuoteRequest.id,
      { partnerIds: [testAgency1.id, testAgency2.id] },
      testAdmin.id,
    );
    const assignments = await PartnerMatchingService.listAssignments(testQuoteRequest.id);

    // 2. Agency 1 submits Quote A (EUR 2500)
    const quote1 = await quotationService.createQuotation(
      testAgency1.userId,
      testQuoteRequest.id,
      {
        quoteRequestId: testQuoteRequest.id,
        quoteAssignmentId: assignments[0].id,
        quotationType: 'full_package',
        currency: 'EUR',
        validUntil: '2026-12-30',
        items: [{ itemType: 'full_package', title: 'Package A', quantity: 1, unitPrice: 2500 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(testAgency1.userId, quote1.id, { role: 'agency' });

    // 3. Agency 2 submits Quote B (EUR 2800)
    const quote2 = await quotationService.createQuotation(
      testAgency2.userId,
      testQuoteRequest.id,
      {
        quoteRequestId: testQuoteRequest.id,
        quoteAssignmentId: assignments[1].id,
        quotationType: 'full_package',
        currency: 'EUR',
        validUntil: '2026-12-30',
        items: [{ itemType: 'full_package', title: 'Package B', quantity: 1, unitPrice: 2800 }],
      },
      { role: 'agency' },
    );
    await quotationService.submitQuotation(testAgency2.userId, quote2.id, { role: 'agency' });

    // 4. Customer accepts Quote A
    // Connect quote1 with bridged travel_requests record for job creation
    const acceptanceResult = await acceptQuotation(testTraveller.id, quote1.id, { role: 'traveller' });
    assert.equal(acceptanceResult.quotation.status, 'accepted');

    // 5. Verify rival Quote B was automatically rejected
    const refreshedQuote2 = await models.Quotation.findByPk(quote2.id);
    assert.equal(refreshedQuote2.status, 'rejected');

    // 6. Verify QuoteRequest transitioned to accepted
    const refreshedRequest = await models.QuoteRequest.findByPk(testQuoteRequest.id);
    assert.equal(refreshedRequest.status, 'accepted');

    // 7. Verify subsequent attempt to accept Quote B fails with 400
    await assert.rejects(
      async () => {
        await acceptQuotation(testTraveller.id, quote2.id, { role: 'traveller' });
      },
      /Only submitted or revised quotations can be accepted/,
    );
  });
});
