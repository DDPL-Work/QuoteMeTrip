import test, { describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  validateCreateQuotationInput,
  validatePatchQuotationInput,
  validateReviseQuotationInput,
} from '../../src/modules/quotations/quotation.validation.js';
import { toPublicQuotation } from '../../src/modules/quotations/quotation.mapper.js';
import {
  createQuotation,
  listAgencyQuotations,
  getAgencyQuotation,
  patchQuotation,
  submitQuotation,
  reviseQuotation,
  withdrawQuotation,
  listQuoteRequestQuotations,
} from '../../src/modules/quotations/quotation.service.js';

function createMockQuotationStore({
  agencies = [],
  users = [],
  quoteRequests = [],
  quoteRequestServices = [],
  quoteAssignments = [],
  quoteAssignmentServices = [],
  travelRequests = [],
  travelRequestAgencies = [],
  failOnScopeBulkCreate = false,
} = {}) {
  let nextQuotationId = 100;
  let nextItemId = 1000;
  let nextScopeId = 5000;
  let nextHistoryId = 9000;

  const quotations = [];
  const quotationItems = [];
  const quotationServiceScopes = [];
  const statusHistories = [];
  const attachments = [];

  const toRecord = (data, extra = {}) => ({
    ...data,
    ...extra,
    toJSON() {
      return { ...this };
    },
    async update(patch) {
      Object.assign(this, patch);
      return this;
    },
  });

  const hydrateQuotation = (q) => {
    if (!q) return null;
    const items = quotationItems.filter((it) => it.quotationId === q.id);
    const serviceScopes = quotationServiceScopes.filter((s) => s.quotationId === q.id);
    const scopeIdSet = new Set(serviceScopes.map((s) => s.quoteRequestServiceId));
    const coveredServices = quoteRequestServices.filter((s) => scopeIdSet.has(s.id));
    const agency = agencies.find((a) => Number(a.id) === Number(q.agencyId)) || null;
    return {
      ...q,
      items,
      serviceScopes,
      coveredServices,
      agency,
      toJSON() {
        return {
          ...q,
          items,
          serviceScopes,
          coveredServices,
          agency,
        };
      },
      async update(patch) {
        Object.assign(q, patch);
        Object.assign(this, patch);
        return this;
      },
    };
  };

  const models = {
    sequelize: {
      col: (name) => name,
      async transaction(fn) {
        const snapQuotations = quotations.map((x) => ({ ...x }));
        const snapItems = quotationItems.map((x) => ({ ...x }));
        const snapScopes = quotationServiceScopes.map((x) => ({ ...x }));
        const snapHistory = statusHistories.map((x) => ({ ...x }));
        const snapAssignments = quoteAssignments.map((x) => ({ ...x }));
        const snapQuoteReqs = quoteRequests.map((x) => ({ ...x }));
        try {
          return await fn({ id: 'tx-mock' });
        } catch (err) {
          quotations.length = 0;
          quotations.push(...snapQuotations);
          quotationItems.length = 0;
          quotationItems.push(...snapItems);
          quotationServiceScopes.length = 0;
          quotationServiceScopes.push(...snapScopes);
          statusHistories.length = 0;
          statusHistories.push(...snapHistory);
          quoteAssignments.splice(0, quoteAssignments.length, ...snapAssignments);
          quoteRequests.splice(0, quoteRequests.length, ...snapQuoteReqs);
          throw err;
        }
      },
    },
    User: {
      async findByPk(id) {
        return users.find((u) => Number(u.id) === Number(id)) || null;
      },
    },
    AgencyProfile: {
      async findOne({ where }) {
        return agencies.find((a) => Number(a.userId) === Number(where.userId)) || null;
      },
    },
    QuoteRequest: {
      async findByPk(id) {
        const found = quoteRequests.find((qr) => Number(qr.id) === Number(id));
        return found ? toRecord(found) : null;
      },
    },
    QuoteRequestService: {
      async findAll({ where }) {
        return quoteRequestServices.filter(
          (s) => Number(s.quoteRequestId) === Number(where.quoteRequestId),
        );
      },
    },
    QuoteAssignment: {
      async findOne({ where }) {
        const found = quoteAssignments.find(
          (a) =>
            Number(a.quoteRequestId) === Number(where.quoteRequestId) &&
            Number(a.partnerId) === Number(where.partnerId),
        );
        return found ? toRecord(found) : null;
      },
      async findByPk(id) {
        const found = quoteAssignments.find((a) => Number(a.id) === Number(id));
        return found ? toRecord(found) : null;
      },
    },
    QuoteAssignmentService: {
      async findAll({ where }) {
        return quoteAssignmentServices.filter(
          (l) => Number(l.quoteAssignmentId) === Number(where.quoteAssignmentId),
        );
      },
    },
    TravelRequest: {
      async findByPk(id) {
        const found = travelRequests.find((tr) => Number(tr.id) === Number(id));
        return found ? toRecord(found) : null;
      },
    },
    TravelRequestAgency: {
      async findOne({ where }) {
        const found = travelRequestAgencies.find(
          (m) =>
            Number(m.travelRequestId) === Number(where.travelRequestId) &&
            Number(m.agencyId) === Number(where.agencyId),
        );
        return found ? toRecord(found) : null;
      },
    },
    Quotation: {
      async findByPk(id) {
        const q = quotations.find((item) => Number(item.id) === Number(id));
        return hydrateQuotation(q);
      },
      async findAll({ where }) {
        return quotations
          .filter((q) => {
            if (where.agencyId !== undefined && Number(q.agencyId) !== Number(where.agencyId))
              return false;
            if (
              where.quoteRequestId !== undefined &&
              Number(q.quoteRequestId) !== Number(where.quoteRequestId)
            ) {
              return false;
            }
            if (
              where.travelRequestId !== undefined &&
              Number(q.travelRequestId) !== Number(where.travelRequestId)
            ) {
              return false;
            }
            if (where.status !== undefined) {
              const allowedStatuses = Array.isArray(where.status) ? where.status : [where.status];
              if (!allowedStatuses.includes(q.status)) return false;
            }
            return true;
          })
          .map(hydrateQuotation);
      },
      async update(payload, { where } = {}) {
        let count = 0;
        for (const q of quotations) {
          if (where?.id !== undefined && Number(q.id) !== Number(where.id)) continue;
          if (where?.status !== undefined && q.status !== where.status) continue;
          Object.assign(q, payload);
          count += 1;
        }
        return [count];
      },
      async create(payload) {
        const row = {
          id: ++nextQuotationId,
          ...payload,
        };
        quotations.push(row);
        return toRecord(row);
      },
    },
    QuotationItem: {
      async findAll({ where }) {
        return quotationItems.filter((it) => Number(it.quotationId) === Number(where.quotationId));
      },
      async destroy({ where }) {
        for (let i = quotationItems.length - 1; i >= 0; i -= 1) {
          if (Number(quotationItems[i].quotationId) === Number(where.quotationId)) {
            quotationItems.splice(i, 1);
          }
        }
      },
      async bulkCreate(rows) {
        const created = rows.map((r) => {
          const row = { id: ++nextItemId, ...r };
          quotationItems.push(row);
          return row;
        });
        return created;
      },
    },
    QuotationServiceScope: {
      async destroy({ where }) {
        for (let i = quotationServiceScopes.length - 1; i >= 0; i -= 1) {
          if (Number(quotationServiceScopes[i].quotationId) === Number(where.quotationId)) {
            quotationServiceScopes.splice(i, 1);
          }
        }
      },
      async bulkCreate(rows) {
        if (failOnScopeBulkCreate) {
          throw new Error('Simulated DB constraint failure in quotation_service_scopes');
        }
        return rows.map((r) => {
          const row = { id: ++nextScopeId, ...r };
          quotationServiceScopes.push(row);
          return row;
        });
      },
    },
    QuotationStatusHistory: {
      async create(payload) {
        const row = { id: ++nextHistoryId, ...payload };
        statusHistories.push(row);
        return row;
      },
    },
    Attachment: {
      async bulkCreate(rows) {
        attachments.push(...rows);
        return rows;
      },
    },
  };

  // Keep quoteRequest & quoteAssignment mutations synced with the underlying arrays
  models.QuoteRequest.findByPk = async (id) => {
    const found = quoteRequests.find((qr) => Number(qr.id) === Number(id));
    if (!found) return null;
    return {
      ...found,
      async update(patch) {
        Object.assign(found, patch);
        Object.assign(this, patch);
        return this;
      },
    };
  };
  models.QuoteAssignment.findOne = async ({ where }) => {
    const found = quoteAssignments.find(
      (a) =>
        Number(a.quoteRequestId) === Number(where.quoteRequestId) &&
        Number(a.partnerId) === Number(where.partnerId),
    );
    if (!found) return null;
    return {
      ...found,
      async update(patch) {
        Object.assign(found, patch);
        Object.assign(this, patch);
        return this;
      },
    };
  };
  models.QuoteAssignment.findByPk = async (id) => {
    const found = quoteAssignments.find((a) => Number(a.id) === Number(id));
    if (!found) return null;
    return {
      ...found,
      async update(patch) {
        Object.assign(found, patch);
        Object.assign(this, patch);
        return this;
      },
    };
  };

  return {
    modelsProvider: () => models,
    state: {
      quotations,
      quotationItems,
      quotationServiceScopes,
      statusHistories,
      quoteAssignments,
      quoteRequests,
    },
  };
}

