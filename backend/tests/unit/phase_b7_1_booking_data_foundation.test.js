import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { Sequelize } from 'sequelize';
import { initModels } from '../../src/db/models/index.js';
import { BOOKING_STATUSES, BOOKING_TRANSITIONS } from '../../src/db/models/Booking.js';
import { BOOKING_SERVICE_ITEM_STATUSES } from '../../src/db/models/BookingServiceItem.js';
import {
  BOOKING_CHANGE_REQUEST_TYPES,
  BOOKING_CHANGE_REQUEST_STATUSES,
} from '../../src/db/models/BookingChangeRequest.js';

import * as m1 from '../../src/db/migrations/202611280001-extend-bookings-b7-foundation.js';
import * as m2 from '../../src/db/migrations/202611280002-create-booking-service-items-and-change-requests.js';
import * as m3 from '../../src/db/migrations/202611280003-extend-booking-status-histories-b7.js';

describe('Phase B7.1: Booking Data Foundation Models & Associations (Offline)', () => {
  const sequelize = new Sequelize('quotemetrip_test', 'user', 'pass', {
    dialect: 'mysql',
    logging: false,
  });
  const models = initModels(sequelize);

  test('Booking includes B7 statuses, transitions, and nullable commercialSnapshot while preserving legacy fields', () => {
    const expectedStatuses = [
      'pending_partner_confirmation',
      'partially_confirmed',
      'confirmed',
      'modification_requested',
      'cancellation_requested',
      'rejected',
      'completed',
      'cancelled',
    ];
    for (const st of expectedStatuses) {
      assert.ok(BOOKING_STATUSES.includes(st), `Missing Booking status: ${st}`);
      assert.ok(Array.isArray(BOOKING_TRANSITIONS[st]), `Missing transition list for: ${st}`);
    }

    const attrs = models.Booking.getAttributes();
    assert.ok(attrs.commercialSnapshot, 'Booking.commercialSnapshot must exist');
    assert.strictEqual(attrs.commercialSnapshot.field, 'commercial_snapshot');
    assert.strictEqual(attrs.commercialSnapshot.allowNull, true);

    // Legacy compatibility fields remain intact
    assert.ok(attrs.quotationId, 'Booking.quotationId must remain');
    assert.ok(attrs.servicesSummary, 'Booking.servicesSummary must remain');
    assert.ok(attrs.travelRequestId, 'Booking.travelRequestId must remain');
  });

  test('BookingServiceItem defines required fields, nullable allocatedAmount, statuses, and indexes', () => {
    assert.ok(models.BookingServiceItem, 'BookingServiceItem must be registered');
    assert.deepStrictEqual(BOOKING_SERVICE_ITEM_STATUSES, [
      'pending_confirmation',
      'confirmed',
      'rejected',
      'modification_requested',
      'cancellation_requested',
      'cancelled',
      'completed',
    ]);

    const attrs = models.BookingServiceItem.getAttributes();
    assert.strictEqual(attrs.bookingId.allowNull, false);
    assert.strictEqual(attrs.partnerId.allowNull, false);
    assert.strictEqual(attrs.quoteRequestServiceId.allowNull, false);
    assert.strictEqual(attrs.serviceType.allowNull, false);
    assert.strictEqual(attrs.serviceStatus.defaultValue, 'pending_confirmation');
    assert.strictEqual(attrs.allocatedAmount.allowNull, true);
    assert.strictEqual(attrs.allocatedAmount.field, 'allocated_amount');
    assert.strictEqual(attrs.serviceSnapshot.allowNull, true);
    assert.strictEqual(attrs.serviceSnapshot.field, 'service_snapshot');

    const indexes = models.BookingServiceItem.options.indexes || [];
    assert.ok(
      indexes.some((idx) => idx.name === 'uq_bsi_booking_service' && idx.unique === true),
      'uq_bsi_booking_service unique index must be configured',
    );
    assert.ok(
      indexes.some((idx) => idx.name === 'idx_bsi_booking_status'),
      'idx_bsi_booking_status index must be configured',
    );
    assert.ok(
      indexes.some((idx) => idx.name === 'idx_bsi_partner_status'),
      'idx_bsi_partner_status index must be configured',
    );
  });

  test('BookingChangeRequest defines unified modification/cancellation schema with nullable bookingServiceItemId', () => {
    assert.ok(models.BookingChangeRequest, 'BookingChangeRequest must be registered');
    assert.deepStrictEqual(BOOKING_CHANGE_REQUEST_TYPES, ['modification', 'cancellation']);
    assert.deepStrictEqual(BOOKING_CHANGE_REQUEST_STATUSES, [
      'pending',
      'approved',
      'declined',
      'withdrawn',
    ]);

    const attrs = models.BookingChangeRequest.getAttributes();
    assert.strictEqual(attrs.bookingId.allowNull, false);
    assert.strictEqual(attrs.bookingServiceItemId.allowNull, true);
    assert.strictEqual(attrs.bookingServiceItemId.field, 'booking_service_item_id');
    assert.strictEqual(attrs.status.defaultValue, 'pending');
    assert.strictEqual(attrs.requestedChanges.allowNull, true);
    assert.strictEqual(attrs.respondedByUserId.allowNull, true);
    assert.strictEqual(attrs.respondedAt.allowNull, true);

    // Must not cascade-delete change request audit records
    assert.strictEqual(attrs.bookingId.onDelete, 'RESTRICT');
  });

  test('BookingStatusHistory includes nullable service-item and audit metadata fields', () => {
    const attrs = models.BookingStatusHistory.getAttributes();
    assert.ok(attrs.bookingServiceItemId, 'bookingServiceItemId must exist');
    assert.strictEqual(attrs.bookingServiceItemId.allowNull, true);
    assert.strictEqual(attrs.bookingServiceItemId.field, 'booking_service_item_id');
    assert.strictEqual(attrs.actorRole.allowNull, true);
    assert.strictEqual(attrs.actorRole.field, 'actor_role');
    assert.strictEqual(attrs.action.allowNull, true);
    assert.strictEqual(attrs.source.allowNull, true);
  });

  test('Sequelize associations link Booking, BookingServiceItem, BookingChangeRequest, BookingStatusHistory, and Commission', () => {
    assert.ok(models.Booking.associations.serviceItems);
    assert.ok(models.Booking.associations.changeRequests);
    assert.ok(models.Booking.associations.statusHistories);
    assert.ok(models.Booking.associations.commission);
    assert.ok(models.BookingServiceItem.associations.booking);
    assert.ok(models.BookingServiceItem.associations.quoteRequestService);
    assert.ok(models.BookingServiceItem.associations.partner);
    assert.ok(models.BookingServiceItem.associations.changeRequests);
    assert.ok(models.BookingServiceItem.associations.statusHistories);
    assert.ok(models.BookingChangeRequest.associations.booking);
    assert.ok(models.BookingChangeRequest.associations.serviceItem);
    assert.ok(models.BookingStatusHistory.associations.serviceItem);
  });
});

