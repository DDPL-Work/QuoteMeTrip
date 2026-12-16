import { promises as fs } from 'node:fs';
import mysql from 'mysql2/promise';
import { isLoopbackHost, getDatabaseConfig } from '../../src/config/database.js';

const SAFE_DB_IDENTIFIER_RE = /^[a-zA-Z0-9_]+$/;

/**
 * Validate that the current environment and target database are strictly isolated
 * for local test execution and never point to development, staging, or production.
 */
export function assertIsolatedTestEnvironment({
  env = process.env,
  targetDbName,
  disallowSameAsDbTestName = false,
} = {}) {
  const nodeEnv = (env.NODE_ENV || '').trim().toLowerCase();
  if (nodeEnv !== 'test') {
    throw new Error(
      `[DB TEST GUARD] Refusing database operation: NODE_ENV is "${env.NODE_ENV}", must be "test".`,
    );
  }

  const host = (env.DB_HOST || '127.0.0.1').trim();
  if (!isLoopbackHost(host)) {
    throw new Error(
      `[DB TEST GUARD] Refusing database operation against non-loopback host "${host}".`,
    );
  }

  const normalizedTarget = (targetDbName || '').trim();
  const lowerTarget = normalizedTarget.toLowerCase();
  if (!normalizedTarget || !SAFE_DB_IDENTIFIER_RE.test(normalizedTarget)) {
    throw new Error(`[DB TEST GUARD] Invalid target test database name: "${targetDbName}".`);
  }

  if (
    lowerTarget === 'troublefree_holiday' ||
    lowerTarget === 'quotemetrip' ||
    lowerTarget.includes('prod') ||
    lowerTarget.includes('production')
  ) {
    throw new Error(
      `[DB TEST GUARD] Refusing destructive operation against protected database "${normalizedTarget}".`,
    );
  }

  if (!lowerTarget.endsWith('_test')) {
    throw new Error(`[DB TEST GUARD] Test database "${normalizedTarget}" must end with "_test".`);
  }

  if (disallowSameAsDbTestName) {
    const sharedTestDb = (env.DB_TEST_NAME || 'troublefree_holiday_test').trim().toLowerCase();
    if (lowerTarget === sharedTestDb || lowerTarget === 'troublefree_holiday_test') {
      throw new Error(
        `[DB TEST GUARD] Destructive migration test database "${normalizedTarget}" must differ from DB_TEST_NAME "${sharedTestDb}".`,
      );
    }
  }

  const defaultPort = String(getDatabaseConfig().port || 3306);
  const rawPort = env.DB_PORT !== undefined ? String(env.DB_PORT).trim() : defaultPort;
  const port = Number.parseInt(rawPort, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`[DB TEST GUARD] Invalid DB_PORT "${rawPort}".`);
  }

  if (env === process.env) {
    const dbCfg = getDatabaseConfig();
    if ((dbCfg.host || '').trim().toLowerCase() !== host.toLowerCase()) {
      throw new Error(
        `[DB TEST GUARD] Host mismatch: Sequelize config host "${dbCfg.host}" !== guard host "${host}".`,
      );
    }
    if (Number(dbCfg.port) !== port) {
      throw new Error(
        `[DB TEST GUARD] Port mismatch: Sequelize config port "${dbCfg.port}" !== guard port "${port}".`,
      );
    }
  }

  return { host, port, database: normalizedTarget };
}

/**
 * Resolve and validate the dedicated disposable database for destructive migration tests.
 */
export function resolveMigrationsTestDbName(env = process.env) {
  const dbName = (env.DB_MIGRATIONS_TEST_NAME || '').trim();
  if (!dbName) {
    throw new Error(
      '[DB TEST GUARD] DB_MIGRATIONS_TEST_NAME must be explicitly configured for destructive migration tests and must differ from DB_TEST_NAME.',
    );
  }
  assertIsolatedTestEnvironment({
    env,
    targetDbName: dbName,
    disallowSameAsDbTestName: true,
  });
  return dbName;
}

/**
 * Verify via SQL `SELECT DATABASE()` that Sequelize is connected to the exact expected database.
 */
export async function assertConnectedDatabaseIdentity(
  sequelize,
  expectedDbName,
  { expectedHost, expectedPort } = {},
) {
  const host = sequelize?.config?.host;
  if (!isLoopbackHost(host)) {
    throw new Error(
      `[DB TEST GUARD] Connected Sequelize host "${host}" is not a verified loopback address.`,
    );
  }
  if (
    expectedHost &&
    String(host).trim().toLowerCase() !== String(expectedHost).trim().toLowerCase()
  ) {
    throw new Error(
      `[DB TEST GUARD] Connected host mismatch: Sequelize host "${host}", expected "${expectedHost}".`,
    );
  }
  if (expectedPort !== undefined) {
    const actualPort = Number(sequelize?.config?.port);
    if (!Number.isInteger(actualPort) || actualPort !== Number(expectedPort)) {
      throw new Error(
        `[DB TEST GUARD] Connected port mismatch: Sequelize port "${sequelize?.config?.port}", expected "${expectedPort}".`,
      );
    }
  }

  const [rows] = await sequelize.query('SELECT DATABASE() AS currentDb');
  const actualDb = rows?.[0]?.currentDb || '';
  if (
    actualDb.toLowerCase() !==
    String(expectedDbName || '')
      .trim()
      .toLowerCase()
  ) {
    throw new Error(
      `[DB TEST GUARD] Connected database mismatch: SELECT DATABASE() returned "${actualDb}", expected "${expectedDbName}".`,
    );
  }
  return actualDb;
}

/**
 * Create the isolated disposable test database if it does not already exist.
 */
export async function ensureIsolatedTestDatabase({ env = process.env, dbName }) {
  const { host, port, database } = assertIsolatedTestEnvironment({
    env,
    targetDbName: dbName,
    disallowSameAsDbTestName: true,
  });

  const connection = await mysql.createConnection({
    host,
    port,
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD ?? '',
  });
  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${database}\`;`);
  } finally {
    await connection.end();
  }
}

/**
 * Partition discovered migration files around HELD_MIGRATIONS.
 */
export async function getMigrationPartition(migrationsDir, heldSet) {
  const entries = await fs.readdir(migrationsDir);
  const files = entries.filter((name) => name.endsWith('.js')).sort();
  const firstHeldIndex = files.findIndex((name) => heldSet.has(name));

  const heldMigrations = files.filter((name) => heldSet.has(name));
  const permittedBeforeHold = firstHeldIndex === -1 ? files : files.slice(0, firstHeldIndex);
  const downstreamAfterHold = firstHeldIndex === -1 ? [] : files.slice(firstHeldIndex + 1);

  return {
    totalDiscovered: files.length,
    permittedBeforeHold,
    heldMigrations,
    downstreamAfterHold,
  };
}

/**
 * Wrap `node:test`'s `test()` so blocked suites skip cleanly before executing
 * the test callback (avoiding `beforeEach` `t.skip()` still entering the test body).
 */
export function createBlockedAwareTestRunner(testFn, getBlockedReason) {
  return (name, fn) =>
    testFn(name, async (t) => {
      const reason = typeof getBlockedReason === 'function' ? getBlockedReason() : null;
      if (reason) {
        t.skip(reason);
        return;
      }
      return fn(t);
    });
}