function makeBaseFixture(overrides = {}) {
  return createMockQuotationStore({
    users: [
      { id: 1, role: 'agency', status: 'active' },
      { id: 2, role: 'agency', status: 'active' },
      { id: 3, role: 'agency', status: 'suspended' },
      { id: 4, role: 'agency', status: 'active' },
    ],
    agencies: [
      { id: 10, userId: 1, status: 'approved', agencyName: 'Aegean Partners' },
      { id: 20, userId: 2, status: 'approved', agencyName: 'Cappadocia Experts' },
      { id: 30, userId: 3, status: 'approved', agencyName: 'Suspended User Agency' },
      { id: 40, userId: 4, status: 'pending', agencyName: 'Pending Approval Agency' },
    ],
    quoteRequests: [
      { id: 50, status: 'partner_assigned', travelRequestId: null },
      { id: 51, status: 'draft', travelRequestId: null },
      { id: 52, status: 'cancelled', travelRequestId: null },
    ],
    quoteRequestServices: [
      { id: 501, quoteRequestId: 50, serviceType: 'hotel', serviceTitle: 'Bodrum Boutique Hotel' },
      {
        id: 502,
        quoteRequestId: 50,
        serviceType: 'transfer',
        serviceTitle: 'Airport VIP Transfer',
      },
      { id: 503, quoteRequestId: 50, serviceType: 'tour', serviceTitle: 'Ephesus Private Tour' },
      { id: 511, quoteRequestId: 51, serviceType: 'hotel', serviceTitle: 'Other Request Hotel' },
    ],
    quoteAssignments: [
      { id: 701, quoteRequestId: 50, partnerId: 10, status: 'assigned' },
      { id: 702, quoteRequestId: 50, partnerId: 20, status: 'assigned' },
      { id: 703, quoteRequestId: 50, partnerId: 30, status: 'assigned' },
      { id: 704, quoteRequestId: 50, partnerId: 40, status: 'assigned' },
      { id: 705, quoteRequestId: 51, partnerId: 10, status: 'assigned' },
    ],
    quoteAssignmentServices: [
      // Agency 10 is assigned to services 501 and 502 ONLY (NOT 503)
      { id: 1, quoteAssignmentId: 701, quoteRequestServiceId: 501 },
      { id: 2, quoteAssignmentId: 701, quoteRequestServiceId: 502 },
      // Agency 20 is assigned to service 503 ONLY
      { id: 3, quoteAssignmentId: 702, quoteRequestServiceId: 503 },
    ],
    ...overrides,
  });
}