describe('Phase B7.1: Additive Migrations Mocked Execution & Rollback Safety', () => {
  function createMockQueryInterface({
    existingTables = [],
    columnsByTable = {},
    enumInUseCount = 0,
  } = {}) {
    const calls = [];
    const qi = {
      calls,
      sequelize: {
        async query(sql) {
          calls.push({ op: 'query', sql });
          if (sql.includes('SELECT COUNT(*)')) {
            return [[{ cnt: enumInUseCount }]];
          }
          return [[]];
        },
      },
      async showAllTables() {
        return existingTables;
      },
      async describeTable(table) {
        return columnsByTable[table] || {};
      },
      async addColumn(table, column, spec) {
        calls.push({ op: 'addColumn', table, column, spec });
      },
      async removeColumn(table, column) {
        calls.push({ op: 'removeColumn', table, column });
      },
      async createTable(table, attrs) {
        calls.push({ op: 'createTable', table, attrs });
      },
      async dropTable(table) {
        calls.push({ op: 'dropTable', table });
      },
      async addIndex(table, fields, opts) {
        calls.push({ op: 'addIndex', table, fields, opts });
      },
      async removeIndex(table, name) {
        calls.push({ op: 'removeIndex', table, name });
      },
    };
    return qi;
  }

  test('migration 202611280001 extends bookings safely and blocks unsafe ENUM shrinkage in down()', async () => {
    const qiUp = createMockQueryInterface({
      existingTables: ['bookings'],
      columnsByTable: { bookings: { id: {}, status: {} } },
    });
    await m1.up(qiUp, Sequelize);
    assert.ok(
      qiUp.calls.some((c) => c.op === 'addColumn' && c.column === 'commercial_snapshot'),
      'commercial_snapshot column must be added',
    );
    assert.ok(
      qiUp.calls.some((c) => c.op === 'query' && c.sql.includes('partially_confirmed')),
      'bookings.status ENUM must be extended',
    );

    // Unsafe rollback when rows use B7 statuses must throw
    const qiUnsafeDown = createMockQueryInterface({
      existingTables: ['bookings'],
      columnsByTable: { bookings: { id: {}, status: {}, commercial_snapshot: {} } },
      enumInUseCount: 2,
    });
    await assert.rejects(() => m1.down(qiUnsafeDown), /cannot safely narrow bookings\.status/i);

    // Safe rollback when no rows use B7 statuses
    const qiSafeDown = createMockQueryInterface({
      existingTables: ['bookings'],
      columnsByTable: { bookings: { id: {}, status: {}, commercial_snapshot: {} } },
      enumInUseCount: 0,
    });
    await m1.down(qiSafeDown);
    assert.ok(
      qiSafeDown.calls.some((c) => c.op === 'removeColumn' && c.column === 'commercial_snapshot'),
    );
  });

  test('migration 202611280002 creates and drops booking_service_items and booking_change_requests', async () => {
    const qiUp = createMockQueryInterface({ existingTables: ['bookings'] });
    await m2.up(qiUp, Sequelize);
    assert.ok(
      qiUp.calls.some((c) => c.op === 'createTable' && c.table === 'booking_service_items'),
    );
    assert.ok(
      qiUp.calls.some((c) => c.op === 'createTable' && c.table === 'booking_change_requests'),
    );
    assert.ok(
      qiUp.calls.some((c) => c.op === 'addIndex' && c.opts?.name === 'uq_bsi_booking_service'),
    );

    const qiDown = createMockQueryInterface({
      existingTables: ['bookings', 'booking_service_items', 'booking_change_requests'],
    });
    await m2.down(qiDown);
    assert.ok(
      qiDown.calls.some((c) => c.op === 'dropTable' && c.table === 'booking_change_requests'),
    );
    assert.ok(
      qiDown.calls.some((c) => c.op === 'dropTable' && c.table === 'booking_service_items'),
    );
  });

  test('migration 202611280003 extends and rolls back booking_status_histories safely', async () => {
    const qiUp = createMockQueryInterface({
      existingTables: ['booking_status_histories'],
      columnsByTable: { booking_status_histories: { id: {}, booking_id: {} } },
    });
    await m3.up(qiUp, Sequelize);
    for (const col of ['booking_service_item_id', 'actor_role', 'action', 'source']) {
      assert.ok(
        qiUp.calls.some((c) => c.op === 'addColumn' && c.column === col),
        `Missing addColumn for ${col}`,
      );
    }

    const qiDown = createMockQueryInterface({
      existingTables: ['booking_status_histories'],
      columnsByTable: {
        booking_status_histories: {
          booking_service_item_id: {},
          actor_role: {},
          action: {},
          source: {},
        },
      },
    });
    await m3.down(qiDown);
    for (const col of ['booking_service_item_id', 'actor_role', 'action', 'source']) {
      assert.ok(
        qiDown.calls.some((c) => c.op === 'removeColumn' && c.column === col),
        `Missing removeColumn for ${col}`,
      );
    }
  });
});
