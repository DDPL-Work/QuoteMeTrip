import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Sequelize } from 'sequelize';
import { initModels } from '../../src/db/models/index.js';
import { QUOTE_REQUEST_STATUSES } from '../../src/db/models/QuoteRequest.js';
import { QUOTATION_OFFER_SCOPES } from '../../src/db/models/Quotation.js';

import * as m1 from '../../src/db/migrations/202611270001-extend-quote-requests-lifecycle.js';
import * as m2 from '../../src/db/migrations/202611270002-extend-quote-request-services-and-agency-availability.js';
import * as m3 from '../../src/db/migrations/202611270003-create-quote-assignment-services-and-quotation-scopes.js';
import * as m4 from '../../src/db/migrations/202611270004-add-offer-scope-to-quotations.js';

describe('Phase B1: Models & Associations Initialization (Offline)', () => {
  const sequelize = new Sequelize('quotemetrip_test', 'user', 'pass', {
    dialect: 'mysql',
    logging: false,
  });
  const models = initModels(sequelize);

  test('QuoteRequest supports all 9-step lifecycle statuses plus legacy statuses and timestamps', () => {
    const expectedStatuses = [
      'draft',
      'submitted',
      'under_review',
      'partner_assigned',
      'waiting_for_offers',
      'offers_ready',
      'customer_selected',
      'booking_handoff',
      'closed',
      'cancelled',
      'matching',
      'quoted',
      'accepted',
      'completed',
    ];
    for (const st of expectedStatuses) {
      assert.ok(QUOTE_REQUEST_STATUSES.includes(st), `Missing status: ${st}`);
    }
    const attrs = models.QuoteRequest.getAttributes();
    assert.ok(attrs.submittedAt, 'QuoteRequest.submittedAt must exist');
    assert.ok(attrs.closedAt, 'QuoteRequest.closedAt must exist');
    assert.strictEqual(attrs.submittedAt.field, 'submitted_at');
    assert.strictEqual(attrs.closedAt.field, 'closed_at');
  });

  test('QuoteRequestService includes destinationCity and passengerCount relational fields', () => {
    const attrs = models.QuoteRequestService.getAttributes();
    assert.ok(attrs.destinationCity, 'destinationCity must exist');
    assert.ok(attrs.passengerCount, 'passengerCount must exist');
    assert.strictEqual(attrs.destinationCity.field, 'destination_city');
    assert.strictEqual(attrs.passengerCount.field, 'passenger_count');
  });

  test('Quotation includes offerScope ENUM with single_service default', () => {
    assert.deepStrictEqual(QUOTATION_OFFER_SCOPES, [
      'single_service',
      'multi_service',
      'consolidated',
    ]);
    const attrs = models.Quotation.getAttributes();
    assert.ok(attrs.offerScope, 'Quotation.offerScope must exist');
    assert.strictEqual(attrs.offerScope.field, 'offer_scope');
    assert.strictEqual(attrs.offerScope.defaultValue, 'single_service');
    assert.strictEqual(attrs.offerScope.allowNull, false);
  });

  test('AgencyProfile includes isAcceptingRequests defaulting to true', () => {
    const attrs = models.AgencyProfile.getAttributes();
    assert.ok(attrs.isAcceptingRequests, 'AgencyProfile.isAcceptingRequests must exist');
    assert.strictEqual(attrs.isAcceptingRequests.field, 'is_accepting_requests');
    assert.strictEqual(attrs.isAcceptingRequests.defaultValue, true);
    assert.strictEqual(attrs.isAcceptingRequests.allowNull, false);
  });

  test('QuoteAssignmentService and QuotationServiceScope register unique constraints and associations', () => {
    assert.ok(models.QuoteAssignmentService, 'QuoteAssignmentService must be registered');
    assert.ok(models.QuotationServiceScope, 'QuotationServiceScope must be registered');

    const qasIndexes = models.QuoteAssignmentService.options.indexes || [];
    assert.ok(
      qasIndexes.some((idx) => idx.name === 'uq_qas_assignment_service' && idx.unique === true),
      'uq_qas_assignment_service unique index must be configured',
    );

    const qssIndexes = models.QuotationServiceScope.options.indexes || [];
    assert.ok(
      qssIndexes.some((idx) => idx.name === 'uq_qss_quotation_service' && idx.unique === true),
      'uq_qss_quotation_service unique index must be configured',
    );

    assert.ok(models.QuoteAssignment.associations.serviceLinks);
    assert.ok(models.QuoteAssignment.associations.assignedServices);
    assert.ok(models.QuoteRequestService.associations.assignmentLinks);
    assert.ok(models.QuoteRequestService.associations.assignments);
    assert.ok(models.Quotation.associations.serviceScopes);
    assert.ok(models.Quotation.associations.coveredServices);
    assert.ok(models.QuoteRequestService.associations.quotationScopes);
    assert.ok(models.QuoteRequestService.associations.quotations);

    // Existing Booking associations remain intact
    assert.ok(models.QuoteRequest.associations.booking);
    assert.ok(models.Booking.associations.quoteRequest);
    assert.ok(models.Booking.associations.quotation);
  });
});

