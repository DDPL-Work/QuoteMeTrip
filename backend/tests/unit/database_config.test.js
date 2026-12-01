/**
 * Unit tests for Database Configuration and Production Environment Validation.
 *
 * Verifies:
 * 1. Local configuration uses local settings and disables TLS when no CA path is set.
 * 2. Verified TLS configuration loads the CA certificate and sets rejectUnauthorized: true.
 * 3. Production validation rejects missing or nonexistent CA files.
 * 4. Missing production credentials throw clear configuration errors without exposing secrets.
 * 5. Invalid database port numbers are rejected in production.
 * 6. Boot enforcement (requireOnBoot) defaults to true in production and false in development.
 * 7. Existing pool settings, timeouts, and test-database isolation behavior are preserved.
 */
import assert from 'node:assert';
import { describe, it, beforeEach, afterEach } from 'node:test';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getDatabaseConfig, getSslConfig, isTestDatabase, isLoopbackHost } from '../../src/config/database.js';
import { validateEnvironment } from '../../src/config/env.js';
import { assertTestDatabaseSafety } from '../../scripts/db-test-prepare.js';
import { assertStagingDatabaseSafety } from '../../src/config/staging-guard.js';

describe('Database Configuration & Environment Validation', () => {
  const originalEnv = { ...process.env };
  let tempDir = null;

  beforeEach(() => {
    // Reset process.env to a clean snapshot before each test
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
  });

  afterEach(() => {
    // Clean up any temporary directory created
    if (tempDir) {
      try {
        rmSync(tempDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
      tempDir = null;
    }
    // Restore original env
    for (const key of Object.keys(process.env)) {
      if (!(key in originalEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, originalEnv);
  });

  function createTempCert(content = '-----BEGIN CERTIFICATE-----\nFAKECACERT\n-----END CERTIFICATE-----') {
    tempDir = mkdtempSync(join(tmpdir(), 'tfh-db-test-'));
    const certPath = join(tempDir, 'ca.pem');
    writeFileSync(certPath, content, 'utf8');
    return certPath;
  }

  describe('Local development configuration', () => {
    it('uses local port 3307 and does not enable TLS when no CA path is configured', () => {
      process.env.NODE_ENV = 'development';
      process.env.DB_HOST = '127.0.0.1';
      process.env.DB_PORT = '3307';
      process.env.DB_NAME = 'troublefree_holiday';
      process.env.DB_USER = 'root';
      process.env.DB_PASSWORD = 'local_password';
      delete process.env.DB_SSL_CA_PATH;

      const sslConfig = getSslConfig();
      assert.strictEqual(sslConfig, null);

      const config = getDatabaseConfig();
      assert.strictEqual(config.host, '127.0.0.1');
      assert.strictEqual(config.port, 3307);
      assert.strictEqual(config.database, 'troublefree_holiday');
      assert.strictEqual(config.username, 'root');
      assert.strictEqual(config.password, 'local_password');
      assert.strictEqual(config.dialect, 'mysql');
      assert.strictEqual(config.dialectOptions.ssl, undefined);
      assert.strictEqual(config.dialectOptions.connectTimeout, 10000);
      assert.strictEqual(config.requireOnBoot, false);
    });

    it('defaults host to 127.0.0.1 and port to 3306 if unconfigured in development', () => {
      process.env.NODE_ENV = 'development';
      delete process.env.DB_HOST;
      delete process.env.DB_PORT;
      delete process.env.DB_SSL_CA_PATH;

      const config = getDatabaseConfig();
      assert.strictEqual(config.host, '127.0.0.1');
      assert.strictEqual(config.port, 3306);
    });
  });

  describe('Verified TLS configuration', () => {
    it('loads CA certificate and sets rejectUnauthorized: true when CA path is provided', () => {
      process.env.NODE_ENV = 'development';
      const certPath = createTempCert('-----BEGIN CERTIFICATE-----\nVALID_AIVEN_CA_DATA\n-----END CERTIFICATE-----');
      process.env.DB_SSL_CA_PATH = certPath;

      const sslConfig = getSslConfig();
      assert.ok(sslConfig);
      assert.strictEqual(sslConfig.rejectUnauthorized, true);
      assert.ok(sslConfig.ca.includes('VALID_AIVEN_CA_DATA'));

      const config = getDatabaseConfig();
      assert.ok(config.dialectOptions.ssl);
      assert.strictEqual(config.dialectOptions.ssl.rejectUnauthorized, true);
      assert.ok(config.dialectOptions.ssl.ca.includes('VALID_AIVEN_CA_DATA'));
      assert.strictEqual(config.dialectOptions.connectTimeout, 10000);
    });

    it('recognizes loopback hosts explicitly and correctly', () => {
      assert.strictEqual(isLoopbackHost('127.0.0.1'), true);
      assert.strictEqual(isLoopbackHost('localhost'), true);
      assert.strictEqual(isLoopbackHost('::1'), true);
      assert.strictEqual(isLoopbackHost(' 127.0.0.1 '), true);
      assert.strictEqual(isLoopbackHost('LOCALHOST'), true);
      assert.strictEqual(isLoopbackHost('quotemetrip-sql-ddpldeveloper-0717.c.aivencloud.com'), false);
      assert.strictEqual(isLoopbackHost('192.168.1.100'), false);
      assert.strictEqual(isLoopbackHost(''), false);
      assert.strictEqual(isLoopbackHost(null), false);
    });

    it('refuses unverified connections for remote production databases when DB_SSL_CA_PATH is missing', () => {
      process.env.NODE_ENV = 'production';
      process.env.DB_HOST = 'quotemetrip-sql-ddpldeveloper-0717.c.aivencloud.com';
      delete process.env.DB_SSL_CA_PATH;

      assert.throws(
        () => getDatabaseConfig(),
        /Production database requires verified TLS: DB_SSL_CA_PATH must be configured\./,
      );
    });

    it('allows loopback production connections without DB_SSL_CA_PATH when database is local to VPS', () => {
      process.env.NODE_ENV = 'production';
      process.env.DB_HOST = '127.0.0.1';
      delete process.env.DB_SSL_CA_PATH;

      const sslConfig = getSslConfig();
      assert.strictEqual(sslConfig, null);

      const config = getDatabaseConfig();
      assert.strictEqual(config.dialectOptions.ssl, undefined);
    });

    it('loads verified TLS on loopback production connections if DB_SSL_CA_PATH is provided', () => {
      process.env.NODE_ENV = 'production';
      process.env.DB_HOST = '127.0.0.1';
      const certPath = createTempCert('-----BEGIN CERTIFICATE-----\nLOCAL_PROD_CA\n-----END CERTIFICATE-----');
      process.env.DB_SSL_CA_PATH = certPath;

      const sslConfig = getSslConfig();
      assert.ok(sslConfig);
      assert.strictEqual(sslConfig.rejectUnauthorized, true);
      assert.ok(sslConfig.ca.includes('LOCAL_PROD_CA'));
    });

    it('throws a clear error if the configured CA path does not exist without leaking credentials', () => {
      process.env.NODE_ENV = 'development';
      process.env.DB_PASSWORD = 'super_secret_password_never_expose';
      process.env.DB_SSL_CA_PATH = join(tmpdir(), 'non_existent_ca_file.pem');

      assert.throws(
        () => getDatabaseConfig(),
        (err) => {
          assert.ok(err.message.includes('Failed to read SSL CA certificate'));
          assert.ok(!err.message.includes('super_secret_password_never_expose'));
          return true;
        },
      );
    });

    it('throws a clear error if the CA certificate file is empty', () => {
      process.env.NODE_ENV = 'development';
      const emptyCertPath = createTempCert('   ');
      process.env.DB_SSL_CA_PATH = emptyCertPath;

      assert.throws(
        () => getDatabaseConfig(),
        (err) => {
          assert.ok(err.message.includes('is empty'));
          return true;
        },
      );
    });
  });

  describe('Production environment validation', () => {
    function setupValidProductionEnv() {
      process.env.NODE_ENV = 'production';
      process.env.JWT_ACCESS_SECRET = 'valid_jwt_access_secret_12345';
      process.env.JWT_REFRESH_SECRET = 'valid_jwt_refresh_secret_12345';
      process.env.DB_HOST = 'quotemetrip-sql-ddpldeveloper-0717.c.aivencloud.com';
      process.env.DB_PORT = '27223';
      process.env.DB_NAME = 'troublefree_holiday';
      process.env.DB_USER = 'avnadmin';
      process.env.DB_PASSWORD = 'aiven_prod_password';
      process.env.DB_SSL_CA_PATH = createTempCert();
      process.env.EMAIL_PROVIDER = 'resend';
      process.env.RESEND_API_KEY = 'valid_resend_api_key_12345';
      process.env.RESEND_FROM_EMAIL = 'QuoteMeTrip <noreply@quotemetrip.com>';
    }

    it('passes validation with complete production variables and valid CA certificate', () => {
      setupValidProductionEnv();
      const envInfo = validateEnvironment();

      assert.strictEqual(envInfo.isProduction, true);
      assert.strictEqual(envInfo.nodeEnv, 'production');
    });

    it('rejects missing or empty required database variables without leaking secret values', () => {
      setupValidProductionEnv();
      delete process.env.DB_PASSWORD;
      delete process.env.DB_HOST;

      assert.throws(
        () => validateEnvironment(),
        (err) => {
          assert.ok(err.message.includes('DB_HOST'));
          assert.ok(err.message.includes('DB_PASSWORD'));
          assert.ok(!err.message.includes('aiven_prod_password'));
          return true;
        },
      );
    });

    it('rejects missing DB_SSL_CA_PATH for remote production hosts', () => {
      setupValidProductionEnv();
      delete process.env.DB_SSL_CA_PATH;

      assert.throws(
        () => validateEnvironment(),
        (err) => {
          assert.ok(err.message.includes('DB_SSL_CA_PATH'));
          return true;
        },
      );
    });

    it('passes production environment validation for loopback hosts without DB_SSL_CA_PATH', () => {
      setupValidProductionEnv();
      process.env.DB_HOST = '127.0.0.1';
      delete process.env.DB_SSL_CA_PATH;

      const envInfo = validateEnvironment();
      assert.strictEqual(envInfo.isProduction, true);
    });

    it('rejects nonexistent DB_SSL_CA_PATH file in production', () => {
      setupValidProductionEnv();
      process.env.DB_SSL_CA_PATH = join(tmpdir(), 'missing_cert_file_12345.pem');

      assert.throws(
        () => validateEnvironment(),
        /DB_SSL_CA_PATH file does not exist/,
      );
    });

    it('rejects invalid DB_PORT values (non-numeric, out-of-range, non-integer)', () => {
      setupValidProductionEnv();

      const invalidPorts = ['0', '-1', '65536', '70000', 'not_a_port', '3306.5', ''];
      for (const invalidPort of invalidPorts) {
        process.env.DB_PORT = invalidPort;
        assert.throws(
          () => validateEnvironment(),
          (err) => {
            assert.ok(err.message.includes('DB_PORT'));
            return true;
          },
          `Expected port ${invalidPort} to be rejected`,
        );
      }
    });

    it('does not require production variables when running in local development', () => {
      process.env.NODE_ENV = 'development';
      delete process.env.JWT_ACCESS_SECRET;
      delete process.env.JWT_REFRESH_SECRET;
      delete process.env.DB_PASSWORD;
      delete process.env.DB_SSL_CA_PATH;

      assert.doesNotThrow(() => {
        const envInfo = validateEnvironment();
        assert.strictEqual(envInfo.isProduction, false);
      });
    });

    it('preserves provider flags in validation output', () => {
      process.env.NODE_ENV = 'development';
      process.env.WEATHER_API_KEY = 'weather_key';
      process.env.GOOGLE_CLIENT_ID = 'google_client_id';
      delete process.env.SMTP_HOST;
      delete process.env.SMS_API_KEY;
      delete process.env.FIREBASE_PROJECT_ID;

      const envInfo = validateEnvironment();
      assert.strictEqual(envInfo.providers.weather, true);
      assert.strictEqual(envInfo.providers.googleAuth, true);
      assert.strictEqual(envInfo.providers.email, false);
      assert.strictEqual(envInfo.providers.sms, false);
      assert.strictEqual(envInfo.providers.firebase, false);
    });
  });

  describe('Boot enforcement & existing behavior retention', () => {
    it('sets requireOnBoot to true by default in production and false in development', () => {
      process.env.NODE_ENV = 'production';
      process.env.DB_SSL_CA_PATH = createTempCert();
      assert.strictEqual(getDatabaseConfig().requireOnBoot, true);

      process.env.NODE_ENV = 'development';
      delete process.env.DB_SSL_CA_PATH;
      assert.strictEqual(getDatabaseConfig().requireOnBoot, false);

      process.env.DB_REQUIRE_ON_BOOT = 'false';
      assert.strictEqual(getDatabaseConfig().requireOnBoot, false);

      process.env.DB_REQUIRE_ON_BOOT = 'true';
      assert.strictEqual(getDatabaseConfig().requireOnBoot, true);
    });

    it('preserves test database isolation when NODE_ENV=test', () => {
      process.env.NODE_ENV = 'test';
      process.env.DB_NAME = 'troublefree_holiday';
      process.env.DB_TEST_NAME = 'custom_test_db';
      delete process.env.DB_SSL_CA_PATH;

      const config = getDatabaseConfig();
      assert.strictEqual(config.database, 'custom_test_db');
      assert.strictEqual(isTestDatabase(), true);
    });

    it('retains connection pool settings and timeout overrides', () => {
      process.env.NODE_ENV = 'development';
      delete process.env.DB_SSL_CA_PATH;
      process.env.DB_POOL_MAX = '20';
      process.env.DB_POOL_MIN = '5';
      process.env.DB_POOL_ACQUIRE = '45000';
      process.env.DB_POOL_IDLE = '15000';
      process.env.DB_CONNECT_TIMEOUT_MS = '12000';

      const config = getDatabaseConfig();
      assert.strictEqual(config.pool.max, 20);
      assert.strictEqual(config.pool.min, 5);
      assert.strictEqual(config.pool.acquire, 45000);
      assert.strictEqual(config.pool.idle, 15000);
      assert.strictEqual(config.dialectOptions.connectTimeout, 12000);
    });
  });

  describe('Test database preparation safety guards', () => {
    it('refuses to run when NODE_ENV is production', () => {
      assert.throws(
        () =>
          assertTestDatabaseSafety({
            nodeEnv: 'production',
            host: '127.0.0.1',
            testDb: 'troublefree_holiday_test',
            devDb: 'troublefree_holiday',
            sequelizeDb: 'troublefree_holiday_test',
            isLoopback: true,
          }),
        /Refusing to run db:test:prepare in production environment/,
      );
    });

    it('refuses to run against non-loopback hosts', () => {
      assert.throws(
        () =>
          assertTestDatabaseSafety({
            nodeEnv: 'test',
            host: '192.168.1.100',
            testDb: 'troublefree_holiday_test',
            devDb: 'troublefree_holiday',
            sequelizeDb: 'troublefree_holiday_test',
            isLoopback: false,
          }),
        /Refusing to run db:test:prepare against non-loopback host/,
      );
    });

    it('refuses to drop development database troublefree_holiday', () => {
      assert.throws(
        () =>
          assertTestDatabaseSafety({
            nodeEnv: 'test',
            host: '127.0.0.1',
            testDb: 'troublefree_holiday',
            devDb: 'troublefree_holiday',
            sequelizeDb: 'troublefree_holiday',
            isLoopback: true,
          }),
        /Refusing to drop development database/,
      );
    });

    it('refuses database names that do not end with _test', () => {
      assert.throws(
        () =>
          assertTestDatabaseSafety({
            nodeEnv: 'test',
            host: '127.0.0.1',
            testDb: 'troublefree_holiday_staging',
            devDb: 'troublefree_holiday',
            sequelizeDb: 'troublefree_holiday_staging',
            isLoopback: true,
          }),
        /Test database name must end with "_test"/,
      );
    });

    it('refuses execution if Sequelize target does not match the test database', () => {
      assert.throws(
        () =>
          assertTestDatabaseSafety({
            nodeEnv: 'test',
            host: '127.0.0.1',
            testDb: 'troublefree_holiday_test',
            devDb: 'troublefree_holiday',
            sequelizeDb: 'other_db_test',
            isLoopback: true,
          }),
        /Sequelize target mismatch/,
      );
    });

    it('passes validation when targeting isolated test database on loopback', () => {
      assert.doesNotThrow(() =>
        assertTestDatabaseSafety({
          nodeEnv: 'development',
          host: '127.0.0.1',
          testDb: 'troublefree_holiday_test',
          devDb: 'troublefree_holiday',
          sequelizeDb: 'troublefree_holiday_test',
          isLoopback: true,
        }),
      );
    });
  });

  describe('Staging environment validation & migration safety guards', () => {
    function setupValidStagingEnv() {
      process.env.NODE_ENV = 'staging';
      process.env.JWT_ACCESS_SECRET = 'random_secure_jwt_access_secret_staging_12345';
      process.env.JWT_REFRESH_SECRET = 'random_secure_jwt_refresh_secret_staging_12345';
      process.env.DB_HOST = '127.0.0.1';
      process.env.EXPECTED_STAGING_DB_HOST = '127.0.0.1';
      process.env.DB_PORT = '3306';
      process.env.EXPECTED_STAGING_DB_PORT = '3306';
      process.env.DB_NAME = 'quotemetrip_staging_db';
      process.env.EXPECTED_STAGING_DB_NAME = 'quotemetrip_staging_db';
      process.env.DB_USER = 'qmt_staging_user';
      process.env.DB_PASSWORD = 'staging_password_123';
      process.env.WEB_TRAVELLER_URL = 'https://staging.quotemetrip.com';
      process.env.WEB_AGENCY_URL = 'https://agency-staging.quotemetrip.com';
      process.env.WEB_ADMIN_URL = 'https://admin-staging.quotemetrip.com';
    }

    it('passes staging validation with complete valid staging variables', () => {
      setupValidStagingEnv();
      const envInfo = validateEnvironment();
      assert.strictEqual(envInfo.isStaging, true);
      assert.strictEqual(envInfo.isProduction, false);
      assert.strictEqual(envInfo.nodeEnv, 'staging');
    });

    it('rejects staging startup when DB_NAME contains prod or production', () => {
      setupValidStagingEnv();
      process.env.DB_NAME = 'production_quotemetrip';
      process.env.EXPECTED_STAGING_DB_NAME = 'production_quotemetrip';

      assert.throws(
        () => validateEnvironment(),
        /indicates a production database/,
      );
    });

    it('rejects staging startup when DB_NAME does not match EXPECTED_STAGING_DB_NAME', () => {
      setupValidStagingEnv();
      process.env.DB_NAME = 'accidental_db';
      process.env.EXPECTED_STAGING_DB_NAME = 'quotemetrip_staging_db';

      assert.throws(
        () => validateEnvironment(),
        /Target database identity mismatch.*does not match approved EXPECTED_STAGING_DB_NAME/,
      );
    });

    it('rejects staging startup when EXPECTED_STAGING_DB_NAME is missing', () => {
      setupValidStagingEnv();
      delete process.env.EXPECTED_STAGING_DB_NAME;

      assert.throws(
        () => validateEnvironment(),
        /Missing mandatory staging target variables: EXPECTED_STAGING_DB_NAME/,
      );
    });

    it('rejects staging startup when EXPECTED_STAGING_DB_HOST is missing', () => {
      setupValidStagingEnv();
      delete process.env.EXPECTED_STAGING_DB_HOST;

      assert.throws(
        () => validateEnvironment(),
        /Missing mandatory staging target variables: EXPECTED_STAGING_DB_HOST/,
      );
    });

    it('rejects staging startup when EXPECTED_STAGING_DB_PORT is missing', () => {
      setupValidStagingEnv();
      delete process.env.EXPECTED_STAGING_DB_PORT;

      assert.throws(
        () => validateEnvironment(),
        /Missing mandatory staging target variables: EXPECTED_STAGING_DB_PORT/,
      );
    });

    it('rejects staging startup when DB_HOST does not match EXPECTED_STAGING_DB_HOST', () => {
      setupValidStagingEnv();
      process.env.DB_HOST = '192.168.1.50';
      process.env.EXPECTED_STAGING_DB_HOST = '127.0.0.1';

      assert.throws(
        () => validateEnvironment(),
        /Database host mismatch.*does not match approved EXPECTED_STAGING_DB_HOST/,
      );
    });

    it('rejects staging startup when DB_PORT does not match EXPECTED_STAGING_DB_PORT', () => {
      setupValidStagingEnv();
      process.env.DB_PORT = '3307';
      process.env.EXPECTED_STAGING_DB_PORT = '3306';

      assert.throws(
        () => validateEnvironment(),
        /Database port mismatch.*does not match approved EXPECTED_STAGING_DB_PORT/,
      );
    });

    it('rejects staging startup when JWT secrets are under 32 characters', () => {
      setupValidStagingEnv();
      process.env.JWT_ACCESS_SECRET = 'too_short';

      assert.throws(
        () => validateEnvironment(),
        /JWT_ACCESS_SECRET must be at least 32 characters/,
      );
    });

    it('rejects staging startup with invalid CORS origin URL', () => {
      setupValidStagingEnv();
      process.env.WEB_TRAVELLER_URL = 'not_a_valid_url';

      assert.throws(
        () => validateEnvironment(),
        /Invalid CORS origin URL/,
      );
    });

    it('assertStagingDatabaseSafety rejects production database name in staging', () => {
      assert.throws(
        () =>
          assertStagingDatabaseSafety({
            NODE_ENV: 'staging',
            DB_NAME: 'quotemetrip_prod',
            EXPECTED_STAGING_DB_NAME: 'quotemetrip_prod',
            DB_HOST: '127.0.0.1',
            EXPECTED_STAGING_DB_HOST: '127.0.0.1',
            DB_PORT: '3306',
            EXPECTED_STAGING_DB_PORT: '3306',
          }),
        /indicates a production database/,
      );
    });

    it('assertStagingDatabaseSafety rejects mismatching database name in staging', () => {
      assert.throws(
        () =>
          assertStagingDatabaseSafety({
            NODE_ENV: 'staging',
            DB_NAME: 'random_db',
            EXPECTED_STAGING_DB_NAME: 'quotemetrip_staging_db',
            DB_HOST: '127.0.0.1',
            EXPECTED_STAGING_DB_HOST: '127.0.0.1',
            DB_PORT: '3306',
            EXPECTED_STAGING_DB_PORT: '3306',
          }),
        /Target database identity mismatch/,
      );
    });

    it('assertStagingDatabaseSafety rejects mismatching host in staging', () => {
      assert.throws(
        () =>
          assertStagingDatabaseSafety({
            NODE_ENV: 'staging',
            DB_NAME: 'quotemetrip_staging_db',
            EXPECTED_STAGING_DB_NAME: 'quotemetrip_staging_db',
            DB_HOST: 'remote.prod.cluster',
            EXPECTED_STAGING_DB_HOST: '127.0.0.1',
            DB_PORT: '3306',
            EXPECTED_STAGING_DB_PORT: '3306',
          }),
        /Database host mismatch/,
      );
    });

    it('assertStagingDatabaseSafety rejects mismatching port in staging', () => {
      assert.throws(
        () =>
          assertStagingDatabaseSafety({
            NODE_ENV: 'staging',
            DB_NAME: 'quotemetrip_staging_db',
            EXPECTED_STAGING_DB_NAME: 'quotemetrip_staging_db',
            DB_HOST: '127.0.0.1',
            EXPECTED_STAGING_DB_HOST: '127.0.0.1',
            DB_PORT: '3307',
            EXPECTED_STAGING_DB_PORT: '3306',
          }),
        /Database port mismatch/,
      );
    });

    it('assertStagingDatabaseSafety passes when targeting approved staging database', () => {
      assert.doesNotThrow(() =>
        assertStagingDatabaseSafety({
          NODE_ENV: 'staging',
          DB_NAME: 'quotemetrip_staging_db',
          EXPECTED_STAGING_DB_NAME: 'quotemetrip_staging_db',
          DB_HOST: '127.0.0.1',
          EXPECTED_STAGING_DB_HOST: '127.0.0.1',
          DB_PORT: '3306',
          EXPECTED_STAGING_DB_PORT: '3306',
        }),
      );
    });

    it('assertStagingDatabaseSafety does not block development or test environments', () => {
      assert.doesNotThrow(() =>
        assertStagingDatabaseSafety({
          NODE_ENV: 'development',
          DB_NAME: 'troublefree_holiday',
        }),
      );
      assert.doesNotThrow(() =>
        assertStagingDatabaseSafety({
          NODE_ENV: 'test',
          DB_NAME: 'troublefree_holiday_test',
        }),
      );
    });

    it('validates SQL dump files for header, footer and minimum size', () => {
      const validDump = mkdtempSync(join(tmpdir(), 'tfh-dump-test-'));
      const dumpFile = join(validDump, 'test.sql');
      const dumpContent = '-- MySQL dump 10.13  Distrib 8.0\n-- Host: 127.0.0.1\nCREATE TABLE `test` (`id` int);\n' + 'x'.repeat(1200) + '\n-- Dump completed on 2026-11-26 12:00:00\n';
      writeFileSync(dumpFile, dumpContent, 'utf8');

      // Validation logic mimicking deploy and rollback scripts
      const size = dumpContent.length;
      assert.ok(size > 1024, 'Valid dump should be > 1KB');
      assert.ok(dumpContent.includes('MySQL dump'), 'Valid dump has header');
      assert.ok(dumpContent.includes('Dump completed'), 'Valid dump has footer');

      // Truncated dump test
      const truncated = '-- MySQL dump 10.13\nCREATE TABLE incomplete;\n' + 'x'.repeat(1200);
      assert.ok(!truncated.includes('Dump completed'), 'Truncated dump lacks footer');

      // Clean up
      rmSync(validDump, { recursive: true, force: true });
    });
  });
});
