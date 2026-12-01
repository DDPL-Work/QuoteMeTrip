#!/usr/bin/env bash
# ==============================================================================
# QuoteMeTrip — Hardened Staging Database Rollback Utility
# Target: Staging Environment (/var/www/quotemetrip/staging)
#
# HARDENING & ISOLATION CONTROLS:
# 1. Zero eval-based environment parsing (uses Node.js dotenv extractor)
# 2. Strict explicit allowlisting: NODE_ENV=staging, EXPECTED_STAGING_DB_NAME,
#    EXPECTED_STAGING_DB_HOST, EXPECTED_STAGING_DB_PORT (fails closed, no defaults)
# 3. Production target rejection (aborts on 'prod', 'production', or unapproved targets)
# 4. Pre-restore live DB identity check (SELECT DATABASE())
# 5. Rigorous SQL backup validation (size >= 1KB, MySQL dump header, Dump completed footer)
# 6. Mandatory safety snapshot of current database state created, chmod 600, and verified BEFORE restore
# 7. Strict confirmation guard: requires interactive "RESTORE-STAGING" input or
#    explicit flag --force-staging-rollback-confirmed
# 8. Post-restore database verification, scoped PM2 restart, and health check polling
# ==============================================================================

set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${YELLOW}=====================================================${NC}"
echo -e "${YELLOW}  QuoteMeTrip — Hardened Staging Rollback Utility    ${NC}"
echo -e "${YELLOW}  Timestamp: $(date -u +"%Y-%m-%d %H:%M:%SZ")        ${NC}"
echo -e "${YELLOW}=====================================================${NC}"

STAGING_ROOT="${STAGING_ROOT:-/var/www/quotemetrip/staging}"
BACKEND_DIR="${STAGING_ROOT}/backend"
BACKUP_DIR="${BACKEND_DIR}/backups"
HEALTH_CHECK_URL="${HEALTH_CHECK_URL:-http://127.0.0.1:5001/api/v1/health}"
HEALTH_CHECK_SLEEP_SECONDS="${HEALTH_CHECK_SLEEP_SECONDS:-3}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
ENV_FILE="${BACKEND_DIR}/.env"

