import test from 'node:test';
import assert from 'node:assert/strict';
import { quoteRequestService } from '../../src/modules/quote-requests/quote-request.service.js';

function createStubService(record, bookingCount = 0) {
  const destroyed = { quoteRequest: false, assignments: false, services: false, history: false };

  const mockRecord = record
    ? {
        ...record,
        async save() {
          throw new Error('save() should not be called for hard-delete');
        },
        async destroy() {
          destroyed.quoteRequest = true;
        },
      }
    : null;

  const origGetModels = quoteRequestService._getModels;
  quoteRequestService._getModels = () => ({
    QuoteRequest: {
      findOne: async () => mockRecord,
    },
    QuoteAssignment: {
      destroy: async () => {
        destroyed.assignments = true;
      },
    },
    QuoteRequestService: {
      destroy: async () => {
        destroyed.services = true;
      },
    },
    QuoteStatusHistory: {
      destroy: async () => {
        destroyed.history = true;
      },
    },
    Booking: {
      count: async () => bookingCount,
    },
  });

  return {
    destroyed,
    restore() {
      quoteRequestService._getModels = origGetModels;
    },
  };
}

for (const status of ['draft', 'submitted', 'cancelled']) {
  test(`owning traveller hard-deletes own ${status} quote request`, async () => {
    const stub = createStubService({
      id: 240,
      referenceNo: `QMT-20261226-${status.toUpperCase()}`,
      travellerId: 11,
      status,
    });
    try {
      const res = await quoteRequestService.deleteOrCancelTravellerQuoteRequest(
        `QMT-20261226-${status.toUpperCase()}`,
        11,
      );
      assert.equal(res.deleted, true);
      assert.equal(res.hardDeleted, true);
      assert.equal(stub.destroyed.quoteRequest, true);
      assert.equal(stub.destroyed.assignments, true);
      assert.equal(stub.destroyed.services, true);
      assert.equal(stub.destroyed.history, true);
    } finally {
      stub.restore();
    }
  });
}

test('another traveller receives 403 AUTH_FORBIDDEN', async () => {
  const stub = createStubService({
    id: 242,
    referenceNo: 'QMT-20261226-OTHER',
    travellerId: 99,
    status: 'submitted',
  });
  try {
    await assert.rejects(
      () => quoteRequestService.deleteOrCancelTravellerQuoteRequest('QMT-20261226-OTHER', 11),
      (err) => err.statusCode === 403 && err.code === 'AUTH_FORBIDDEN',
    );
    assert.equal(stub.destroyed.quoteRequest, false);
  } finally {
    stub.restore();
  }
});

test('unowned (travellerId: null) quote request receives 403 AUTH_FORBIDDEN', async () => {
  const stub = createStubService({
    id: 243,
    referenceNo: 'QMT-20261226-GUEST',
    travellerId: null,
    status: 'submitted',
  });
  try {
    await assert.rejects(
      () => quoteRequestService.deleteOrCancelTravellerQuoteRequest('QMT-20261226-GUEST', 11),
      (err) => err.statusCode === 403 && err.code === 'AUTH_FORBIDDEN',
    );
    assert.equal(stub.destroyed.quoteRequest, false);
  } finally {
    stub.restore();
  }
});

test('cannot delete quote request in booking_handoff / accepted / completed', async () => {
  for (const status of ['booking_handoff', 'accepted', 'completed']) {
    const stub = createStubService({
      id: 244,
      referenceNo: 'QMT-20261226-LOCKED',
      travellerId: 11,
      status,
    });
    try {
      await assert.rejects(
        () => quoteRequestService.deleteOrCancelTravellerQuoteRequest('QMT-20261226-LOCKED', 11),
        (err) => /booking handoff|completion/i.test(err.message),
      );
      assert.equal(stub.destroyed.quoteRequest, false);
    } finally {
      stub.restore();
    }
  }
});

test('cannot delete quote request linked to an active booking', async () => {
  const stub = createStubService(
    {
      id: 245,
      referenceNo: 'QMT-20261226-BOOKED',
      travellerId: 11,
      status: 'submitted',
    },
    1,
  );
  try {
    await assert.rejects(
      () => quoteRequestService.deleteOrCancelTravellerQuoteRequest('QMT-20261226-BOOKED', 11),
      (err) => /associated booking/i.test(err.message),
    );
    assert.equal(stub.destroyed.quoteRequest, false);
  } finally {
    stub.restore();
  }
});
