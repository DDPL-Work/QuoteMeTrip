import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validatePaymentPayload } from '../../src/modules/bookings/booking.validation.js';
import { createCommissionSnapshotForBooking } from '../../src/modules/bookings/booking.service.js';
import { toPartnerBookingDto } from '../../src/modules/bookings/booking-lifecycle.service.js';
import { calculateCommission } from '../../src/modules/commissions/commission.service.js';
import { COMMISSION_TRANSITIONS } from '../../src/modules/commissions/commission.constants.js';
import { HELD_MIGRATIONS, migrateUp } from '../../src/db/runner.js';
import { createAuthenticateMiddleware } from '../../src/middleware/authenticate.js';
import { createUploadAccessHandler } from '../../src/middleware/uploadAccess.js';
import { signAccessToken } from '../../src/utils/jwt.js';
import {
  createPendingBookingPayment,
  reconcileBookingPayment,
} from '../../src/modules/bookings/booking-payments.service.js';
import { approveBookingChangeRequest } from '../../src/modules/bookings/booking-change-requests.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../src/db/migrations');

describe('Master Audit Hardening Regression Suite', () => {
  describe('Payment payload & ledger bounds', () => {
    it('rejects negative, zero, and NaN payment amounts', () => {
      assert.throws(() => validatePaymentPayload({ amount: -100 }), /positive number/i);
      assert.throws(() => validatePaymentPayload({ amount: 0 }), /positive number/i);
      assert.throws(() => validatePaymentPayload({ amount: 'abc' }), /positive number/i);
      const ok = validatePaymentPayload({
        amount: '125.55',
        currency: 'eur',
        paymentType: 'partial',
      });
      assert.equal(ok.amount, 125.55);
      assert.equal(ok.currency, 'EUR');
    });

    it('prevents cumulative pending payments from exceeding booking totalAmount', async () => {
      const booking = {
        id: 1,
        partnerId: 10,
        customerId: 20,
        status: 'confirmed',
        totalAmount: 500,
        currency: 'USD',
      };
      const existingPayments = [
        {
          id: 1,
          bookingId: 1,
          amount: 300,
          status: 'pending',
          paymentType: 'deposit',
          paymentMethod: 'bank_transfer',
          currency: 'USD',
          paymentReference: 'REF-1',
        },
      ];
      const models = {
        sequelize: { transaction: async (a, b) => (typeof a === 'function' ? a({}) : b({})) },
        Booking: { findByPk: async () => booking },
        BookingPayment: {
          findAll: async () => existingPayments,
          findOne: async () => null,
        },
        AgencyProfile: { findOne: async () => ({ id: 10, userId: 99 }) },
      };

      await assert.rejects(
        () =>
          createPendingBookingPayment(
            1,
            99,
            {
              amount: 250,
              currency: 'USD',
              paymentType: 'balance',
              paymentMethod: 'bank_transfer',
            },
            { role: 'agency', modelsProvider: () => models },
          ),
        /exceeds available balance after pending payments/i,
      );
    });

    it('rejects duplicate paymentReference when paymentType or currency differs', async () => {
      const booking = {
        id: 1,
        partnerId: 10,
        customerId: 20,
        status: 'confirmed',
        totalAmount: 500,
        currency: 'USD',
      };
      const dup = {
        id: 5,
        bookingId: 1,
        amount: 200,
        paymentType: 'deposit',
        paymentMethod: 'bank_transfer',
        currency: 'USD',
        paymentReference: 'REF-DUP',
      };
      const models = {
        sequelize: { transaction: async (a, b) => (typeof a === 'function' ? a({}) : b({})) },
        Booking: { findByPk: async () => booking },
        BookingPayment: {
          findAll: async () => [],
          findOne: async () => dup,
        },
        AgencyProfile: { findOne: async () => ({ id: 10, userId: 99 }) },
      };

      await assert.rejects(
        () =>
          createPendingBookingPayment(
            1,
            99,
            {
              amount: 200,
              currency: 'USD',
              paymentType: 'full',
              paymentMethod: 'bank_transfer',
              paymentReference: 'REF-DUP',
            },
            { role: 'agency', modelsProvider: () => models },
          ),
        /already exists/i,
      );
    });

    it('blocks reconciling a pending payment on a cancelled booking', async () => {
      const booking = {
        id: 1,
        partnerId: 10,
        customerId: 20,
        status: 'cancelled',
        totalAmount: 500,
        currency: 'USD',
      };
      const payment = {
        id: 7,
        bookingId: 1,
        amount: 200,
        status: 'pending',
        paymentType: 'deposit',
      };
      const models = {
        sequelize: { transaction: async (a, b) => (typeof a === 'function' ? a({}) : b({})) },
        Booking: { findByPk: async () => booking },
        BookingPayment: { findByPk: async () => payment },
      };

      await assert.rejects(
        () =>
          reconcileBookingPayment(1, 7, 1, {
            role: 'admin',
            targetStatus: 'completed',
            modelsProvider: () => models,
          }),
        /Cannot complete payment for a cancelled booking/i,
      );
    });
  });

  describe('Commission calculation & transition rules', () => {
    it('preserves 0% commission rate and rejects negative/out-of-range inputs', () => {
      const zeroCalc = calculateCommission(1000, 0);
      assert.equal(zeroCalc.commissionRate, 0);
      assert.equal(zeroCalc.commissionAmount, 0);
      assert.throws(() => calculateCommission(-10, 10), /non-negative/i);
      assert.throws(() => calculateCommission(1000, 150), /between 0 and 100/i);
    });

    it('forbids transitioning terminal commission statuses', () => {
      assert.deepEqual(COMMISSION_TRANSITIONS.paid, ['paid']);
      assert.deepEqual(COMMISSION_TRANSITIONS.cancelled, ['cancelled']);
      assert.deepEqual(COMMISSION_TRANSITIONS.waived, ['waived']);
    });
  });

  describe('Migration safety & runner holds', () => {
    it('enforces held migration gate in migrateUp unless ALLOW_HELD_MIGRATIONS is true', async () => {
      assert.ok(HELD_MIGRATIONS.has('202611050003-add-deduplication-key-to-notifications.js'));
      const priorApplied = readdirSync(MIGRATIONS_DIR)
        .filter((f) => f.endsWith('.js') && f < '202611050003')
        .map((name) => ({ name }));
      const fakeSequelize = {
        getQueryInterface: () => ({
          showAllTables: async () => ['SequelizeMeta'],
        }),
        query: async () => [priorApplied],
      };

      await assert.rejects(
        () => migrateUp(fakeSequelize, { allowHeldMigrations: false, skipHeldMigrations: false }),
        /currently held and requires explicit authorization/i,
      );
    });

    it('rejects held migrations in production even when skipHeldMigrations is true', async () => {
      const priorApplied = readdirSync(MIGRATIONS_DIR)
        .filter((f) => f.endsWith('.js') && f < '202611050003')
        .map((name) => ({ name }));
      const fakeSequelize = {
        getQueryInterface: () => ({
          showAllTables: async () => ['SequelizeMeta'],
        }),
        query: async () => [priorApplied],
      };

      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'production';
      try {
        await assert.rejects(
          () => migrateUp(fakeSequelize, { allowHeldMigrations: false, skipHeldMigrations: true }),
          /currently held and requires explicit authorization/i,
        );
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });

    it('skips held migrations in test mode only when skipHeldMigrations is true and allowHeldMigrations is false', async () => {
      const priorApplied = readdirSync(MIGRATIONS_DIR)
        .filter((f) => f.endsWith('.js') && f < '202611050003')
        .map((name) => ({ name }));
      const allUpToHeld = readdirSync(MIGRATIONS_DIR)
        .filter(
          (f) =>
            f.endsWith('.js') && f !== '202611050003-add-deduplication-key-to-notifications.js',
        )
        .map((name) => ({ name }));
      const fakeSequelize = {
        getQueryInterface: () => ({
          showAllTables: async () => ['SequelizeMeta'],
        }),
        query: async () => [allUpToHeld.length ? allUpToHeld : priorApplied],
      };

      const prevEnv = process.env.NODE_ENV;
      process.env.NODE_ENV = 'test';
      try {
        const done = await migrateUp(fakeSequelize, {
          allowHeldMigrations: false,
          skipHeldMigrations: true,
        });
        assert.deepStrictEqual(done, []);
      } finally {
        process.env.NODE_ENV = prevEnv;
      }
    });

    it('202611050002 uses columnName in EXPECTED_FOREIGN_KEYS and 202611170003 passes object to validateExistingColumns', () => {
      const m002 = readFileSync(
        path.join(MIGRATIONS_DIR, '202611050002-create-email-verifications.js'),
        'utf8',
      );
      assert.match(m002, /columnName:\s*'user_id'/);
      const m003 = readFileSync(
        path.join(MIGRATIONS_DIR, '202611170003-create-quote-requests.js'),
        'utf8',
      );
      assert.match(m003, /validateExistingColumns\(queryInterface,\s*TABLE_NAME,\s*\{/);
    });

    it('202611170007 down() refuses to revert when NULL travel_request_id rows exist', async () => {
      const m007 =
        await import('../../src/db/migrations/202611170007-make-quotations-travel-request-id-nullable.js');
      const fakeQi = {
        sequelize: {
          query: async () => [[{ nullCount: 2 }]],
        },
      };
      await assert.rejects(() => m007.down(fakeQi, {}), /Cannot safely revert 202611170007/);
    });

    it('202611230001 only updates legacy /travel-services/ CTA URLs', async () => {
      const m23 =
        await import('../../src/db/migrations/202611230001-update-hero-ctas-booking-routes.js');
      const calls = [];
      const fakeQi = {
        showAllTables: async () => ['hero_cta_configs'],
        bulkUpdate: async (table, values, where) => calls.push({ table, values, where }),
      };
      await m23.up(fakeQi);
      assert.equal(calls.length, 6);
      assert.ok(
        calls.every(
          (c) =>
            typeof c.where.destination_url === 'string' &&
            c.where.destination_url.startsWith('/travel-services/'),
        ),
      );
    });

    it('B7 migrations throw explicit error when prerequisite tables are missing', async () => {
      const m2801 =
        await import('../../src/db/migrations/202611280001-extend-bookings-b7-foundation.js');
      const m2802 =
        await import('../../src/db/migrations/202611280002-create-booking-service-items-and-change-requests.js');
      const m2803 =
        await import('../../src/db/migrations/202611280003-extend-booking-status-histories-b7.js');
      const fakeQi = { showAllTables: async () => [] };
      await assert.rejects(() => m2801.up(fakeQi, {}), /prerequisite table "bookings" is missing/i);
      await assert.rejects(() => m2802.up(fakeQi, {}), /prerequisite table "bookings" is missing/i);
      await assert.rejects(
        () => m2803.up(fakeQi, {}),
        /prerequisite table "booking_status_histories" is missing/i,
      );
    });

    it('202611170005, 202611180001, and 202611180003 fail closed on missing prerequisites and block unsafe drops when rows exist', async () => {
      const m1705 =
        await import('../../src/db/migrations/202611170005-create-quote-assignments.js');
      const m1801 =
        await import('../../src/db/migrations/202611180001-create-bookings-and-histories.js');
      const m1803 = await import('../../src/db/migrations/202611180003-create-booking-payments.js');

      const emptyQi = { showAllTables: async () => [] };
      await assert.rejects(
        () => m1705.up(emptyQi, {}),
        /prerequisite table "quote_requests" is missing/i,
      );
      await assert.rejects(
        () => m1801.up(emptyQi, {}),
        /prerequisite table "quotations" is missing/i,
      );
      await assert.rejects(
        () => m1803.up(emptyQi, {}),
        /prerequisite table "bookings" is missing/i,
      );

      const nonEmptyQi = {
        showAllTables: async () => ['quote_assignments', 'bookings', 'booking_payments'],
        sequelize: { query: async () => [[{ cnt: 3 }]] },
      };
      await assert.rejects(() => m1705.down(nonEmptyQi), /Cannot safely drop quote_assignments/i);
      await assert.rejects(() => m1801.down(nonEmptyQi), /Cannot safely drop bookings/i);
      await assert.rejects(() => m1803.down(nonEmptyQi), /Cannot safely drop booking_payments/i);
    });
  });

  describe('Commission snapshot consistency & Partner DTO serialization', () => {
    it('creates commission idempotently and rejects fixed commission with missing fixedCommissionAmount', async () => {
      const booking = { id: 42, totalAmount: 1000, currency: 'EUR' };
      const quotation = { id: 77, agencyId: 5, totalAmount: 1000, currency: 'EUR' };
      let createdCommission = null;
      const models = {
        Commission: {
          findOne: async () => createdCommission,
          create: async (data) => {
            createdCommission = { id: 10, ...data };
            return createdCommission;
          },
        },
        CommissionStatusHistory: { create: async () => ({ id: 1 }) },
        AgencyProfile: {
          findByPk: async () => ({ id: 5, commissionType: 'percentage', commissionRate: 12 }),
        },
      };

      const first = await createCommissionSnapshotForBooking({
        models,
        booking,
        quotation,
        actorUserId: 1,
        transaction: {},
      });
      assert.equal(first.created, true);
      assert.equal(first.commission.commissionAmount, 120);

      const second = await createCommissionSnapshotForBooking({
        models,
        booking,
        quotation,
        actorUserId: 1,
        transaction: {},
      });
      assert.equal(second.created, false);
      assert.equal(second.commission.id, 10);

      createdCommission = null;
      models.AgencyProfile.findByPk = async () => ({
        id: 5,
        commissionType: 'fixed',
        fixedCommissionAmount: null,
      });
      await assert.rejects(
        () =>
          createCommissionSnapshotForBooking({
            models,
            booking,
            quotation,
            actorUserId: 1,
            transaction: {},
          }),
        /without a valid fixedCommissionAmount/i,
      );
    });

    it('toPartnerBookingDto returns commercialSnapshot and own serviceItems without exposing private customer or commission fields', () => {
      const dto = toPartnerBookingDto(
        {
          id: 9,
          bookingReference: 'BK-20261209-AAAA',
          quotationId: 55,
          status: 'confirmed',
          currency: 'USD',
          totalAmount: 2500,
          customer: { id: 1, name: 'Private Name', email: 'secret@example.com' },
          commission: { id: 3, commissionAmount: 250 },
          commercialSnapshot: {
            quoteRequest: { id: 1, adultsCount: 2, childrenCount: 1 },
            quotation: { id: 55, totalAmount: 2500, currency: 'USD', offerScope: 'multi_service' },
            items: [{ title: 'Hotel' }],
          },
          serviceItems: [
            {
              id: 1,
              bookingId: 9,
              partnerId: 10,
              serviceType: 'hotel',
              serviceStatus: 'confirmed',
              currency: 'USD',
            },
            {
              id: 2,
              bookingId: 9,
              partnerId: 99,
              serviceType: 'transfer',
              serviceStatus: 'pending_confirmation',
              currency: 'USD',
            },
          ],
        },
        10,
      );
      assert.equal(dto.commercialSnapshot?.quotation?.totalAmount, 2500);
      assert.equal(dto.serviceItems.length, 1);
      assert.equal(dto.serviceItems[0].partnerId, 10);
      assert.equal(dto.customer, undefined);
      assert.equal(dto.commission, undefined);
    });
  });

  describe('Auth token revocation & Upload access security', () => {
    it('rejects revoked sessions and suspended users in authenticate middleware', async () => {
      process.env.JWT_ACCESS_SECRET ||= 'test-access-secret-at-least-32-characters-long';
      const token = signAccessToken({ userId: 7, role: 'traveller', tokenId: 'jti-revoked' });
      const makeReq = (auth) => ({ get: (h) => (h.toLowerCase() === 'authorization' ? auth : '') });

      const mwRevoked = createAuthenticateMiddleware({
        verifySessionAndUser: async () => ({
          user: { id: 7, status: 'active' },
          session: { id: 1, revokedAt: new Date(), expiresAt: new Date(Date.now() + 60000) },
        }),
      });
      await new Promise((resolve) => {
        mwRevoked(makeReq(`Bearer ${token}`), {}, (err) => {
          assert.match(err?.message || '', /revoked/i);
          resolve();
        });
      });

      const mwSuspended = createAuthenticateMiddleware({
        verifySessionAndUser: async () => ({
          user: { id: 7, status: 'suspended' },
          session: null,
        }),
      });
      await new Promise((resolve) => {
        mwSuspended(makeReq(`Bearer ${token}`), {}, (err) => {
          assert.match(err?.message || '', /suspended/i);
          resolve();
        });
      });
    });

    it('uploadAccess blocks traversal, dangerous extensions, unauthenticated private docs, and non-owners', async () => {
      process.env.JWT_ACCESS_SECRET ||= 'test-access-secret-at-least-32-characters-long';
      const handler = createUploadAccessHandler({
        uploadsDir: os.tmpdir(),
        findPrivateDocument: async (p) =>
          p === '/uploads/license.pdf' ? { id: 1, ownerUserId: 50 } : null,
      });

      const callHandler = (reqPath, authHeader = '') =>
        new Promise((resolve) => {
          const res = {
            statusCode: 200,
            headers: {},
            status(code) {
              this.statusCode = code;
              return this;
            },
            json(body) {
              resolve({ status: this.statusCode, body });
            },
            setHeader(k, v) {
              this.headers[k] = v;
            },
            sendFile() {
              resolve({ status: 200, body: 'SENT' });
            },
          };
          handler(
            {
              method: 'GET',
              path: reqPath,
              get: (h) => (h.toLowerCase() === 'authorization' ? authHeader : ''),
            },
            res,
            (err) => resolve({ status: 500, err }),
          );
        });

      assert.equal((await callHandler('/../secret.txt')).status, 403);
      assert.equal((await callHandler('/.gitkeep')).status, 403);
      assert.equal((await callHandler('/xss.html')).status, 403);
      assert.equal((await callHandler('/license.pdf')).status, 401);

      const otherToken = signAccessToken({ userId: 99, role: 'agency', tokenId: 'jti-other' });
      assert.equal((await callHandler('/license.pdf', `Bearer ${otherToken}`)).status, 403);
    });
  });

  describe('PAY-01 idempotency conflict & CR-01/CR-02 change request rules', () => {
    it('PAY-01 rejects reusing idempotencyKey with a different amount, currency, paymentType, or paymentMethod', async () => {
      const booking = {
        id: 1,
        partnerId: 10,
        customerId: 20,
        status: 'confirmed',
        totalAmount: 500,
        currency: 'USD',
      };
      const existingPayments = [
        {
          id: 1,
          bookingId: 1,
          amount: 100,
          currency: 'USD',
          paymentType: 'deposit',
          paymentMethod: 'bank_transfer',
          paymentReference: 'REF-1',
          status: 'pending',
          metadata: { idempotencyKey: 'idem-key-1' },
        },
      ];
      const models = {
        sequelize: { transaction: async (a, b) => (typeof a === 'function' ? a({}) : b({})) },
        Booking: { findByPk: async () => booking },
        BookingPayment: { findAll: async () => existingPayments },
        AgencyProfile: { findOne: async () => ({ id: 10, userId: 99 }) },
      };

      await assert.rejects(
        () =>
          createPendingBookingPayment(
            1,
            99,
            {
              amount: 200,
              currency: 'USD',
              paymentType: 'deposit',
              paymentMethod: 'bank_transfer',
            },
            { role: 'agency', idempotencyKey: 'idem-key-1', modelsProvider: () => models },
          ),
        /already used with a different payment payload/i,
      );
    });

    it('CR-01 applies approved structured operational changes without altering price or commission and logs before/after diff', async () => {
      const cr = {
        id: 50,
        bookingId: 1,
        bookingServiceItemId: 10,
        requestType: 'modification',
        status: 'pending',
        requestedChanges: {
          startDate: '2026-12-20',
          endDate: '2026-12-25',
          passengerCount: 4,
          _meta: { previousBookingStatus: 'confirmed', previousServiceItemStatus: 'confirmed' },
        },
      };
      const item = {
        id: 10,
        bookingId: 1,
        partnerId: 7,
        serviceStatus: 'modification_requested',
        startDate: '2026-12-10',
        endDate: '2026-12-15',
        passengerCount: 2,
      };
      const booking = {
        id: 1,
        partnerId: 7,
        customerId: 3,
        bookingReference: 'BK-1',
        status: 'modification_requested',
        totalAmount: 2000,
      };
      let updatedItemArgs = null;
      let recordedHistoryMeta = null;

      const models = {
        sequelize: { transaction: async (a, b) => (typeof a === 'function' ? a({}) : b({})) },
        BookingChangeRequest: {
          findByPk: async () => cr,
          findAll: async () => [cr],
          update: async () => [1],
        },
        Booking: {
          findByPk: async () => booking,
          update: async () => [1],
        },
        BookingServiceItem: {
          findByPk: async () => item,
          findAll: async () => [item],
          update: async (vals) => {
            if (vals.startDate) updatedItemArgs = vals;
            return [1];
          },
        },
        BookingStatusHistory: {
          create: async (data) => {
            recordedHistoryMeta = data.metadata;
            return { id: 1 };
          },
        },
      };

      const res = await approveBookingChangeRequest(50, 1, {
        role: 'admin',
        responseNotes: 'Approved dates',
        modelsProvider: () => models,
      });
      assert.equal(res.bookingStatus, 'confirmed');
      assert.equal(updatedItemArgs?.startDate, '2026-12-20');
      assert.equal(updatedItemArgs?.passengerCount, 4);
      assert.equal(recordedHistoryMeta?.modificationAudit?.beforeValues?.passengerCount, 2);
      assert.equal(recordedHistoryMeta?.modificationAudit?.afterValues?.passengerCount, 4);
      assert.equal(recordedHistoryMeta?.modificationAudit?.pricingUnchanged, true);
      assert.equal(recordedHistoryMeta?.modificationAudit?.commissionUnchanged, true);
    });

    it('CR-02 sets cancelledAt and cancels unpaid commission on full cancellation, while preserving paid commissions', async () => {
      const cr = {
        id: 60,
        bookingId: 2,
        bookingServiceItemId: null,
        requestType: 'cancellation',
        status: 'pending',
        requestedChanges: { _meta: { previousBookingStatus: 'confirmed' } },
      };
      const booking = {
        id: 2,
        partnerId: 7,
        customerId: 3,
        bookingReference: 'BK-2',
        status: 'cancellation_requested',
      };
      let bookingUpdatePayload = null;
      let commissionUpdatePayload = null;
      const commission = {
        id: 9,
        bookingId: 2,
        status: 'confirmed',
        update: async (vals) => {
          commissionUpdatePayload = vals;
        },
      };

      const models = {
        sequelize: { transaction: async (a, b) => (typeof a === 'function' ? a({}) : b({})) },
        BookingChangeRequest: {
          findByPk: async () => cr,
          findAll: async () => [cr],
          update: async () => [1],
        },
        Booking: {
          findByPk: async () => booking,
          update: async (vals) => {
            bookingUpdatePayload = vals;
            return [1];
          },
        },
        BookingServiceItem: { findAll: async () => [] },
        Commission: { findOne: async () => commission },
        CommissionStatusHistory: { create: async () => ({ id: 1 }) },
        BookingStatusHistory: { create: async () => ({ id: 1 }) },
      };

      await approveBookingChangeRequest(60, 1, { role: 'admin', modelsProvider: () => models });
      assert.equal(bookingUpdatePayload?.status, 'cancelled');
      assert.ok(bookingUpdatePayload?.cancelledAt instanceof Date);
      assert.equal(commissionUpdatePayload?.status, 'cancelled');

      // Paid commission must NEVER be overwritten
      commissionUpdatePayload = null;
      commission.status = 'paid';
      await approveBookingChangeRequest(60, 1, { role: 'admin', modelsProvider: () => models });
      assert.equal(commissionUpdatePayload, null);
    });
  });
});
