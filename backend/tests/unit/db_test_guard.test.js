import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'node:test';
import { HELD_MIGRATIONS, migrateUp, migrateDown } from '../../src/db/runner.js';
import {
  assertIsolatedTestEnvironment,
  resolveMigrationsTestDbName,
  assertConnectedDatabaseIdentity,
  getMigrationPartition,
  createBlockedAwareTestRunner,
} from '../helpers/db-test-guard.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../src/db/migrations');

describe('db-test-guard isolation & migration partition', () => {
  test('rejects non-test NODE_ENV, non-loopback host, and protected DB names', () => {
    assert.throws(
      () =>
        assertIsolatedTestEnvironment({
          env: { NODE_ENV: 'staging', DB_HOST: '127.0.0.1' },
          targetDbName: 'quotemetrip_staging_test',
        }),
      /must be "test"/,
    );
    assert.throws(
      () =>
        assertIsolatedTestEnvironment({
          env: { NODE_ENV: 'test', DB_HOST: '10.0.0.5' },
          targetDbName: 'quotemetrip_staging_test',
        }),
      /non-loopback/,
    );
    assert.throws(
      () =>
        assertIsolatedTestEnvironment({
          env: { NODE_ENV: 'test', DB_HOST: '127.0.0.1' },
          targetDbName: 'troublefree_holiday',
        }),
      /protected database/,
    );
    assert.throws(
      () =>
        assertIsolatedTestEnvironment({
          env: { NODE_ENV: 'test', DB_HOST: '127.0.0.1' },
          targetDbName: 'quotemetrip_staging',
        }),
      /must end with "_test"/,
    );
  });

  test('resolveMigrationsTestDbName requires explicit DB_MIGRATIONS_TEST_NAME distinct from DB_TEST_NAME', () => {
    assert.throws(
      () =>
        resolveMigrationsTestDbName({
          NODE_ENV: 'test',
          DB_HOST: '127.0.0.1',
          DB_TEST_NAME: 'quotemetrip_staging_test',
        }),
      /must be explicitly configured/,
    );
    assert.throws(
      () =>
        resolveMigrationsTestDbName({
          NODE_ENV: 'test',
          DB_HOST: '127.0.0.1',
          DB_TEST_NAME: 'quotemetrip_staging_test',
          DB_MIGRATIONS_TEST_NAME: 'quotemetrip_staging_test',
        }),
      /must differ from DB_TEST_NAME/,
    );
    assert.equal(
      resolveMigrationsTestDbName({
        NODE_ENV: 'test',
        DB_HOST: '127.0.0.1',
        DB_PORT: '3308',
        DB_TEST_NAME: 'quotemetrip_staging_test',
        DB_MIGRATIONS_TEST_NAME: 'quotemetrip_staging_migrations_test',
      }),
      'quotemetrip_staging_migrations_test',
    );
  });

  test('assertConnectedDatabaseIdentity validates SELECT DATABASE() and loopback host', async () => {
    const fakeSeq = {
      config: { host: '127.0.0.1' },
      query: async () => [[{ currentDb: 'quotemetrip_staging_migrations_test' }]],
    };
    assert.equal(
      await assertConnectedDatabaseIdentity(fakeSeq, 'quotemetrip_staging_migrations_test'),
      'quotemetrip_staging_migrations_test',
    );
    await assert.rejects(
      () => assertConnectedDatabaseIdentity(fakeSeq, 'quotemetrip_staging_test'),
      /Connected database mismatch/,
    );
  });

  test('getMigrationPartition accurately classifies 66 total, 47 pre-hold, 1 held, 18 downstream', async () => {
    const partition = await getMigrationPartition(MIGRATIONS_DIR, HELD_MIGRATIONS);
    assert.equal(partition.totalDiscovered, 66);
    assert.equal(partition.permittedBeforeHold.length, 47);
    assert.equal(partition.heldMigrations.length, 1);
    assert.equal(partition.downstreamAfterHold.length, 18);
    assert.equal(
      partition.heldMigrations[0],
      '202611050003-add-deduplication-key-to-notifications.js',
    );
  });

  test('createBlockedAwareTestRunner skips without executing test body when blockedReason is set', async () => {
    let blockedCallbackExecuted = false;
    let skippedMessage = null;
    const registered = [];
    const fakeTestFn = (name, wrapper) => {
      registered.push({ name, wrapper });
    };

    const runBlocked = createBlockedAwareTestRunner(
      fakeTestFn,
      () => 'BLOCKED_BY_HELD_MIGRATION: Missing tables [agency_profiles]',
    );
    runBlocked('1. Blocked booking test', async () => {
      blockedCallbackExecuted = true;
      throw new Error('Should never execute');
    });

    assert.equal(registered.length, 1);
    await registered[0].wrapper({
      skip: (msg) => {
        skippedMessage = msg;
      },
    });
    assert.equal(blockedCallbackExecuted, false);
    assert.match(skippedMessage, /BLOCKED_BY_HELD_MIGRATION/);

    let unblockedCallbackExecuted = false;
    const runReady = createBlockedAwareTestRunner(fakeTestFn, () => null);
    runReady('2. Unblocked booking test', async () => {
      unblockedCallbackExecuted = true;
    });
    await registered[1].wrapper({
      skip: () => {
        throw new Error('Should not skip when unblocked');
      },
    });
    assert.equal(unblockedCallbackExecuted, true);
  });

  test('SKIP_HELD_MIGRATIONS=true is ignored outside NODE_ENV=test and skips held migration only in test mode', async () => {
    const prevEnv = process.env.NODE_ENV;
    const partition = await getMigrationPartition(MIGRATIONS_DIR, HELD_MIGRATIONS);
    const fakeSeq = {
      getQueryInterface: () => ({ showAllTables: async () => ['SequelizeMeta'] }),
      query: async () => [partition.permittedBeforeHold.map((name) => ({ name }))],
    };
    try {
      process.env.NODE_ENV = 'staging';
      await assert.rejects(
        () => migrateUp(fakeSeq, { allowHeldMigrations: false, skipHeldMigrations: true }),
        /currently held/,
      );
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });

  test('assertConnectedDatabaseIdentity rejects port mismatch and assertIsolatedTestEnvironment aligns default port', async () => {
    const conn = assertIsolatedTestEnvironment({
      env: { NODE_ENV: 'test', DB_HOST: '127.0.0.1' },
      targetDbName: 'quotemetrip_migrations_test',
      disallowSameAsDbTestName: true,
    });
    assert.equal(conn.port, 3306);

    const fakeSeq = {
      config: { host: '127.0.0.1', port: 3307 },
      query: async () => [[{ currentDb: 'quotemetrip_migrations_test' }]],
    };
    await assert.rejects(
      () =>
        assertConnectedDatabaseIdentity(fakeSeq, 'quotemetrip_migrations_test', {
          expectedHost: '127.0.0.1',
          expectedPort: 3306,
        }),
      /Connected port mismatch/,
    );
  });

  test('migrateDown enforces database identity and protects production and shared test databases', async () => {
    const prevEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'test';
      await assert.rejects(
        () =>
          migrateDown(
            {
              config: { host: '127.0.0.1', database: 'troublefree_holiday' },
              query: async () => [[{ currentDb: 'troublefree_holiday' }]],
            },
            1,
          ),
        /protected\/non-test database/,
      );

      await assert.rejects(
        () =>
          migrateDown(
            {
              config: { host: '127.0.0.1', database: 'troublefree_holiday_test' },
              query: async () => [[{ currentDb: 'troublefree_holiday_test' }]],
            },
            1,
          ),
        /shared test database/,
      );

      process.env.NODE_ENV = 'production';
      await assert.rejects(
        () =>
          migrateDown(
            {
              config: { host: '127.0.0.1', database: 'troublefree_holiday' },
              query: async () => [[{ currentDb: 'troublefree_holiday' }]],
            },
            1,
          ),
        /production without explicit authorization/,
      );
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