if [ $# -lt 1 ]; then
    echo -e "${RED}Usage: $0 <path_to_backup_sql_file> [--force-staging-rollback-confirmed]${NC}"
    echo -e "\nAvailable backups in ${BACKUP_DIR}:"
    ls -lh "${BACKUP_DIR}"/*.sql 2>/dev/null || echo "No SQL backups found in default directory."
    exit 1
fi

BACKUP_SQL="$1"
CONFIRM_FLAG="${2:-}"

# ------------------------------------------------------------------------------
# 1. Backup File Validation
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[1/7] Validating selected backup file...${NC}"
if [ ! -f "$BACKUP_SQL" ] || [ ! -s "$BACKUP_SQL" ]; then
    echo -e "${RED}FATAL: Backup file '${BACKUP_SQL}' does not exist or is 0 bytes! Aborting rollback.${NC}"
    exit 1
fi

FILE_SIZE=$(wc -c < "${BACKUP_SQL}" | tr -d ' ')
if [ "${FILE_SIZE}" -lt 1024 ]; then
    echo -e "${RED}FATAL: Backup file size (${FILE_SIZE} bytes) is suspiciously small. Aborting rollback!${NC}"
    exit 1
fi

if ! grep -q "MySQL dump" "$BACKUP_SQL"; then
    echo -e "${RED}FATAL: File '${BACKUP_SQL}' is missing valid 'MySQL dump' header! Aborting rollback.${NC}"
    exit 1
fi

if ! grep -q "Dump completed" "$BACKUP_SQL"; then
    echo -e "${RED}FATAL: File '${BACKUP_SQL}' is missing 'Dump completed' footer (truncated file)! Aborting rollback.${NC}"
    exit 1
fi
echo -e "${GREEN}✓ Backup file validated: ${BACKUP_SQL} (${FILE_SIZE} bytes).${NC}"

# ------------------------------------------------------------------------------
# 2. Environment Variable Extraction (Zero eval) & Target Validation
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[2/7] Loading and verifying staging environment...${NC}"
if [ ! -f "$ENV_FILE" ]; then
    echo -e "${RED}FATAL: Environment file ${ENV_FILE} not found! Cannot verify target database.${NC}"
    exit 1
fi

get_env_var() {
    local var_name="$1"
    node -e "
        const dotenv = require('dotenv');
        const fs = require('fs');
        const parsed = dotenv.parse(fs.readFileSync(process.argv[1]));
        process.stdout.write(parsed[process.argv[2]] || '');
    " "$ENV_FILE" "$var_name"
}

NODE_ENV_VAL=$(get_env_var "NODE_ENV")
DB_HOST=$(get_env_var "DB_HOST")
DB_PORT=$(get_env_var "DB_PORT")
DB_NAME=$(get_env_var "DB_NAME")
DB_USER=$(get_env_var "DB_USER")
DB_PASSWORD=$(get_env_var "DB_PASSWORD")
EXPECTED_STAGING_DB_NAME=$(get_env_var "EXPECTED_STAGING_DB_NAME")
EXPECTED_STAGING_DB_HOST=$(get_env_var "EXPECTED_STAGING_DB_HOST")
EXPECTED_STAGING_DB_PORT=$(get_env_var "EXPECTED_STAGING_DB_PORT")

# Enforce NODE_ENV=staging
if [ "${NODE_ENV_VAL}" != "staging" ]; then
    echo -e "${RED}FATAL: NODE_ENV in ${ENV_FILE} is '${NODE_ENV_VAL}', expected 'staging'. Rollback aborted!${NC}"
    exit 1
fi

# Enforce fail-closed check on staging target approval variables
if [ -z "${EXPECTED_STAGING_DB_NAME}" ] || [ -z "${EXPECTED_STAGING_DB_HOST}" ] || [ -z "${EXPECTED_STAGING_DB_PORT}" ]; then
    echo -e "${RED}FATAL: Staging approval variables (EXPECTED_STAGING_DB_NAME, EXPECTED_STAGING_DB_HOST, EXPECTED_STAGING_DB_PORT) must all be explicitly defined in ${ENV_FILE}. Aborting rollback!${NC}"
    exit 1
fi

if [ -z "${DB_NAME}" ] || [ -z "${DB_HOST}" ] || [ -z "${DB_PORT}" ] || [ -z "${DB_USER}" ] || [ -z "${DB_PASSWORD}" ]; then
    echo -e "${RED}FATAL: Incomplete database credentials in ${ENV_FILE}. Aborting rollback!${NC}"
    exit 1
fi

# Validate integer ports
if ! [[ "${DB_PORT}" =~ ^[0-9]+$ ]] || [ "${DB_PORT}" -lt 1 ] || [ "${DB_PORT}" -gt 65535 ]; then
    echo -e "${RED}FATAL: Invalid DB_PORT '${DB_PORT}'. Must be an integer between 1 and 65535.${NC}"
    exit 1
fi
if ! [[ "${EXPECTED_STAGING_DB_PORT}" =~ ^[0-9]+$ ]] || [ "${EXPECTED_STAGING_DB_PORT}" -lt 1 ] || [ "${EXPECTED_STAGING_DB_PORT}" -gt 65535 ]; then
    echo -e "${RED}FATAL: Invalid EXPECTED_STAGING_DB_PORT '${EXPECTED_STAGING_DB_PORT}'. Must be an integer between 1 and 65535.${NC}"
    exit 1
fi

# Reject production targets
LOWER_DB=$(echo "${DB_NAME}" | tr '[:upper:]' '[:lower:]')
if [[ "${LOWER_DB}" == *"prod"* ]] || [[ "${LOWER_DB}" == *"production"* ]] || [ "${LOWER_DB}" = "troublefree_holiday" ] || [ "${LOWER_DB}" = "quotemetrip" ]; then
    echo -e "${RED}CRITICAL SAFETY VIOLATION: DB_NAME '${DB_NAME}' indicates a production database! Rollback aborted.${NC}"
    exit 1
fi

# Exact target match verification
if [ "${DB_NAME}" != "${EXPECTED_STAGING_DB_NAME}" ]; then
    echo -e "${RED}CRITICAL SAFETY VIOLATION: Target DB_NAME '${DB_NAME}' does not match approved EXPECTED_STAGING_DB_NAME '${EXPECTED_STAGING_DB_NAME}'. Rollback aborted.${NC}"
    exit 1
fi

if [ "${DB_HOST}" != "${EXPECTED_STAGING_DB_HOST}" ]; then
    echo -e "${RED}CRITICAL SAFETY VIOLATION: Target DB_HOST '${DB_HOST}' does not match approved EXPECTED_STAGING_DB_HOST '${EXPECTED_STAGING_DB_HOST}'. Rollback aborted.${NC}"
    exit 1
fi

if [ "${DB_PORT}" -ne "${EXPECTED_STAGING_DB_PORT}" ]; then
    echo -e "${RED}CRITICAL SAFETY VIOLATION: Target DB_PORT '${DB_PORT}' does not match approved EXPECTED_STAGING_DB_PORT '${EXPECTED_STAGING_DB_PORT}'. Rollback aborted.${NC}"
    exit 1
fi

# Verify live database connectivity & identity
if ! RAW_CONNECTED_DB=$(MYSQL_PWD="${DB_PASSWORD}" mysql -h "${DB_HOST}" -P "${DB_PORT}" -u "${DB_USER}" --batch --skip-column-names "${DB_NAME}" -e "SELECT DATABASE();" 2>&1); then
    echo -e "${RED}FATAL: Unable to connect to approved database '${DB_NAME}' on ${DB_HOST}:${DB_PORT}. Rollback aborted!${NC}"
    exit 1
fi

CONNECTED_DB=$(echo "${RAW_CONNECTED_DB}" | tr -d '[:space:]')
if [ "${CONNECTED_DB}" != "${EXPECTED_STAGING_DB_NAME}" ]; then
    echo -e "${RED}CRITICAL SAFETY VIOLATION: Connected database identity '${CONNECTED_DB}' does not match approved '${EXPECTED_STAGING_DB_NAME}'. Rollback aborted!${NC}"
    exit 1
fi
echo -e "${GREEN}✓ Verified target database identity: ${CONNECTED_DB} on ${DB_HOST}:${DB_PORT}${NC}"

# ------------------------------------------------------------------------------
# 3. Pre-Rollback Safety Snapshot of Current State
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[3/7] Creating safety snapshot of current database before restoring...${NC}"
mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"
SAFETY_SNAPSHOT="${BACKUP_DIR}/pre_rollback_safety_${TIMESTAMP}.sql"
if ! MYSQL_PWD="${DB_PASSWORD}" mysqldump -h "${DB_HOST}" -P "${DB_PORT}" -u "${DB_USER}" \
    --single-transaction --routines --triggers "${DB_NAME}" > "${SAFETY_SNAPSHOT}"; then
    rm -f "${SAFETY_SNAPSHOT}"
    echo -e "${RED}FATAL: Failed to create safety snapshot of current database state. Aborting rollback to prevent data loss!${NC}"
    exit 1
fi

chmod 600 "${SAFETY_SNAPSHOT}"

if [ ! -f "${SAFETY_SNAPSHOT}" ] || [ ! -s "${SAFETY_SNAPSHOT}" ] || ! grep -q "MySQL dump" "${SAFETY_SNAPSHOT}" || ! grep -q "Dump completed" "${SAFETY_SNAPSHOT}"; then
    echo -e "${RED}FATAL: Pre-rollback safety snapshot verification failed. Aborting rollback!${NC}"
    exit 1
fi
echo -e "${GREEN}✓ Pre-rollback safety snapshot verified: ${SAFETY_SNAPSHOT} (chmod 600)${NC}"

# ------------------------------------------------------------------------------
# 4. Explicit Confirmation Verification
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[4/7] Confirming rollback intent...${NC}"
if [ "$CONFIRM_FLAG" != "--force-staging-rollback-confirmed" ]; then
    echo -e "${RED}WARNING: You are about to overwrite staging database '${DB_NAME}' with '${BACKUP_SQL}'.${NC}"
    read -p "Type 'RESTORE-STAGING' to confirm: " -r USER_INPUT
    if [ "$USER_INPUT" != "RESTORE-STAGING" ]; then
        echo -e "${YELLOW}Rollback cancelled by user. Current database unchanged.${NC}"
        exit 0
    fi
else
    echo -e "${YELLOW}Flag '--force-staging-rollback-confirmed' provided. Proceeding with restoration.${NC}"
fi

# ------------------------------------------------------------------------------
# 5. Database Snapshot Restoration
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[5/7] Restoring snapshot into staging database ${DB_NAME}...${NC}"
if ! MYSQL_PWD="${DB_PASSWORD}" mysql -h "${DB_HOST}" -P "${DB_PORT}" -u "${DB_USER}" "${DB_NAME}" < "$BACKUP_SQL"; then
    echo -e "${RED}FATAL: mysql restore command failed!${NC}"
    echo -e "${YELLOW}ACTIONABLE RECOVERY GUIDANCE:${NC}"
    echo -e "${YELLOW}Restore the pre-rollback safety snapshot using:${NC}"
    echo -e "${YELLOW}  ./scripts/rollback-staging-vps.sh \"${SAFETY_SNAPSHOT}\" --force-staging-rollback-confirmed${NC}"
    exit 1
fi
echo -e "${GREEN}✓ Database restoration command completed.${NC}"

# ------------------------------------------------------------------------------
# 6. Post-Restore Database Verification
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[6/7] Verifying restored database state...${NC}"
if ! RESTORED_TABLE_COUNT=$(MYSQL_PWD="${DB_PASSWORD}" mysql -h "${DB_HOST}" -P "${DB_PORT}" -u "${DB_USER}" --batch --skip-column-names "${DB_NAME}" -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '${DB_NAME}';"); then
    echo -e "${RED}FATAL: Post-restore database verification query failed!${NC}"
    echo -e "${YELLOW}Pre-rollback safety snapshot is available at: ${SAFETY_SNAPSHOT}${NC}"
    exit 1
fi
RESTORED_TABLE_COUNT=$(echo "${RESTORED_TABLE_COUNT}" | tr -d '[:space:]')
if ! [[ "${RESTORED_TABLE_COUNT}" =~ ^[0-9]+$ ]]; then
    echo -e "${RED}FATAL: Post-restore table count is invalid ('${RESTORED_TABLE_COUNT}').${NC}"
    exit 1
fi
echo -e "${GREEN}✓ Restored database '${DB_NAME}' verified (${RESTORED_TABLE_COUNT} tables present).${NC}"

# ------------------------------------------------------------------------------
# 7. PM2 Scoped Restart & Health Check Verification
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[7/7] Restarting PM2 staging service and checking health...${NC}"
if ! pm2 restart quotemetrip-staging-api --update-env; then
    echo -e "${RED}FATAL: Failed to restart PM2 service 'quotemetrip-staging-api'.${NC}"
    echo -e "${YELLOW}Database was restored to '${BACKUP_SQL}', but application restart failed.${NC}"
    echo -e "${YELLOW}Inspect logs: pm2 logs quotemetrip-staging-api --lines 50${NC}"
    exit 1
fi

sleep "${HEALTH_CHECK_SLEEP_SECONDS}"
HEALTH_OK=false
HEALTH_RESP=""
for i in {1..5}; do
    HEALTH_RESP=$(curl -s -f "${HEALTH_CHECK_URL}" 2>/dev/null || echo "")
    if [[ "$HEALTH_RESP" == *"healthy"* ]]; then
        HEALTH_OK=true
        break
    fi
    echo "Waiting for backend service to report healthy after rollback (attempt $i/5)..."
    sleep "${HEALTH_CHECK_SLEEP_SECONDS}"
done

echo -e "\n${BLUE}=====================================================${NC}"
if [ "$HEALTH_OK" = true ]; then
    echo -e "${GREEN}✓ STAGING ROLLBACK COMPLETED SUCCESSFULLY!${NC}"
    echo -e "Health Response: ${HEALTH_RESP}"
else
    echo -e "${RED}FATAL: Staging API health check did not report healthy after rollback.${NC}"
    echo -e "Response: '${HEALTH_RESP}'"
    echo -e "Note: Database WAS restored from '${BACKUP_SQL}', but the API health check failed."
    echo -e "Inspect PM2 logs: pm2 logs quotemetrip-staging-api --lines 50"
    echo -e "${YELLOW}Pre-rollback safety snapshot is available at:${NC}"
    echo -e "${YELLOW}  ${SAFETY_SNAPSHOT}${NC}"
    exit 1
fi
echo -e "${BLUE}=====================================================${NC}"
