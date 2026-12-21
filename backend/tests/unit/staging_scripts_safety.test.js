/**
 * Isolated Mocked Tests for Staging Deployment & Rollback Scripts.
 *
 * Uses temporary directories and mocked CLI binaries (mysql, mysqldump, nginx,
 * systemctl, pm2, curl, npm, sudo) to verify fail-closed safety guards without
 * touching any real database, VPS, Nginx, or PM2 instance.
 */
import assert from 'node:assert';
import { describe, it, beforeEach, afterEach } from 'node:test';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  lstatSync,
  readlinkSync,
  symlinkSync,
  rmSync,
  chmodSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, '../../..');
const DEPLOY_SCRIPT = join(REPO_ROOT, 'scripts', 'deploy-staging-vps.sh');
const ROLLBACK_SCRIPT = join(REPO_ROOT, 'scripts', 'rollback-staging-vps.sh');

function findBashExecutable() {
  if (process.platform === 'win32') {
    const gitBash = 'C:\\Program Files\\Git\\bin\\bash.exe';
    if (existsSync(gitBash)) return gitBash;
    return null;
  }
  return 'bash';
}

const BASH_EXE = findBashExecutable();

function toPosixPath(p) {
  return p.replace(/\\/g, '/').replace(/^([A-Za-z]):/, (_, drive) => `/${drive.toLowerCase()}`);
}