const futureDate = new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 10);

describe('Phase B5: Service-Scoped Partner Quotations', () => {
  test('validation accepts coveredServiceIds/offerScope aliases and rejects invalid scopes, duplicates, and single_service multi-id', () => {
    const ok = validateCreateQuotationInput({
      quotationType: 'full_package',
      currency: 'EUR',
      offerScope: 'multi_service',
      covered_service_ids: [501, 502],
      validUntil: futureDate,
      items: [{ itemType: 'hotel', title: 'Stay', quantity: 2, unitPrice: 150 }],
    });
    assert.deepEqual(ok.coveredServiceIds, [501, 502]);
    assert.equal(ok.offerScope, 'multi_service');
    assert.equal(ok.currency, 'EUR');

    assert.throws(
      () =>
        validateCreateQuotationInput({
          quotationType: 'full_package',
          coveredServiceIds: [],
          items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
        }),
      /non-empty/i,
    );

    assert.throws(
      () =>
        validateCreateQuotationInput({
          quotationType: 'full_package',
          coveredServiceIds: [501, 501],
          items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
        }),
      /duplicate/i,
    );

    assert.throws(
      () =>
        validateCreateQuotationInput({
          quotationType: 'full_package',
          offerScope: 'single_service',
          coveredServiceIds: [501, 502],
          items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
        }),
      /single_service/i,
    );

    assert.throws(
      () =>
        validateCreateQuotationInput({
          quotationType: 'full_package',
          offerScope: 'all_inclusive',
          coveredServiceIds: [501],
          items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
        }),
      /offerScope/i,
    );

    const patchOk = validatePatchQuotationInput({
      offerScope: 'consolidated',
      coveredServiceIds: [501, 502],
      cancellationPolicy: 'Free cancellation up to 7 days',
    });
    assert.deepEqual(patchOk.coveredServiceIds, [501, 502]);
    assert.equal(patchOk.offerScope, 'consolidated');
  });

  test('enforces agency role, active user, approved agency, and ignores forged agencyId/partnerId', async () => {
    const fixture = makeBaseFixture();

    await assert.rejects(
      () =>
        createQuotation(
          1,
          50,
          {
            coveredServiceIds: [501],
            items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
          },
          { role: 'traveller', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
        ),
      /only agencies/i,
    );

    await assert.rejects(
      () =>
        createQuotation(
          3,
          50,
          {
            coveredServiceIds: [501],
            items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
          },
          { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
        ),
      /cannot send quotations/i,
    );

    await assert.rejects(
      () =>
        createQuotation(
          4,
          50,
          {
            coveredServiceIds: [501],
            items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
          },
          { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
        ),
      /not approved/i,
    );

    // Forged agencyId/partnerId in input cannot override resolved agency 10
    const created = await createQuotation(
      1,
      50,
      {
        agencyId: 20,
        partnerId: 20,
        coveredServiceIds: [501],
        items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
      },
      { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
    );
    assert.equal(created.agencyId, 10);
  });

  test('rejects non-quotable QuoteRequest statuses and declined/expired/missing/forged QuoteAssignment', async () => {
    const fixture = makeBaseFixture({
      quoteAssignments: [
        { id: 701, quoteRequestId: 50, partnerId: 10, status: 'declined' },
        { id: 702, quoteRequestId: 50, partnerId: 20, status: 'expired' },
        { id: 705, quoteRequestId: 51, partnerId: 10, status: 'assigned' },
      ],
    });

    // Draft QuoteRequest (51)
    await assert.rejects(
      () =>
        createQuotation(
          1,
          51,
          {
            coveredServiceIds: [511],
            items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
          },
          { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
        ),
      /not accepting quotations/i,
    );

    // Declined assignment (701)
    await assert.rejects(
      () =>
        createQuotation(
          1,
          50,
          {
            coveredServiceIds: [501],
            items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
          },
          { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
        ),
      /declined assignment/i,
    );

    // Expired assignment (702)
    await assert.rejects(
      () =>
        createQuotation(
          2,
          50,
          {
            coveredServiceIds: [503],
            items: [{ itemType: 'tour', title: 'Tour', quantity: 1, unitPrice: 80 }],
          },
          { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
        ),
      /expired assignment/i,
    );

    // Forged quoteAssignmentId on active assignment
    const activeFixture = makeBaseFixture();
    await assert.rejects(
      () =>
        createQuotation(
          1,
          50,
          {
            quoteAssignmentId: 702,
            coveredServiceIds: [501],
            items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
          },
          {
            role: 'agency',
            isQuoteRequestRoute: true,
            modelsProvider: activeFixture.modelsProvider,
          },
        ),
      /assignment not found/i,
    );
  });

  test('enforces QuoteAssignmentService scope and rejects unassigned or cross-request services', async () => {
    const fixture = makeBaseFixture();

    // Unassigned service 503 on QuoteRequest 50 for Agency 10
    await assert.rejects(
      () =>
        createQuotation(
          1,
          50,
          {
            coveredServiceIds: [503],
            items: [{ itemType: 'tour', title: 'Ephesus', quantity: 1, unitPrice: 120 }],
          },
          { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
        ),
      /not assigned to quote service 503/i,
    );

    // Cross-request service 511 (belongs to QuoteRequest 51)
    await assert.rejects(
      () =>
        createQuotation(
          1,
          50,
          {
            coveredServiceIds: [511],
            items: [{ itemType: 'hotel', title: 'Cross', quantity: 1, unitPrice: 120 }],
          },
          { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
        ),
      /does not belong to this quote request/i,
    );

    // Valid subset (single_service on 501)
    const single = await createQuotation(
      1,
      50,
      {
        coveredServiceIds: [501],
        items: [{ itemType: 'hotel', title: 'Boutique Hotel', quantity: 3, unitPrice: 200 }],
        taxRate: 10,
        subtotal: 999999,
        totalAmount: 999999,
      },
      { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
    );
    assert.equal(single.offerScope, 'single_service');
    assert.deepEqual(single.coveredServiceIds, [501]);
    assert.equal(single.coveredServices.length, 1);
    assert.equal(single.coveredServices[0].serviceType, 'hotel');
    // Server-side recalculated totals override client-supplied totals
    assert.equal(single.subtotal, 600);
    assert.equal(single.taxAmount, 60);
    assert.equal(single.totalAmount, 660);

    // Valid consolidated offer covering [501, 502]
    const consolidated = await createQuotation(
      1,
      50,
      {
        offerScope: 'consolidated',
        coveredServiceIds: [501, 502],
        items: [
          { itemType: 'hotel', title: 'Boutique Hotel', quantity: 3, unitPrice: 200 },
          { itemType: 'transfer', title: 'VIP Transfer', quantity: 1, unitPrice: 75 },
        ],
      },
      { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
    );
    assert.equal(consolidated.offerScope, 'consolidated');
    assert.deepEqual(consolidated.coveredServiceIds, [501, 502]);
  });

  test('fails closed when assignment has zero QuoteAssignmentService links on a multi-service request', async () => {
    const fixture = makeBaseFixture({
      quoteAssignmentServices: [],
    });

    await assert.rejects(
      () =>
        createQuotation(
          1,
          50,
          {
            items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
          },
          { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
        ),
      /does not cover any services/i,
    );
  });

  test('rolls back transaction if QuotationServiceScope creation fails', async () => {
    const fixture = makeBaseFixture({ failOnScopeBulkCreate: true });

    await assert.rejects(
      () =>
        createQuotation(
          1,
          50,
          {
            coveredServiceIds: [501],
            items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
          },
          { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
        ),
      /Simulated DB constraint failure/i,
    );

    assert.equal(fixture.state.quotations.length, 0);
    assert.equal(fixture.state.quotationItems.length, 0);
    assert.equal(fixture.state.quotationServiceScopes.length, 0);
  });

  test('supports draft PATCH, submit lifecycle, revision scope inheritance, and agency retrieval isolation', async () => {
    const fixture = makeBaseFixture();

    const draft = await createQuotation(
      1,
      50,
      {
        coveredServiceIds: [501],
        validUntil: futureDate,
        items: [{ itemType: 'hotel', title: 'Hotel Night', quantity: 2, unitPrice: 150 }],
      },
      { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
    );
    assert.equal(draft.status, 'draft');
    assert.deepEqual(draft.coveredServiceIds, [501]);

    // Agency 20 cannot read, patch, submit, or withdraw Agency 10's quotation
    await assert.rejects(
      () =>
        getAgencyQuotation(2, draft.id, { role: 'agency', modelsProvider: fixture.modelsProvider }),
      /not found/i,
    );
    await assert.rejects(
      () =>
        patchQuotation(
          2,
          draft.id,
          { notes: 'hijack' },
          { role: 'agency', modelsProvider: fixture.modelsProvider },
        ),
      /not found/i,
    );
    await assert.rejects(
      () =>
        submitQuotation(2, draft.id, { role: 'agency', modelsProvider: fixture.modelsProvider }),
      /not found/i,
    );
    await assert.rejects(
      () =>
        withdrawQuotation(2, draft.id, { role: 'agency', modelsProvider: fixture.modelsProvider }),
      /not found/i,
    );

    // Agency 10 patches draft to cover [501, 502] with offerScope 'multi_service'
    const patched = await patchQuotation(
      1,
      draft.id,
      {
        offerScope: 'multi_service',
        coveredServiceIds: [501, 502],
        items: [
          { itemType: 'hotel', title: 'Hotel Night', quantity: 2, unitPrice: 150 },
          { itemType: 'transfer', title: 'Airport Transfer', quantity: 1, unitPrice: 60 },
        ],
      },
      { role: 'agency', modelsProvider: fixture.modelsProvider },
    );
    assert.equal(patched.offerScope, 'multi_service');
    assert.deepEqual(patched.coveredServiceIds, [501, 502]);
    assert.equal(patched.totalAmount, 360);

    // Agency 10 submits the draft
    const submitted = await submitQuotation(1, draft.id, {
      role: 'agency',
      modelsProvider: fixture.modelsProvider,
    });
    assert.equal(submitted.status, 'submitted');
    assert.equal(
      fixture.state.quoteAssignments.find((a) => a.id === 701).status,
      'quotation_submitted',
    );
    assert.equal(fixture.state.quoteRequests.find((qr) => qr.id === 50).status, 'offers_ready');

    // Cannot patch after submission
    await assert.rejects(
      () =>
        patchQuotation(
          1,
          draft.id,
          { notes: 'post-submit edit' },
          { role: 'agency', modelsProvider: fixture.modelsProvider },
        ),
      /only draft quotations/i,
    );

    // Revise submitted quotation -> inherits/preserves scope on v2
    const revised = await reviseQuotation(
      1,
      submitted.id,
      {
        items: [
          { itemType: 'hotel', title: 'Hotel Night', quantity: 2, unitPrice: 140 },
          { itemType: 'transfer', title: 'Airport Transfer', quantity: 1, unitPrice: 50 },
        ],
      },
      { role: 'agency', modelsProvider: fixture.modelsProvider },
    );
    assert.equal(revised.version, 2);
    assert.equal(revised.parentQuotationId, submitted.id);
    assert.equal(revised.offerScope, 'multi_service');
    assert.deepEqual(revised.coveredServiceIds, [501, 502]);
    assert.equal(revised.totalAmount, 330);

    const list1 = await listAgencyQuotations(1, {
      role: 'agency',
      modelsProvider: fixture.modelsProvider,
    });
    assert.equal(list1.length, 2);
    const list2 = await listAgencyQuotations(2, {
      role: 'agency',
      modelsProvider: fixture.modelsProvider,
    });
    assert.equal(list2.length, 0);
  });

  test('toPublicQuotation filters coveredServices strictly by quotation_service_scopes', () => {
    const pub = toPublicQuotation({
      id: 99,
      agencyId: 10,
      status: 'draft',
      offerScope: 'single_service',
      currency: 'USD',
      subtotal: 100,
      taxRate: 0,
      taxAmount: 0,
      totalAmount: 100,
      serviceScopes: [{ quoteRequestServiceId: 501 }],
      coveredServices: [
        { id: 501, serviceType: 'hotel', serviceTitle: 'Included Hotel' },
        { id: 503, serviceType: 'tour', serviceTitle: 'Leaked Unscoped Tour' },
      ],
      items: [],
    });
    assert.deepEqual(pub.coveredServiceIds, [501]);
    assert.equal(pub.coveredServices.length, 1);
    assert.equal(pub.coveredServices[0].id, 501);
  });

  test('preserves legacy TravelRequest route without numeric ID collision against QuoteRequest', async () => {
    const fixture = makeBaseFixture({
      travelRequests: [{ id: 50, status: 'matching', travellerId: 99 }],
      travelRequestAgencies: [{ id: 1, travelRequestId: 50, agencyId: 10, matchStatus: 'matched' }],
    });

    // Even though QuoteRequest 50 also exists, isQuoteRequestRoute=false resolves TravelRequest 50
    const created = await createQuotation(
      1,
      50,
      {
        items: [{ itemType: 'hotel', title: 'Legacy Package', quantity: 1, unitPrice: 500 }],
      },
      { role: 'agency', isQuoteRequestRoute: false, modelsProvider: fixture.modelsProvider },
    );
    assert.equal(created.travelRequestId, 50);
    assert.equal(created.quoteRequestId, null);
    assert.equal(created.offerScope, 'single_service');
  });

  test('B5.1: toPublicQuotation fails closed when serviceScopes is empty and preserves null offerScope', () => {
    const emptyScope = toPublicQuotation({
      id: 100,
      agencyId: 10,
      status: 'draft',
      offerScope: null,
      currency: 'USD',
      subtotal: 100,
      taxRate: 0,
      taxAmount: 0,
      totalAmount: 100,
      serviceScopes: [],
      coveredServices: [{ id: 503, serviceType: 'tour', serviceTitle: 'Unscoped Leak' }],
      items: [],
    });
    assert.equal(emptyScope.offerScope, null);
    assert.deepEqual(emptyScope.coveredServiceIds, []);
    assert.deepEqual(emptyScope.coveredServices, []);
  });

  test('B5.1: createQuotation rejects direct status=submitted creation', async () => {
    const fixture = makeBaseFixture();
    await assert.rejects(
      () =>
        createQuotation(
          1,
          50,
          {
            status: 'submitted',
            coveredServiceIds: [501],
            items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
          },
          { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
        ),
      /created as draft/i,
    );
  });

  test('B5.1: atomic conditional update guards prevent concurrent submit and concurrent patch races', async () => {
    const fixture = makeBaseFixture();
    const draft = await createQuotation(
      1,
      50,
      {
        coveredServiceIds: [501],
        validUntil: futureDate,
        items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
      },
      { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
    );

    const origModels = fixture.modelsProvider();
    const origUpdate = origModels.Quotation.update;
    // Simulate a concurrent transition winning the race right before Quotation.update executes
    origModels.Quotation.update = async () => [0];

    await assert.rejects(
      () =>
        patchQuotation(
          1,
          draft.id,
          { notes: 'late patch' },
          { role: 'agency', modelsProvider: () => origModels },
        ),
      /only draft quotations/i,
    );

    await assert.rejects(
      () => submitQuotation(1, draft.id, { role: 'agency', modelsProvider: () => origModels }),
      /changed concurrently/i,
    );

    // Restore update and verify normal submit + duplicate submit rejection
    origModels.Quotation.update = origUpdate;
    await submitQuotation(1, draft.id, { role: 'agency', modelsProvider: fixture.modelsProvider });
    await assert.rejects(
      () =>
        submitQuotation(1, draft.id, { role: 'agency', modelsProvider: fixture.modelsProvider }),
      /cannot move a quotation from "submitted" to "submitted"/i,
    );
  });

  test('B5.1: validateReviseQuotationInput allows partial revision and reviseQuotation rejects expired validUntil', async () => {
    const partial = validateReviseQuotationInput({
      notes: 'Updated terms',
      offerScope: 'single_service',
      coveredServiceIds: [501],
    });
    assert.equal(partial.notes, 'Updated terms');
    assert.deepEqual(partial.coveredServiceIds, [501]);

    assert.throws(
      () =>
        validateReviseQuotationInput({
          offerScope: 'single_service',
          coveredServiceIds: [501, 502],
        }),
      /single_service/i,
    );

    const fixture = makeBaseFixture();
    const draft = await createQuotation(
      1,
      50,
      {
        coveredServiceIds: [501],
        validUntil: '2020-01-01',
        items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
      },
      { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
    );
    // Simulate submitted quotation whose validUntil has since expired
    fixture.state.quotations.find((q) => q.id === draft.id).status = 'submitted';

    await assert.rejects(
      () =>
        reviseQuotation(
          1,
          draft.id,
          { notes: 'Revise expired quote without extending validUntil' },
          { role: 'agency', modelsProvider: fixture.modelsProvider },
        ),
      /expired validUntil/i,
    );
  });

  test('B5.1: withdrawQuotation records status history transactionally and listQuoteRequestQuotations conceals contact while shopping', async () => {
    const fixture = makeBaseFixture({
      agencies: [
        {
          id: 10,
          userId: 1,
          status: 'approved',
          agencyName: 'Aegean Partners',
          phone: '+90 555 123 4567',
          businessEmail: 'secret@aegean.example',
        },
      ],
    });
    fixture.state.quoteRequests[0].travellerId = 999;

    const draft = await createQuotation(
      1,
      50,
      {
        coveredServiceIds: [501],
        validUntil: futureDate,
        items: [{ itemType: 'hotel', title: 'Stay', quantity: 1, unitPrice: 100 }],
      },
      { role: 'agency', isQuoteRequestRoute: true, modelsProvider: fixture.modelsProvider },
    );
    await submitQuotation(1, draft.id, { role: 'agency', modelsProvider: fixture.modelsProvider });

    const listWhileShopping = await listQuoteRequestQuotations(999, 50, {
      role: 'traveller',
      modelsProvider: fixture.modelsProvider,
    });
    assert.equal(listWhileShopping.length, 1);
    assert.deepEqual(listWhileShopping[0].coveredServiceIds, [501]);
    assert.equal(listWhileShopping[0].agency.phone, undefined);
    assert.equal(listWhileShopping[0].agency.businessEmail, undefined);

    const withdrawn = await withdrawQuotation(1, draft.id, {
      role: 'agency',
      modelsProvider: fixture.modelsProvider,
    });
    assert.equal(withdrawn.status, 'withdrawn');
    assert.ok(
      fixture.state.statusHistories.some(
        (h) => h.quotationId === draft.id && h.toStatus === 'withdrawn',
      ),
    );
  });
});
