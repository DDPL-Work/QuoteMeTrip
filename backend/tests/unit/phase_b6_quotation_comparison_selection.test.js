import test, { describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  listQuoteRequestQuotations,
  getQuotationForTraveller,
  selectQuoteRequestQuotation,
} from '../../src/modules/quotations/quotation.service.js';
import {
  NOTIFICATION_EVENTS,
  onNotificationEvent,
} from '../../src/modules/notifications/notification-events.js';
import { NOTIFICATION_EVENTS as NOTIFICATION_CONSTANTS_EVENTS } from '../../src/modules/notifications/notification.constants.js';

function createB6MockStore({
  quoteRequests = [],
  quoteRequestServices = [],
  quotations = [],
  quotationItems = [],
  quotationServiceScopes = [],
  agencies = [],
  travelRequests = [],
  jobs = [],
} = {}) {
  let nextHistoryId = 1;
  const statusHistories = [];
  const attachments = [];

  const hydrateQuotation = (q) => {
    if (!q) return null;
    const items = quotationItems.filter((it) => Number(it.quotationId) === Number(q.id));
    const serviceScopes = quotationServiceScopes.filter(
      (s) => Number(s.quotationId) === Number(q.id),
    );
    const scopeIdSet = new Set(serviceScopes.map((s) => Number(s.quoteRequestServiceId)));
    const coveredServices = quoteRequestServices.filter((s) => scopeIdSet.has(Number(s.id)));
    const agency = agencies.find((a) => Number(a.id) === Number(q.agencyId)) || null;
    const histories = statusHistories.filter((h) => Number(h.quotationId) === Number(q.id));
    return {
      ...q,
      items,
      serviceScopes,
      coveredServices,
      agency,
      statusHistories: histories,
      attachments: attachments.filter((a) => Number(a.attachableId) === Number(q.id)),
      toJSON() {
        return {
          ...q,
          items,
          serviceScopes,
          coveredServices,
          agency,
          statusHistories: histories,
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
        const snapQuoteReqs = quoteRequests.map((x) => ({
          ...x,
          metadata: x.metadata ? { ...x.metadata } : null,
        }));
        const snapQuotations = quotations.map((x) => ({ ...x }));
        const snapHistories = statusHistories.map((x) => ({ ...x }));
        try {
          return await fn({ id: 'tx-b6', LOCK: { UPDATE: 'UPDATE' } });
        } catch (err) {
          quoteRequests.splice(0, quoteRequests.length, ...snapQuoteReqs);
          quotations.splice(0, quotations.length, ...snapQuotations);
          statusHistories.splice(0, statusHistories.length, ...snapHistories);
          throw err;
        }
      },
    },
    QuoteRequest: {
      async findByPk(id) {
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
      },
      async findOne({ where }) {
        const found = quoteRequests.find((qr) => qr.referenceNo === where?.referenceNo);
        if (!found) return null;
        return {
          ...found,
          async update(patch) {
            Object.assign(found, patch);
            Object.assign(this, patch);
            return this;
          },
        };
      },
      async update(payload, { where } = {}) {
        let count = 0;
        for (const qr of quoteRequests) {
          if (where?.id !== undefined && Number(qr.id) !== Number(where.id)) continue;
          if (where?.status !== undefined && qr.status !== where.status) continue;
          Object.assign(qr, payload);
          count += 1;
        }
        return [count];
      },
    },
    QuoteRequestService: {
      async findAll({ where }) {
        return quoteRequestServices.filter(
          (s) => Number(s.quoteRequestId) === Number(where.quoteRequestId),
        );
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
            if (
              where?.quoteRequestId !== undefined &&
              Number(q.quoteRequestId) !== Number(where.quoteRequestId)
            ) {
              return false;
            }
            if (where?.status !== undefined) {
              const allowed = Array.isArray(where.status) ? where.status : [where.status];
              if (!allowed.includes(q.status)) return false;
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
    },
    QuotationItem: {},
    QuotationServiceScope: {},
    QuotationStatusHistory: {
      async create(payload) {
        const row = { id: ++nextHistoryId, ...payload };
        statusHistories.push(row);
        return row;
      },
    },
    Attachment: {},
    AgencyProfile: {},
    TravelRequest: {
      async findByPk(id) {
        return travelRequests.find((tr) => Number(tr.id) === Number(id)) || null;
      },
    },
    Job: {
      async findOne({ where }) {
        return (
          jobs.find(
            (j) =>
              Number(j.travelRequestId) === Number(where.travelRequestId) &&
              (Array.isArray(where.status)
                ? where.status.includes(j.status)
                : j.status === where.status),
          ) || null
        );
      },
    },
  };

  return {
    modelsProvider: () => models,
    state: { quoteRequests, quotations, statusHistories },
  };
}

const futureDate = new Date(Date.now() + 7 * 86400 * 1000).toISOString().slice(0, 10);
const pastDate = '2020-01-01';

function makeB6Fixture() {
  return createB6MockStore({
    agencies: [
      {
        id: 10,
        agencyName: 'Aegean Voyages',
        city: 'Bodrum',
        country: 'Turkey',
        contactPerson: 'Capt. Mehmet',
        businessEmail: 'hidden@aegean.example',
        phone: '+90 555 111 2233',
      },
      {
        id: 20,
        agencyName: 'Cappadocia Experts',
        city: 'Nevsehir',
        country: 'Turkey',
        contactPerson: 'Ayse',
        businessEmail: 'hidden@cappadocia.example',
        phone: '+90 555 444 5566',
      },
    ],
    quoteRequests: [
      {
        id: 50,
        referenceNo: 'QMT-2026-0050',
        travellerId: 101,
        status: 'offers_ready',
        metadata: null,
      },
      {
        id: 51,
        referenceNo: 'QMT-2026-0051',
        travellerId: null,
        status: 'offers_ready',
        metadata: null,
      },
      {
        id: 52,
        referenceNo: 'QMT-2026-0052',
        travellerId: 202,
        status: 'offers_ready',
        metadata: null,
      },
    ],
    quoteRequestServices: [
      { id: 501, quoteRequestId: 50, serviceType: 'blue_cruise', destinationCity: 'Bodrum' },
      { id: 502, quoteRequestId: 50, serviceType: 'airport_transfer', destinationCity: 'Milas' },
      {
        id: 521,
        quoteRequestId: 52,
        serviceType: 'hotel_reservation',
        destinationCity: 'Istanbul',
      },
    ],
    quotations: [
      {
        id: 700,
        quoteRequestId: 50,
        agencyId: 10,
        status: 'draft',
        offerScope: 'single_service',
        currency: 'EUR',
        subtotal: 1200,
        taxRate: 0,
        taxAmount: 0,
        totalAmount: 1200,
        validUntil: futureDate,
      },
      {
        id: 701,
        quoteRequestId: 50,
        agencyId: 10,
        status: 'submitted',
        offerScope: 'single_service',
        currency: 'EUR',
        subtotal: 1500,
        taxRate: 0,
        taxAmount: 0,
        totalAmount: 1500,
        validUntil: futureDate,
      },
      {
        id: 702,
        quoteRequestId: 50,
        agencyId: 20,
        status: 'submitted',
        offerScope: 'multi_service',
        currency: 'EUR',
        subtotal: 2100,
        taxRate: 10,
        taxAmount: 210,
        totalAmount: 2310,
        validUntil: futureDate,
      },
      {
        id: 703,
        quoteRequestId: 50,
        agencyId: 20,
        status: 'submitted',
        offerScope: 'single_service',
        currency: 'EUR',
        subtotal: 900,
        taxRate: 0,
        taxAmount: 0,
        totalAmount: 900,
        validUntil: pastDate,
      },
      {
        id: 704,
        quoteRequestId: 50,
        agencyId: 10,
        status: 'withdrawn',
        offerScope: 'single_service',
        currency: 'EUR',
        subtotal: 800,
        taxRate: 0,
        taxAmount: 0,
        totalAmount: 800,
        validUntil: futureDate,
      },
      {
        id: 705,
        quoteRequestId: 50,
        agencyId: 10,
        status: 'revised',
        offerScope: 'single_service',
        currency: 'EUR',
        subtotal: 1400,
        taxRate: 0,
        taxAmount: 0,
        totalAmount: 1400,
        validUntil: futureDate,
      },
      {
        id: 706,
        quoteRequestId: 50,
        agencyId: 20,
        status: 'submitted',
        offerScope: 'single_service',
        currency: 'EUR',
        subtotal: 999,
        taxRate: 0,
        taxAmount: 0,
        totalAmount: 999,
        validUntil: futureDate,
      },
    ],
    quotationItems: [
      {
        id: 1,
        quotationId: 701,
        itemType: 'cruise',
        title: '4D3N Gulet',
        quantity: 1,
        unitPrice: 1500,
        totalPrice: 1500,
      },
      {
        id: 2,
        quotationId: 702,
        itemType: 'cruise',
        title: '4D3N Gulet + Transfer',
        quantity: 1,
        unitPrice: 2100,
        totalPrice: 2100,
      },
    ],
    quotationServiceScopes: [
      { id: 1, quotationId: 701, quoteRequestServiceId: 501 },
      { id: 2, quotationId: 702, quoteRequestServiceId: 501 },
      { id: 3, quotationId: 702, quoteRequestServiceId: 502 },
      { id: 4, quotationId: 703, quoteRequestServiceId: 501 },
      { id: 5, quotationId: 705, quoteRequestServiceId: 501 },
      // 706 intentionally has NO serviceScopes (invalid/empty scope)
    ],
    travelRequests: [{ id: 90, travellerId: 101, status: 'quoted' }],
  });
}

describe('Phase B6: Customer Quote Comparison & Selection', () => {
  test('listQuoteRequestQuotations enforces traveller ownership, hides drafts, conceals contact while shopping, and fails closed on empty scope', async () => {
    const fixture = makeB6Fixture();

    const list = await listQuoteRequestQuotations(101, 50, {
      role: 'traveller',
      modelsProvider: fixture.modelsProvider,
    });
    // Draft (700) must NOT be returned; 701..706 are returned
    assert.equal(
      list.some((q) => q.id === 700),
      false,
    );
    assert.equal(list.length, 6);

    const q701 = list.find((q) => q.id === 701);
    assert.deepEqual(q701.coveredServiceIds, [501]);
    assert.equal(q701.coveredServices.length, 1);
    assert.equal(q701.agency.agencyName, 'Aegean Voyages');
    assert.equal(q701.agency.businessEmail, undefined);
    assert.equal(q701.agency.phone, undefined);
    assert.equal(q701.isSelected, false);

    // Quotation 706 has empty scope -> must fail closed
    const q706 = list.find((q) => q.id === 706);
    assert.deepEqual(q706.coveredServiceIds, []);
    assert.deepEqual(q706.coveredServices, []);

    // Lookup by referenceNo also works
    const byRef = await listQuoteRequestQuotations(101, 'QMT-2026-0050', {
      role: 'traveller',
      modelsProvider: fixture.modelsProvider,
    });
    assert.equal(byRef.length, 6);

    // Wrong traveller rejected
    await assert.rejects(
      () =>
        listQuoteRequestQuotations(202, 50, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /only view quotations/i,
    );

    // Guest QuoteRequest (travellerId: null) rejected for traveller
    await assert.rejects(
      () =>
        listQuoteRequestQuotations(101, 51, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /only view quotations/i,
    );

    // Non-traveller role rejected
    await assert.rejects(
      () =>
        listQuoteRequestQuotations(101, 50, {
          role: 'agency',
          modelsProvider: fixture.modelsProvider,
        }),
      /only travellers/i,
    );
  });

  test('getQuotationForTraveller supports QuoteRequest quotations, blocks drafts and wrong travellers', async () => {
    const fixture = makeB6Fixture();

    const detail = await getQuotationForTraveller(101, 702, {
      role: 'traveller',
      modelsProvider: fixture.modelsProvider,
    });
    assert.equal(detail.id, 702);
    assert.deepEqual(detail.coveredServiceIds, [501, 502]);
    assert.equal(detail.agency.phone, undefined);

    await assert.rejects(
      () =>
        getQuotationForTraveller(101, 700, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /not found/i,
    );

    await assert.rejects(
      () =>
        getQuotationForTraveller(202, 702, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /not found/i,
    );
  });

  test('selectQuoteRequestQuotation rejects ineligible requests, wrong travellers, draft/withdrawn/revised/expired/empty-scope quotations', async () => {
    const fixture = makeB6Fixture();

    // Wrong traveller
    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(202, 50, 701, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /not found/i,
    );

    // Non-traveller
    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(101, 50, 701, {
          role: 'agency',
          modelsProvider: fixture.modelsProvider,
        }),
      /only travellers/i,
    );

    // Draft quotation
    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(101, 50, 700, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /cannot select quotation in status "draft"/i,
    );

    // Withdrawn quotation
    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(101, 50, 704, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /cannot select quotation in status "withdrawn"/i,
    );

    // Revised/superseded quotation
    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(101, 50, 705, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /cannot select quotation in status "revised"/i,
    );

    // Expired quotation
    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(101, 50, 703, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /expired quotation/i,
    );

    // Empty service scope on multi-service request
    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(101, 50, 706, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /invalid or empty service scope/i,
    );

    // Wrong request linkage
    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(202, 52, 701, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /not found/i,
    );
  });

  test('selectQuoteRequestQuotation persists selection atomically, handles idempotency, blocks second selection, and rolls back on concurrent conflict', async () => {
    const fixture = makeB6Fixture();

    const selected = await selectQuoteRequestQuotation(101, 50, 702, {
      role: 'traveller',
      modelsProvider: fixture.modelsProvider,
    });
    assert.equal(selected.alreadySelected, false);
    assert.equal(selected.quoteRequestStatus, 'customer_selected');
    assert.equal(selected.quotation.id, 702);
    assert.equal(selected.quotation.status, 'accepted_by_customer');
    assert.equal(selected.quotation.isSelected, true);

    const qr = fixture.state.quoteRequests.find((r) => r.id === 50);
    assert.equal(qr.status, 'customer_selected');
    assert.equal(qr.metadata.selectedQuotationId, 702);

    assert.ok(
      fixture.state.statusHistories.some(
        (h) => h.quotationId === 702 && h.toStatus === 'accepted_by_customer',
      ),
    );

    // Idempotent repeat selection of 702 succeeds cleanly without duplicate history
    const historyCountBefore = fixture.state.statusHistories.length;
    const repeated = await selectQuoteRequestQuotation(101, 50, 702, {
      role: 'traveller',
      modelsProvider: fixture.modelsProvider,
    });
    assert.equal(repeated.alreadySelected, true);
    assert.equal(fixture.state.statusHistories.length, historyCountBefore);

    // Selecting a competing quotation (701) after 702 is selected must be rejected
    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(101, 50, 701, {
          role: 'traveller',
          modelsProvider: fixture.modelsProvider,
        }),
      /not eligible for quotation selection/i,
    );

    // Concurrent conflict simulation: QuoteRequest.update returns [0] -> rolls back Quotation update
    const conflictFixture = makeB6Fixture();
    const models = conflictFixture.modelsProvider();
    models.QuoteRequest.update = async () => [0];
    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(101, 50, 701, {
          role: 'traveller',
          modelsProvider: () => models,
        }),
      /changed concurrently/i,
    );
    assert.equal(conflictFixture.state.quotations.find((q) => q.id === 701).status, 'submitted');
    assert.equal(conflictFixture.state.statusHistories.length, 0);
  });

  test('B6.1 (B6-AUD-01): post-selection reveals contact ONLY for selected quotation and keeps competing quotations and branding redacted', async () => {
    const fixture = makeB6Fixture();
    // Add branding with private contact info to both 701 (unselected) and 702 (selected)
    fixture.state.quotations.find((q) => q.id === 701).branding = {
      agencyName: 'Aegean Voyages',
      logoUrl: '/logo1.png',
      phone: '+90 555 111 2233',
      email: 'hidden@aegean.example',
      address: 'Bodrum Marina',
    };
    fixture.state.quotations.find((q) => q.id === 702).branding = {
      agencyName: 'Cappadocia Experts',
      logoUrl: '/logo2.png',
      phone: '+90 555 444 5566',
      email: 'hidden@cappadocia.example',
      address: 'Goreme',
    };

    // Before selection: all quotations and branding contact fields are redacted
    const before = await listQuoteRequestQuotations(101, 50, {
      role: 'traveller',
      modelsProvider: fixture.modelsProvider,
    });
    const b701 = before.find((q) => q.id === 701);
    assert.equal(b701.agency.phone, undefined);
    assert.equal(b701.branding.phone, undefined);
    assert.equal(b701.branding.email, undefined);
    assert.equal(b701.branding.agencyName, 'Aegean Voyages');

    // Select 702
    await selectQuoteRequestQuotation(101, 50, 702, {
      role: 'traveller',
      modelsProvider: fixture.modelsProvider,
    });

    // After selection: 702 reveals contact; competing 701 (submitted), 704 (withdrawn), 705 (revised) stay redacted
    const after = await listQuoteRequestQuotations(101, 50, {
      role: 'traveller',
      modelsProvider: fixture.modelsProvider,
    });
    const a702 = after.find((q) => q.id === 702);
    assert.equal(a702.agency.phone, '+90 555 444 5566');
    assert.equal(a702.agency.businessEmail, 'hidden@cappadocia.example');
    assert.equal(a702.branding.phone, '+90 555 444 5566');

    for (const competingId of [701, 704, 705]) {
      const comp = after.find((q) => q.id === competingId);
      assert.equal(comp.agency.phone, undefined);
      assert.equal(comp.agency.businessEmail, undefined);
      assert.equal(comp.agency.contactPerson, undefined);
      if (comp.branding) {
        assert.equal(comp.branding.phone, undefined);
        assert.equal(comp.branding.email, undefined);
        assert.equal(comp.branding.address, undefined);
      }
    }

    // Detail endpoint also conceals competing 701 even after QuoteRequest is customer_selected
    const detail701 = await getQuotationForTraveller(101, 701, {
      role: 'traveller',
      modelsProvider: fixture.modelsProvider,
    });
    assert.equal(detail701.agency.phone, undefined);
    assert.equal(detail701.branding.phone, undefined);
  });

  test('B6.1 (B6-AUD-02): centralized QUOTATION_SELECTED event is emitted post-commit, not duplicated on idempotent retry, and listener failures do not corrupt selection', async () => {
    assert.equal(NOTIFICATION_EVENTS.QUOTATION_SELECTED, 'QUOTATION_SELECTED');
    assert.equal(NOTIFICATION_CONSTANTS_EVENTS.QUOTATION_SELECTED, 'QUOTATION_SELECTED');

    const emitted = [];
    const legacyEmitted = [];
    const offSelected = onNotificationEvent(NOTIFICATION_EVENTS.QUOTATION_SELECTED, (payload) => {
      emitted.push(payload);
    });
    const offAccepted = onNotificationEvent(NOTIFICATION_EVENTS.QUOTATION_ACCEPTED, (payload) => {
      legacyEmitted.push(payload);
    });
    const offJob = onNotificationEvent(NOTIFICATION_EVENTS.JOB_CREATED, (payload) => {
      legacyEmitted.push(payload);
    });

    try {
      const fixture = makeB6Fixture();
      await selectQuoteRequestQuotation(101, 50, 702, {
        role: 'traveller',
        modelsProvider: fixture.modelsProvider,
      });
      assert.equal(emitted.length, 1);
      assert.deepEqual(emitted[0], {
        quotationId: 702,
        quoteRequestId: 50,
        agencyId: 20,
      });
      assert.equal(legacyEmitted.length, 0);

      // Idempotent repeat must NOT emit duplicate notification
      await selectQuoteRequestQuotation(101, 50, 702, {
        role: 'traveller',
        modelsProvider: fixture.modelsProvider,
      });
      assert.equal(emitted.length, 1);

      // Rollback must NOT emit notification
      const rollbackFixture = makeB6Fixture();
      const models = rollbackFixture.modelsProvider();
      models.QuoteRequest.update = async () => [0];
      await assert.rejects(() =>
        selectQuoteRequestQuotation(101, 50, 701, {
          role: 'traveller',
          modelsProvider: () => models,
        }),
      );
      assert.equal(emitted.length, 1);

      // Failing listener must NOT break selection
      const offFailing = onNotificationEvent(NOTIFICATION_EVENTS.QUOTATION_SELECTED, () => {
        throw new Error('Simulated listener failure');
      });
      try {
        const fixture2 = makeB6Fixture();
        const res = await selectQuoteRequestQuotation(101, 50, 701, {
          role: 'traveller',
          modelsProvider: fixture2.modelsProvider,
        });
        assert.equal(res.quotation.status, 'accepted_by_customer');
      } finally {
        offFailing();
      }
    } finally {
      offSelected();
      offAccepted();
      offJob();
    }
  });

  test('B6.1 (B6-AUD-03): idempotency check fails closed if metadata.selectedQuotationId is missing or mismatched', async () => {
    // Missing metadata.selectedQuotationId
    const missingMetaFixture = makeB6Fixture();
    missingMetaFixture.state.quoteRequests[0].status = 'customer_selected';
    missingMetaFixture.state.quoteRequests[0].metadata = {};
    missingMetaFixture.state.quotations.find((q) => q.id === 702).status = 'accepted_by_customer';

    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(101, 50, 702, {
          role: 'traveller',
          modelsProvider: missingMetaFixture.modelsProvider,
        }),
      /inconsistent/i,
    );

    // Mismatched metadata.selectedQuotationId
    const mismatchFixture = makeB6Fixture();
    mismatchFixture.state.quoteRequests[0].status = 'customer_selected';
    mismatchFixture.state.quoteRequests[0].metadata = { selectedQuotationId: 701 };
    mismatchFixture.state.quotations.find((q) => q.id === 702).status = 'accepted_by_customer';

    await assert.rejects(
      () =>
        selectQuoteRequestQuotation(101, 50, 702, {
          role: 'traveller',
          modelsProvider: mismatchFixture.modelsProvider,
        }),
      /inconsistent/i,
    );
  });
});