describe('Staging Deploy & Rollback Scripts — Mocked Safety Tests', { skip: !BASH_EXE }, () => {
  let tempRoot;
  let mockBin;
  let stagingRoot;
  let nginxAvailableDir;
  let nginxEnabledDir;
  let logDir;

  beforeEach(() => {
    tempRoot = mkdtempSync(join(tmpdir(), 'qmt-script-test-'));
    mockBin = join(tempRoot, 'bin');
    stagingRoot = join(tempRoot, 'staging');
    nginxAvailableDir = join(tempRoot, 'nginx', 'sites-available');
    nginxEnabledDir = join(tempRoot, 'nginx', 'sites-enabled');
    logDir = join(tempRoot, 'log', 'pm2');

    mkdirSync(mockBin, { recursive: true });
    mkdirSync(join(stagingRoot, 'backend', 'scripts'), { recursive: true });
    mkdirSync(join(stagingRoot, 'backend', 'backups'), { recursive: true });
    mkdirSync(join(stagingRoot, 'deployment', 'staging'), { recursive: true });
    mkdirSync(join(stagingRoot, 'web', 'apps', 'traveller', 'dist'), { recursive: true });
    mkdirSync(join(stagingRoot, 'web', 'apps', 'agency', 'dist'), { recursive: true });
    mkdirSync(join(stagingRoot, 'web', 'apps', 'admin', 'dist'), { recursive: true });
    mkdirSync(nginxAvailableDir, { recursive: true });
    mkdirSync(nginxEnabledDir, { recursive: true });
    mkdirSync(logDir, { recursive: true });

    // Create dummy node_modules/dotenv link or copy so node -e require('dotenv') works in temp dir if needed
    // Note: NODE_PATH will point to REPO_ROOT/node_modules
    writeFileSync(
      join(stagingRoot, 'backend', '.env'),
      [
        'NODE_ENV=staging',
        'PORT=5001',
        'DB_HOST=127.0.0.1',
        'DB_PORT=3306',
        'DB_NAME=quotemetrip_staging_db',
        'DB_USER=qmt_staging',
        'DB_PASSWORD=mock_secret_pw',
        'EXPECTED_STAGING_DB_NAME=quotemetrip_staging_db',
        'EXPECTED_STAGING_DB_HOST=127.0.0.1',
        'EXPECTED_STAGING_DB_PORT=3306',
      ].join('\n'),
    );

    writeFileSync(
      join(stagingRoot, 'backend', 'scripts', 'db-migrate.js'),
      'console.log("Mock migrate ok");\n',
    );
    writeFileSync(
      join(stagingRoot, 'deployment', 'staging', 'ecosystem.config.js'),
      'module.exports = { apps: [] };\n',
    );
    writeFileSync(
      join(stagingRoot, 'deployment', 'staging', 'nginx.staging.conf'),
      'server { listen 80; }\n',
    );

    // Mocked CLI binaries
    writeMockBin('sudo', '#!/usr/bin/env bash\nexec "$@"\n');
    writeMockBin('npm', '#!/usr/bin/env bash\nexit 0\n');
    writeMockBin('pm2', '#!/usr/bin/env bash\nif [ "$1" = "-v" ]; then echo "5.3.0"; fi\nexit 0\n');
    writeMockBin('git', '#!/usr/bin/env bash\nexit 0\n');
    writeMockBin(
      'systemctl',
      '#!/usr/bin/env bash\nif [ "${MOCK_SYSTEMCTL_FAIL:-0}" = "1" ]; then exit 1; fi\nexit 0\n',
    );
    writeMockBin(
      'nginx',
      `#!/usr/bin/env bash
if [ "$1" = "-t" ]; then
  if [ "\${MOCK_NGINX_TEST_FAIL:-0}" = "1" ]; then
    echo "nginx: configuration file test failed" >&2
    exit 1
  fi
  if [ "\${MOCK_NGINX_TEST_FAIL_ON_RESTORE:-0}" = "1" ] && [ -f "${toPosixPath(tempRoot)}/nginx_attempted" ]; then
    echo "nginx: restored configuration test failed" >&2
    exit 1
  fi
  touch "${toPosixPath(tempRoot)}/nginx_attempted"
  exit 0
fi
exit 0
`,
    );
    writeMockBin(
      'curl',
      `#!/usr/bin/env bash
if [ "\${MOCK_CURL_FAIL:-0}" = "1" ]; then
  exit 22
fi
echo '{"status":"healthy"}'
exit 0
`,
    );
    writeMockBin(
      'mysqldump',
      `#!/usr/bin/env bash
if [ "\${MOCK_MYSQLDUMP_FAIL:-0}" = "1" ]; then
  exit 1
fi
echo "-- MySQL dump 10.13  Distrib 8.0"
echo "-- Host: 127.0.0.1    Database: quotemetrip_staging_db"
echo "CREATE TABLE test (id INT);"
printf '%0.s#' {1..1200}
echo ""
echo "-- Dump completed on 2026-11-26 12:00:00"
exit 0
`,
    );
    writeMockBin(
      'mysql',
      `#!/usr/bin/env bash
ARGS="$*"
if [[ "$ARGS" == *"SELECT DATABASE()"* ]]; then
  if [ "\${MOCK_SELECT_DB_FAIL:-0}" = "1" ]; then
    echo "ERROR 1045: Access denied" >&2
    exit 1
  fi
  echo "\${MOCK_SELECT_DB_RESULT:-quotemetrip_staging_db}"
  exit 0
fi
if [[ "$ARGS" == *"information_schema.tables"* ]]; then
  if [ "\${MOCK_TABLE_COUNT_FAIL:-0}" = "1" ]; then
    echo "ERROR 2013: Lost connection" >&2
    exit 1
  fi
  echo "\${MOCK_TABLE_COUNT_RESULT:-5}"
  exit 0
fi
if [ "\${MOCK_MYSQL_RESTORE_FAIL:-0}" = "1" ]; then
  echo "ERROR 1064: SQL syntax error during restore" >&2
  exit 1
fi
exit 0
`,
    );

    // Populate dummy frontend dist/index.html files (npm mock exits 0)
    writeFileSync(
      join(stagingRoot, 'web', 'apps', 'traveller', 'dist', 'index.html'),
      '<html>traveller</html>',
    );
    writeFileSync(
      join(stagingRoot, 'web', 'apps', 'agency', 'dist', 'index.html'),
      '<html>agency</html>',
    );
    writeFileSync(
      join(stagingRoot, 'web', 'apps', 'admin', 'dist', 'index.html'),
      '<html>admin</html>',
    );
  });

  afterEach(() => {
    try {
      rmSync(tempRoot, { recursive: true, force: true });
    } catch {
      // ignore cleanup error on Windows
    }
  });

  function writeMockBin(name, content) {
    const p = join(mockBin, name);
    writeFileSync(p, content, { encoding: 'utf8' });
    chmodSync(p, 0o755);
  }

  function runBashScript(scriptPath, args = [], extraEnv = {}) {
    const pathSep = process.platform === 'win32' ? ';' : ':';
    const posixMockBin = process.platform === 'win32' ? toPosixPath(mockBin) : mockBin;
    const nodeDir = dirname(process.execPath);
    const posixNodeDir = process.platform === 'win32' ? toPosixPath(nodeDir) : nodeDir;

    const env = {
      ...process.env,
      PATH:
        process.platform === 'win32'
          ? `${toPosixPath(mockBin)}:${toPosixPath(nodeDir)}:/usr/bin:/bin`
          : `${mockBin}:${nodeDir}:${process.env.PATH || ''}`,
      NODE_PATH: join(REPO_ROOT, 'node_modules'),
      STAGING_ROOT: process.platform === 'win32' ? toPosixPath(stagingRoot) : stagingRoot,
      LOG_DIR: process.platform === 'win32' ? toPosixPath(logDir) : logDir,
      NGINX_SITES_AVAILABLE_DIR:
        process.platform === 'win32' ? toPosixPath(nginxAvailableDir) : nginxAvailableDir,
      NGINX_SITES_ENABLED_DIR:
        process.platform === 'win32' ? toPosixPath(nginxEnabledDir) : nginxEnabledDir,
      HEALTH_CHECK_SLEEP_SECONDS: '0',
      ...extraEnv,
    };
    delete env.Path;

    try {
      const stdout = execFileSync(BASH_EXE, [scriptPath, ...args], {
        env,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
      });
      return { status: 0, stdout, stderr: '' };
    } catch (err) {
      return {
        status: err.status ?? 1,
        stdout: err.stdout ? String(err.stdout) : '',
        stderr: err.stderr ? String(err.stderr) : '',
      };
    }
  }

  it('passes bash syntax check (-n) for both deploy and rollback scripts', () => {
    const deployCheck = execFileSync(BASH_EXE, ['-n', DEPLOY_SCRIPT], { encoding: 'utf8' });
    const rollbackCheck = execFileSync(BASH_EXE, ['-n', ROLLBACK_SCRIPT], { encoding: 'utf8' });
    assert.strictEqual(deployCheck, '');
    assert.strictEqual(rollbackCheck, '');
  });

  it('aborts deployment (fail-closed) when table-count query fails instead of assuming 0 tables', () => {
    const res = runBashScript(DEPLOY_SCRIPT, [], { MOCK_TABLE_COUNT_FAIL: '1' });
    assert.notStrictEqual(res.status, 0);
    assert.match(res.stdout + res.stderr, /Table-count query failed/);
  });

  it('aborts deployment when table-count query returns malformed non-numeric output', () => {
    const res = runBashScript(DEPLOY_SCRIPT, [], { MOCK_TABLE_COUNT_RESULT: 'not_a_number' });
    assert.notStrictEqual(res.status, 0);
    assert.match(res.stdout + res.stderr, /Invalid or non-numeric table-count output/);
  });

  it('proceeds cleanly without mysqldump when table-count query succeeds and returns 0', () => {
    const res = runBashScript(DEPLOY_SCRIPT, [], { MOCK_TABLE_COUNT_RESULT: '0' });
    assert.strictEqual(
      res.status,
      0,
      `Expected exit 0, got ${res.status}: ${res.stdout}\n${res.stderr}`,
    );
    assert.match(res.stdout, /contains exactly 0 tables \(verified empty database\)/);
    assert.match(res.stdout, /REMOTE STAGING DEPLOYMENT SUCCESSFUL/);
  });

  it('aborts deployment when live SELECT DATABASE() identity check mismatches approved DB', () => {
    const res = runBashScript(DEPLOY_SCRIPT, [], { MOCK_SELECT_DB_RESULT: 'wrong_database' });
    assert.notStrictEqual(res.status, 0);
    assert.match(
      res.stdout + res.stderr,
      /Connected database identity 'wrong_database' does not match approved/,
    );
  });

  it('aborts deployment when mysqldump fails', () => {
    const res = runBashScript(DEPLOY_SCRIPT, [], {
      MOCK_MYSQLDUMP_FAIL: '1',
      MOCK_TABLE_COUNT_RESULT: '5',
    });
    assert.notStrictEqual(res.status, 0);
    assert.match(res.stdout + res.stderr, /mysqldump exited with error/);
  });

  it('handles Nginx reload failure and removes newly created symlink when none existed originally', () => {
    const enabledConf = join(nginxEnabledDir, 'quotemetrip-staging.conf');
    const availableConf = join(nginxAvailableDir, 'quotemetrip-staging.conf');
    assert.strictEqual(existsSync(enabledConf), false);

    const res = runBashScript(DEPLOY_SCRIPT, [], {
      MOCK_SYSTEMCTL_FAIL: '1',
      MOCK_TABLE_COUNT_RESULT: '0',
    });
    assert.notStrictEqual(res.status, 0);
    assert.match(res.stdout, /Nginx reload failed/);
    assert.strictEqual(
      existsSync(enabledConf),
      false,
      'Newly created symlink should be removed during recovery',
    );
    assert.strictEqual(
      existsSync(availableConf),
      false,
      'Newly created available conf should be removed',
    );
  });

  it('preserves original Nginx enabled-site state if reload fails', () => {
    const enabledConf = join(nginxEnabledDir, 'quotemetrip-staging.conf');
    const availableConf = join(nginxAvailableDir, 'quotemetrip-staging.conf');
    const originalAvailable = 'server { listen 80; # old available }\n';
    const originalEnabled = 'server { listen 80; # old enabled }\n';
    writeFileSync(availableConf, originalAvailable);

    let usedSymlink = false;
    try {
      const originalTarget = join(nginxAvailableDir, 'original-staging.conf');
      writeFileSync(originalTarget, originalEnabled);
      symlinkSync(originalTarget, enabledConf);
      usedSymlink = true;
    } catch {
      // Windows without Developer Mode / Admin throws EPERM on native symlinks; test regular enabled-file preservation
      writeFileSync(enabledConf, originalEnabled);
    }

    const res = runBashScript(DEPLOY_SCRIPT, [], {
      MOCK_SYSTEMCTL_FAIL: '1',
      MOCK_TABLE_COUNT_RESULT: '0',
    });
    assert.notStrictEqual(res.status, 0);
    if (usedSymlink) {
      assert.ok(lstatSync(enabledConf).isSymbolicLink(), 'Original symlink should still exist');
    } else {
      assert.strictEqual(
        readFileSync(enabledConf, 'utf8'),
        originalEnabled,
        'Original enabled config must be restored',
      );
    }
    assert.strictEqual(
      readFileSync(availableConf, 'utf8'),
      originalAvailable,
      'Original available config must be restored',
    );
  });

  it('reports Nginx restoration failure clearly without falsely claiming recovery', () => {
    const res = runBashScript(DEPLOY_SCRIPT, [], {
      MOCK_NGINX_TEST_FAIL: '1',
      MOCK_TABLE_COUNT_RESULT: '0',
    });
    assert.notStrictEqual(res.status, 0);
    assert.match(res.stdout, /CRITICAL: Restored Nginx configuration FAILED validation/);
    assert.doesNotMatch(
      res.stdout,
      /Previous Nginx configuration restored, validated, and reloaded successfully/,
    );
  });

  it('reports changed components and safe recovery guidance on health-check failure without auto-restoring DB', () => {
    const res = runBashScript(DEPLOY_SCRIPT, [], {
      MOCK_CURL_FAIL: '1',
      HEALTH_CHECK_URL: 'http://127.0.0.1:59999/api/v1/health',
      MOCK_TABLE_COUNT_RESULT: '5',
    });
    assert.notStrictEqual(res.status, 0);
    assert.match(res.stdout, /API health check failed/);
    assert.match(res.stdout, /Database Migrations Run:\s+true/);
    assert.match(res.stdout, /No automatic database restoration was performed/);
    assert.match(res.stdout, /rollback-staging-vps\.sh/);
  });

  it('rollback script rejects unauthorized or mismatched target database', () => {
    const backupSql = join(tempRoot, 'valid_backup.sql');
    writeFileSync(
      backupSql,
      `-- MySQL dump 10.13\n${'x'.repeat(1200)}\n-- Dump completed on 2026-11-26\n`,
    );

    // Modify .env to mismatch DB_NAME
    writeFileSync(
      join(stagingRoot, 'backend', '.env'),
      [
        'NODE_ENV=staging',
        'DB_HOST=127.0.0.1',
        'DB_PORT=3306',
        'DB_NAME=other_database',
        'DB_USER=qmt_staging',
        'DB_PASSWORD=mock_secret_pw',
        'EXPECTED_STAGING_DB_NAME=quotemetrip_staging_db',
        'EXPECTED_STAGING_DB_HOST=127.0.0.1',
        'EXPECTED_STAGING_DB_PORT=3306',
      ].join('\n'),
    );

    const res = runBashScript(ROLLBACK_SCRIPT, [
      process.platform === 'win32' ? toPosixPath(backupSql) : backupSql,
      '--force-staging-rollback-confirmed',
    ]);
    assert.notStrictEqual(res.status, 0);
    assert.match(res.stdout + res.stderr, /does not match approved EXPECTED_STAGING_DB_NAME/);
  });

  it('rollback script handles mysql restore failure and points to pre-rollback safety snapshot', () => {
    const backupSql = join(tempRoot, 'valid_backup.sql');
    writeFileSync(
      backupSql,
      `-- MySQL dump 10.13\n${'x'.repeat(1200)}\n-- Dump completed on 2026-11-26\n`,
    );

    const res = runBashScript(
      ROLLBACK_SCRIPT,
      [
        process.platform === 'win32' ? toPosixPath(backupSql) : backupSql,
        '--force-staging-rollback-confirmed',
      ],
      { MOCK_MYSQL_RESTORE_FAIL: '1' },
    );
    assert.notStrictEqual(res.status, 0);
    assert.match(res.stdout + res.stderr, /mysql restore command failed/);
    assert.match(res.stdout + res.stderr, /pre_rollback_safety_/);
  });

  it('rollback script handles post-restore health-check failure clearly', () => {
    const backupSql = join(tempRoot, 'valid_backup.sql');
    writeFileSync(
      backupSql,
      `-- MySQL dump 10.13\n${'x'.repeat(1200)}\n-- Dump completed on 2026-11-26\n`,
    );

    const res = runBashScript(
      ROLLBACK_SCRIPT,
      [
        process.platform === 'win32' ? toPosixPath(backupSql) : backupSql,
        '--force-staging-rollback-confirmed',
      ],
      {
        MOCK_CURL_FAIL: '1',
        HEALTH_CHECK_URL: 'http://127.0.0.1:59999/api/v1/health',
      },
    );
    assert.notStrictEqual(res.status, 0);
    assert.match(
      res.stdout + res.stderr,
      /Staging API health check did not report healthy after rollback/,
    );
    assert.match(res.stdout + res.stderr, /pre_rollback_safety_/);
  });
});