describe('Phase B1: Additive Migrations Mocked Execution', () => {
  function createMockQueryInterface() {
    const tables = new Map([
      ['quote_requests', { id: {}, status: {} }],
      ['quote_request_services', { id: {}, service_type: {} }],
      ['agency_profiles', { id: {}, status: {} }],
      ['quotations', { id: {}, quotation_type: {} }],
      ['quote_assignments', { id: {} }],
    ]);
    const indexes = new Map();
    const ops = [];

    return {
      ops,
      tables,
      indexes,
      sequelize: {
        async query(sql) {
          ops.push({ type: 'query', sql });
          return [[]];
        },
      },
      async showAllTables() {
        return Array.from(tables.keys());
      },
      async describeTable(name) {
        return tables.get(name) || {};
      },
      async createTable(name, cols) {
        tables.set(name, { ...cols });
        ops.push({ type: 'createTable', name, cols: Object.keys(cols) });
      },
      async dropTable(name) {
        tables.delete(name);
        ops.push({ type: 'dropTable', name });
      },
      async addColumn(table, col, def) {
        const current = tables.get(table) || {};
        current[col] = def;
        tables.set(table, current);
        ops.push({ type: 'addColumn', table, col });
      },
      async removeColumn(table, col) {
        const current = tables.get(table) || {};
        delete current[col];
        tables.set(table, current);
        ops.push({ type: 'removeColumn', table, col });
      },
      async showIndex(table) {
        return indexes.get(table) || [];
      },
      async addIndex(table, fields, options = {}) {
        const list = indexes.get(table) || [];
        list.push({ name: options.name, fields, unique: Boolean(options.unique) });
        indexes.set(table, list);
        ops.push({ type: 'addIndex', table, name: options.name, fields });
      },
    };
  }

  test('all 4 B1 migrations run up and down cleanly against mocked queryInterface', async () => {
    const qi = createMockQueryInterface();

    for (const mig of [m1, m2, m3, m4]) {
      assert.strictEqual(typeof mig.up, 'function');
      assert.strictEqual(typeof mig.down, 'function');
      await mig.up(qi, Sequelize);
    }

    assert.ok(qi.tables.has('quote_assignment_services'));
    assert.ok(qi.tables.has('quotation_service_scopes'));
    assert.ok(qi.tables.get('quote_requests').submitted_at);
    assert.ok(qi.tables.get('quote_requests').closed_at);
    assert.ok(qi.tables.get('quote_request_services').destination_city);
    assert.ok(qi.tables.get('quote_request_services').passenger_count);
    assert.ok(qi.tables.get('agency_profiles').is_accepting_requests);
    assert.ok(qi.tables.get('quotations').offer_scope);

    for (const mig of [m4, m3, m2, m1]) {
      await mig.down(qi, Sequelize);
    }

    assert.ok(!qi.tables.has('quote_assignment_services'));
    assert.ok(!qi.tables.has('quotation_service_scopes'));
    assert.ok(!qi.tables.get('quotations').offer_scope);
    assert.ok(!qi.tables.get('agency_profiles').is_accepting_requests);
  });
});
