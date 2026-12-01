/**
 * Centralized Staging Database Safety Guard.
 *
 * Enforces strict identity verification and production isolation for the staging environment.
 * When NODE_ENV === 'staging', ALL of the following are mandatory:
 *  - DB_NAME and EXPECTED_STAGING_DB_NAME (must match exactly)
 *  - DB_HOST and EXPECTED_STAGING_DB_HOST (must match exactly)
 *  - DB_PORT and EXPECTED_STAGING_DB_PORT (must match exactly as valid integers)
 *
 * Rejects production indicators, missing approval variables, and host/name/port mismatches.
 * Never leaks database passwords or sensitive connection strings.
 */

export function assertStagingDatabaseSafety(env = process.env) {
  const nodeEnv = (env.NODE_ENV || 'development').trim().toLowerCase();
  if (nodeEnv !== 'staging') {
    return;
  }

  // 1. Mandatory Staging Target Approval Variables (Fail closed, NO unsafe defaults)
  const dbName = (env.DB_NAME || '').trim();
  const expectedDbName = (env.EXPECTED_STAGING_DB_NAME || '').trim();
  const dbHost = (env.DB_HOST || '').trim();
  const expectedDbHost = (env.EXPECTED_STAGING_DB_HOST || '').trim();
  const rawDbPort = (env.DB_PORT !== undefined && env.DB_PORT !== null ? String(env.DB_PORT) : '').trim();
  const rawExpectedDbPort = (env.EXPECTED_STAGING_DB_PORT !== undefined && env.EXPECTED_STAGING_DB_PORT !== null ? String(env.EXPECTED_STAGING_DB_PORT) : '').trim();

  const missingApprovalVars = [];
  if (!dbName) missingApprovalVars.push('DB_NAME');
  if (!expectedDbName) missingApprovalVars.push('EXPECTED_STAGING_DB_NAME');
  if (!dbHost) missingApprovalVars.push('DB_HOST');
  if (!expectedDbHost) missingApprovalVars.push('EXPECTED_STAGING_DB_HOST');
  if (!rawDbPort) missingApprovalVars.push('DB_PORT');
  if (!rawExpectedDbPort) missingApprovalVars.push('EXPECTED_STAGING_DB_PORT');

  if (missingApprovalVars.length > 0) {
    throw new Error(
      `[DATABASE SAFETY GUARD] Staging safety check failed. Missing mandatory staging target variables: ${missingApprovalVars.join(', ')}. All approved staging target variables must be explicitly defined without fallback defaults.`
    );
  }

  // 2. Production Target Name Rejection
  const lowerDbName = dbName.toLowerCase();
  if (
    lowerDbName.includes('prod') ||
    lowerDbName.includes('production') ||
    lowerDbName === 'troublefree_holiday' ||
    lowerDbName === 'quotemetrip'
  ) {
    throw new Error(
      `[DATABASE SAFETY GUARD] Critical Safety Violation: DB_NAME "${dbName}" indicates a production database. Staging execution is strictly forbidden against production targets.`
    );
  }

  // 3. Exact Database Name Comparison
  if (dbName !== expectedDbName) {
    throw new Error(
      `[DATABASE SAFETY GUARD] Critical Safety Violation: Target database identity mismatch. DB_NAME "${dbName}" does not match approved EXPECTED_STAGING_DB_NAME "${expectedDbName}".`
    );
  }

  // 4. Exact Database Host Comparison
  if (dbHost.toLowerCase() !== expectedDbHost.toLowerCase()) {
    throw new Error(
      `[DATABASE SAFETY GUARD] Critical Safety Violation: Database host mismatch. DB_HOST "${dbHost}" does not match approved EXPECTED_STAGING_DB_HOST "${expectedDbHost}".`
    );
  }

  // 5. Port Validation and Exact Port Comparison
  const dbPort = Number.parseInt(rawDbPort, 10);
  const expectedDbPort = Number.parseInt(rawExpectedDbPort, 10);

  if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
    throw new Error(
      `[DATABASE SAFETY GUARD] Invalid DB_PORT: "${rawDbPort}". Port must be a valid integer between 1 and 65535.`
    );
  }
  if (!Number.isInteger(expectedDbPort) || expectedDbPort < 1 || expectedDbPort > 65535) {
    throw new Error(
      `[DATABASE SAFETY GUARD] Invalid EXPECTED_STAGING_DB_PORT: "${rawExpectedDbPort}". Port must be a valid integer between 1 and 65535.`
    );
  }
  if (dbPort !== expectedDbPort) {
    throw new Error(
      `[DATABASE SAFETY GUARD] Critical Safety Violation: Database port mismatch. DB_PORT (${dbPort}) does not match approved EXPECTED_STAGING_DB_PORT (${expectedDbPort}).`
    );
  }
}
