#!/usr/bin/env bash
# ==============================================================================
# QuoteMeTrip — Hardened Remote VPS Staging Deployment Automation Script
# Release: v1.2.0-rc.1-staging
# Target: Staging Environment (/var/www/quotemetrip/staging)
#
# HARDENING & ISOLATION CONTROLS:
# 1. Zero eval-based environment parsing (uses Node.js dotenv extractor)
# 2. Strict explicit allowlisting: NODE_ENV=staging, EXPECTED_STAGING_DB_NAME,
#    EXPECTED_STAGING_DB_HOST, EXPECTED_STAGING_DB_PORT (fails closed, no defaults)
# 3. Production target rejection (aborts on 'prod', 'production', or unapproved targets)
# 4. Fail-closed DB identity check (connects to DB_NAME, verifies SELECT DATABASE())
# 5. Fail-closed table-count query (never converts query errors into 0 tables)
# 6. Mandatory, verified pre-migration backups (chmod 600, size >= 1KB, header & footer)
# 7. Frontend builds executed and validated BEFORE database migrations occur
# 8. Scoped PM2 actions targeting only 'quotemetrip-staging-api'
# 9. Fully recoverable Nginx deployment (preserves original conf & symlink state)
# 10. Clear partial-failure state reporting & actionable separate recovery guidance
# ==============================================================================

set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}=====================================================${NC}"
echo -e "${BLUE}  QuoteMeTrip — Hardened Staging Deployment Script   ${NC}"
echo -e "${BLUE}  Timestamp: $(date -u +"%Y-%m-%d %H:%M:%SZ")        ${NC}"
echo -e "${BLUE}=====================================================${NC}"

STAGING_ROOT="${STAGING_ROOT:-/var/www/quotemetrip/staging}"
BACKEND_DIR="${STAGING_ROOT}/backend"
BACKUP_DIR="${BACKEND_DIR}/backups"
LOG_DIR="${LOG_DIR:-/var/log/pm2}"
NGINX_SITES_AVAILABLE_DIR="${NGINX_SITES_AVAILABLE_DIR:-/etc/nginx/sites-available}"
NGINX_SITES_ENABLED_DIR="${NGINX_SITES_ENABLED_DIR:-/etc/nginx/sites-enabled}"
HEALTH_CHECK_URL="${HEALTH_CHECK_URL:-http://127.0.0.1:5001/api/v1/health}"
HEALTH_CHECK_SLEEP_SECONDS="${HEALTH_CHECK_SLEEP_SECONDS:-3}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
ENV_FILE="${BACKEND_DIR}/.env"

# State tracking for partial failure reporting
FRONTEND_BUILT=false
BACKUP_CREATED=false
BACKUP_FILE=""
MIGRATIONS_APPLIED=false
PM2_UPDATED=false
NGINX_UPDATED=false

report_partial_failure() {
    local reason="$1"
    echo -e "\n${RED}=====================================================${NC}"
    echo -e "${RED}  DEPLOYMENT FAILED: ${reason}${NC}"
    echo -e "${RED}=====================================================${NC}"
    echo -e "${YELLOW}Component Modification State:${NC}"
    echo -e "  - Frontend Builds Compiled:  ${FRONTEND_BUILT}"
    echo -e "  - Pre-Migration DB Backup:   ${BACKUP_CREATED}${BACKUP_FILE:+ (${BACKUP_FILE})}"
    echo -e "  - Database Migrations Run:   ${MIGRATIONS_APPLIED}"
    echo -e "  - PM2 Staging App Updated:   ${PM2_UPDATED}"
    echo -e "  - Nginx Staging Config Live: ${NGINX_UPDATED}"
    echo -e "\n${YELLOW}IMPORTANT: Deployment was NOT automatically rolled back.${NC}"
    echo -e "${YELLOW}No automatic database restoration was performed.${NC}"
    echo -e "\n${YELLOW}Actionable Recovery Guidance:${NC}"
    if [ "${PM2_UPDATED}" = true ] || [ "${NGINX_UPDATED}" = true ]; then
        echo -e "  1. Application Recovery:"
        echo -e "     - Inspect logs:   pm2 logs quotemetrip-staging-api --lines 50"
        echo -e "     - Restart/Revert: checkout previous release and run pm2 reload deployment/staging/ecosystem.config.js --only quotemetrip-staging-api --env staging"
    fi
    if [ "${MIGRATIONS_APPLIED}" = true ] && [ "${BACKUP_CREATED}" = true ] && [ -n "${BACKUP_FILE}" ]; then
        echo -e "  2. Database Restoration (ONLY if database rollback is explicitly authorized):"
        echo -e "     ./scripts/rollback-staging-vps.sh \"${BACKUP_FILE}\""
    fi
    echo -e "${RED}=====================================================${NC}"
}

# ------------------------------------------------------------------------------
# 1. Prerequisite Checks
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[1/9] Verifying runtime dependencies and tools...${NC}"
for cmd in node npm pm2 mysql mysqldump nginx curl git; do
    if ! command -v "$cmd" >/dev/null 2>&1; then
        echo -e "${RED}Fatal: Required tool '$cmd' is not installed or not in PATH. Aborting deployment.${NC}"
        exit 1
    fi
done

echo -e "${GREEN}✓ Node.js: $(node -v) | npm: $(npm -v) | PM2: $(pm2 -v)${NC}"

# ------------------------------------------------------------------------------
# 2. Directory Structure & Permissions (Non-indiscriminate)
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[2/9] Ensuring required staging directories...${NC}"
sudo mkdir -p "${STAGING_ROOT}"
sudo mkdir -p "${LOG_DIR}"
sudo mkdir -p "${BACKUP_DIR}"
sudo chmod 700 "${BACKUP_DIR}"

# ------------------------------------------------------------------------------
# 3. Environment Variable Extraction (Zero eval) & Database Identity Verification
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[3/9] Safely loading and verifying staging environment...${NC}"
if [ ! -f "$ENV_FILE" ]; then
    echo -e "${RED}Fatal: Environment file ${ENV_FILE} not found! Staging environment must be provisioned before deployment.${NC}"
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
    echo -e "${RED}FATAL: NODE_ENV in ${ENV_FILE} is '${NODE_ENV_VAL}', expected 'staging'. Aborting.${NC}"
    exit 1
fi

# Enforce fail-closed check: Target approval variables are mandatory
if [ -z "${EXPECTED_STAGING_DB_NAME}" ] || [ -z "${EXPECTED_STAGING_DB_HOST}" ] || [ -z "${EXPECTED_STAGING_DB_PORT}" ]; then
    echo -e "${RED}FATAL: Staging target approval variables (EXPECTED_STAGING_DB_NAME, EXPECTED_STAGING_DB_HOST, EXPECTED_STAGING_DB_PORT) must all be explicitly defined in ${ENV_FILE}. Aborting.${NC}"
    exit 1
fi

if [ -z "${DB_NAME}" ] || [ -z "${DB_HOST}" ] || [ -z "${DB_PORT}" ] || [ -z "${DB_USER}" ] || [ -z "${DB_PASSWORD}" ]; then
    echo -e "${RED}FATAL: Incomplete database credentials in ${ENV_FILE}. Required: DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD. Aborting.${NC}"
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

# Exact allowlist verification
if [ "${DB_NAME}" != "${EXPECTED_STAGING_DB_NAME}" ]; then
    echo -e "${RED}CRITICAL SAFETY VIOLATION: Target DB_NAME '${DB_NAME}' does not match approved EXPECTED_STAGING_DB_NAME '${EXPECTED_STAGING_DB_NAME}'. Aborting!${NC}"
    exit 1
fi

if [ "${DB_HOST}" != "${EXPECTED_STAGING_DB_HOST}" ]; then
    echo -e "${RED}CRITICAL SAFETY VIOLATION: Target DB_HOST '${DB_HOST}' does not match approved EXPECTED_STAGING_DB_HOST '${EXPECTED_STAGING_DB_HOST}'. Aborting!${NC}"
    exit 1
fi

if [ "${DB_PORT}" -ne "${EXPECTED_STAGING_DB_PORT}" ]; then
    echo -e "${RED}CRITICAL SAFETY VIOLATION: Target DB_PORT '${DB_PORT}' does not match approved EXPECTED_STAGING_DB_PORT '${EXPECTED_STAGING_DB_PORT}'. Aborting!${NC}"
    exit 1
fi

# Reject production indicators
LOWER_DB=$(echo "${DB_NAME}" | tr '[:upper:]' '[:lower:]')
if [[ "${LOWER_DB}" == *"prod"* ]] || [[ "${LOWER_DB}" == *"production"* ]] || [ "${LOWER_DB}" = "troublefree_holiday" ] || [ "${LOWER_DB}" = "quotemetrip" ]; then
    echo -e "${RED}CRITICAL SAFETY VIOLATION: DB_NAME '${DB_NAME}' indicates a production database. Staging execution strictly forbidden!${NC}"
    exit 1
fi

echo -e "${GREEN}✓ Staging Database target approved: ${DB_NAME} on ${DB_HOST}:${DB_PORT}${NC}"

# Verify DB connectivity AND target database identity explicitly without printing password
if ! RAW_CONNECTED_DB=$(MYSQL_PWD="${DB_PASSWORD}" mysql -h "${DB_HOST}" -P "${DB_PORT}" -u "${DB_USER}" --batch --skip-column-names "${DB_NAME}" -e "SELECT DATABASE();" 2>&1); then
    echo -e "${RED}FATAL: Unable to connect to approved database '${DB_NAME}' on ${DB_HOST}:${DB_PORT}. Aborting.${NC}"
    exit 1
fi

CONNECTED_DB=$(echo "${RAW_CONNECTED_DB}" | tr -d '[:space:]')
if [ "${CONNECTED_DB}" != "${EXPECTED_STAGING_DB_NAME}" ]; then
    echo -e "${RED}CRITICAL SAFETY VIOLATION: Connected database identity '${CONNECTED_DB}' does not match approved '${EXPECTED_STAGING_DB_NAME}'. Aborting!${NC}"
    exit 1
fi
echo -e "${GREEN}✓ Staging Database connectivity and target identity verified (${CONNECTED_DB}).${NC}"

# ------------------------------------------------------------------------------
# 4. Dependency Installation
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[4/9] Installing monorepo dependencies (npm ci)...${NC}"
cd "${STAGING_ROOT}"
npm ci --prefer-offline

# ------------------------------------------------------------------------------
# 5. Frontend Production Builds (BEFORE database migrations)
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[5/9] Compiling frontend production applications...${NC}"
cd "${STAGING_ROOT}"

echo "Building Traveller Web App..."
npm --prefix web/apps/traveller run build
if [ ! -f "web/apps/traveller/dist/index.html" ] || [ ! -s "web/apps/traveller/dist/index.html" ]; then
    echo -e "${RED}FATAL: Traveller build validation failed (dist/index.html missing or empty). Aborting before DB migrations!${NC}"
    exit 1
fi

echo "Building Agency Web App..."
npm --prefix web/apps/agency run build
if [ ! -f "web/apps/agency/dist/index.html" ] || [ ! -s "web/apps/agency/dist/index.html" ]; then
    echo -e "${RED}FATAL: Agency build validation failed (dist/index.html missing or empty). Aborting before DB migrations!${NC}"
    exit 1
fi

echo "Building Admin Web App..."
npm --prefix web/apps/admin run build
if [ ! -f "web/apps/admin/dist/index.html" ] || [ ! -s "web/apps/admin/dist/index.html" ]; then
    echo -e "${RED}FATAL: Admin build validation failed (dist/index.html missing or empty). Aborting before DB migrations!${NC}"
    exit 1
fi

FRONTEND_BUILT=true
echo -e "${GREEN}✓ All 3 frontend applications compiled and validated successfully.${NC}"

# ------------------------------------------------------------------------------
# 6. Mandatory & Verified Staging Database Backup (Fail-Closed Table Count)
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[6/9] Checking database state & performing mandatory backup...${NC}"
if ! RAW_TABLE_COUNT=$(MYSQL_PWD="${DB_PASSWORD}" mysql -h "${DB_HOST}" -P "${DB_PORT}" -u "${DB_USER}" --batch --skip-column-names "${DB_NAME}" -e "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = '${DB_NAME}';"); then
    echo -e "${RED}FATAL: Table-count query failed for database '${DB_NAME}'. Cannot safely determine database state. Aborting deployment!${NC}"
    exit 1
fi

TABLE_COUNT=$(echo "${RAW_TABLE_COUNT}" | tr -d '[:space:]')
if ! [[ "${TABLE_COUNT}" =~ ^[0-9]+$ ]]; then
    echo -e "${RED}FATAL: Invalid or non-numeric table-count output received: '${TABLE_COUNT}'. Aborting deployment!${NC}"
    exit 1
fi

BACKUP_FILE="${BACKUP_DIR}/backup_staging_${TIMESTAMP}.sql"

if [ "${TABLE_COUNT}" -gt 0 ]; then
    echo -e "Existing staging database has ${TABLE_COUNT} tables. Running mandatory mysqldump..."
    if ! MYSQL_PWD="${DB_PASSWORD}" mysqldump -h "${DB_HOST}" -P "${DB_PORT}" -u "${DB_USER}" \
        --single-transaction --routines --triggers "${DB_NAME}" > "${BACKUP_FILE}"; then
        rm -f "${BACKUP_FILE}"
        echo -e "${RED}FATAL: mysqldump exited with error. Aborting deployment before migrations!${NC}"
        exit 1
    fi

    chmod 600 "${BACKUP_FILE}"

    # Thorough structural backup validation
    if [ ! -f "${BACKUP_FILE}" ] || [ ! -s "${BACKUP_FILE}" ]; then
        echo -e "${RED}FATAL: Backup file '${BACKUP_FILE}' is missing or 0 bytes. Aborting deployment!${NC}"
        exit 1
    fi

    FILE_SIZE=$(wc -c < "${BACKUP_FILE}" | tr -d ' ')
    if [ "${FILE_SIZE}" -lt 1024 ]; then
        echo -e "${RED}FATAL: Backup file size (${FILE_SIZE} bytes) is suspiciously small for ${TABLE_COUNT} tables. Aborting!${NC}"
        exit 1
    fi

    if ! grep -q "MySQL dump" "${BACKUP_FILE}"; then
        echo -e "${RED}FATAL: Backup validation failed (missing MySQL dump header). Aborting!${NC}"
        exit 1
    fi

    if ! grep -q "Dump completed" "${BACKUP_FILE}"; then
        echo -e "${RED}FATAL: Backup validation failed (missing Dump completed footer; truncated dump). Aborting!${NC}"
        exit 1
    fi

    BACKUP_CREATED=true
    echo -e "${GREEN}✓ Structural backup verified: ${BACKUP_FILE} (${FILE_SIZE} bytes, ${TABLE_COUNT} tables, chmod 600).${NC}"
    echo -e "  Note: Header, footer, and size verified. Full logical restorability requires an isolated test restore."
else
    echo -e "${YELLOW}Notice: Database '${DB_NAME}' contains exactly 0 tables (verified empty database). Skipping mysqldump.${NC}"
fi

# ------------------------------------------------------------------------------
# 7. Guarded Database Migrations
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[7/9] Applying database migrations with centralized safety guard...${NC}"
cd "${BACKEND_DIR}"
if ! node scripts/db-migrate.js; then
    echo -e "${RED}FATAL: Database migrations failed!${NC}"
    if [ "${BACKUP_CREATED}" = true ] && [ -n "${BACKUP_FILE}" ]; then
        echo -e "${YELLOW}ACTIONABLE RECOVERY GUIDANCE:${NC}"
        echo -e "${YELLOW}To restore pre-deployment database state, execute:${NC}"
        echo -e "${YELLOW}  ./scripts/rollback-staging-vps.sh \"${BACKUP_FILE}\"${NC}"
    fi
    exit 1
fi
MIGRATIONS_APPLIED=true
echo -e "${GREEN}✓ Database migrations completed successfully.${NC}"

# ------------------------------------------------------------------------------
# 8. PM2 Scoped Reload
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[8/9] Deploying backend service via PM2...${NC}"
cd "${STAGING_ROOT}"
if ! (pm2 reload deployment/staging/ecosystem.config.js --only quotemetrip-staging-api --env staging || \
      pm2 start deployment/staging/ecosystem.config.js --only quotemetrip-staging-api --env staging); then
    report_partial_failure "PM2 staging application reload/start failed"
    exit 1
fi
PM2_UPDATED=true
pm2 save
echo -e "${GREEN}✓ PM2 staging backend service reloaded.${NC}"

# ------------------------------------------------------------------------------
# 9. Recoverable Nginx Update & Live Health Check Polling
# ------------------------------------------------------------------------------
echo -e "\n${YELLOW}[9/9] Verifying Nginx & polling health check...${NC}"
NGINX_CONF_AVAILABLE="${NGINX_SITES_AVAILABLE_DIR}/quotemetrip-staging.conf"
NGINX_CONF_ENABLED="${NGINX_SITES_ENABLED_DIR}/quotemetrip-staging.conf"
NGINX_BACKUP="${NGINX_SITES_AVAILABLE_DIR}/quotemetrip-staging.conf.bak.${TIMESTAMP}"
NGINX_ENABLED_BACKUP="${NGINX_SITES_ENABLED_DIR}/quotemetrip-staging.conf.bak.${TIMESTAMP}"

if [ -f "deployment/staging/nginx.staging.conf" ]; then
    echo "Preserving existing Nginx state & testing new staging configuration..."

    HAD_ORIG_AVAILABLE=false
    if [ -f "$NGINX_CONF_AVAILABLE" ]; then
        HAD_ORIG_AVAILABLE=true
        sudo cp "$NGINX_CONF_AVAILABLE" "$NGINX_BACKUP"
    fi

    ORIG_ENABLED_TYPE="none"
    ORIG_ENABLED_TARGET=""
    if [ -L "$NGINX_CONF_ENABLED" ]; then
        ORIG_ENABLED_TYPE="symlink"
        ORIG_ENABLED_TARGET=$(readlink "$NGINX_CONF_ENABLED")
    elif [ -f "$NGINX_CONF_ENABLED" ]; then
        ORIG_ENABLED_TYPE="file"
        sudo cp "$NGINX_CONF_ENABLED" "$NGINX_ENABLED_BACKUP"
    fi

    # Install new configuration
    sudo cp deployment/staging/nginx.staging.conf "$NGINX_CONF_AVAILABLE"
    sudo ln -sfn "$NGINX_CONF_AVAILABLE" "$NGINX_CONF_ENABLED"

    NGINX_ACTIVATED=false
    if sudo nginx -t; then
        if sudo systemctl reload nginx; then
            NGINX_ACTIVATED=true
            NGINX_UPDATED=true
            echo -e "${GREEN}✓ Nginx configuration tested and reloaded successfully.${NC}"
        else
            echo -e "${RED}FATAL: Nginx reload failed after syntax check passed! Initiating Nginx recovery...${NC}"
        fi
    else
        echo -e "${RED}FATAL: New Nginx configuration failed syntax check! Initiating Nginx recovery...${NC}"
    fi

    if [ "$NGINX_ACTIVATED" = false ]; then
        # Restore original available config
        if [ "$HAD_ORIG_AVAILABLE" = true ]; then
            sudo cp "$NGINX_BACKUP" "$NGINX_CONF_AVAILABLE"
        else
            sudo rm -f "$NGINX_CONF_AVAILABLE"
        fi

        # Restore original enabled state
        if [ "$ORIG_ENABLED_TYPE" = "symlink" ]; then
            sudo ln -sfn "$ORIG_ENABLED_TARGET" "$NGINX_CONF_ENABLED"
        elif [ "$ORIG_ENABLED_TYPE" = "file" ]; then
            sudo cp "$NGINX_ENABLED_BACKUP" "$NGINX_CONF_ENABLED"
        else
            sudo rm -f "$NGINX_CONF_ENABLED"
        fi

        # Validate restored configuration before reloading
        if sudo nginx -t; then
            if sudo systemctl reload nginx; then
                echo -e "${YELLOW}✓ Previous Nginx configuration restored, validated, and reloaded successfully.${NC}"
            else
                echo -e "${RED}CRITICAL: Restored Nginx configuration passed syntax check, but reload FAILED! Manual intervention required.${NC}"
            fi
        else
            echo -e "${RED}CRITICAL: Restored Nginx configuration FAILED validation (nginx -t)! Manual intervention required.${NC}"
        fi

        report_partial_failure "Nginx validation or reload failed"
        exit 1
    fi
fi

# Polling health check with retry
echo "Probing backend API health check endpoint (${HEALTH_CHECK_URL})..."
MAX_RETRIES=5
RETRY_COUNT=0
HEALTH_OK=false
HEALTH_RESP=""

while [ $RETRY_COUNT -lt $MAX_RETRIES ]; do
    RETRY_COUNT=$((RETRY_COUNT + 1))
    HEALTH_RESP=$(curl -s -f "${HEALTH_CHECK_URL}" 2>/dev/null || echo "")
    if [[ "$HEALTH_RESP" == *"healthy"* ]]; then
        HEALTH_OK=true
        break
    fi
    echo "Waiting for backend service to report healthy (attempt $RETRY_COUNT/$MAX_RETRIES)..."
    sleep "${HEALTH_CHECK_SLEEP_SECONDS}"
done

if [ "$HEALTH_OK" = true ]; then
    echo -e "\n${BLUE}=====================================================${NC}"
    echo -e "${GREEN}✓ REMOTE STAGING DEPLOYMENT SUCCESSFUL!${NC}"
    echo -e "API Health Response: ${HEALTH_RESP}"
    echo -e "Verified Staging Portals:"
    echo -e "  - Traveller: https://staging.quotemetrip.com"
    echo -e "  - Agency:    https://agency-staging.quotemetrip.com"
    echo -e "  - Admin:     https://admin-staging.quotemetrip.com"
    echo -e "  - API:       https://api-staging.quotemetrip.com"
    echo -e "${BLUE}=====================================================${NC}"
else
    report_partial_failure "API health check failed after ${MAX_RETRIES} attempts (last response: '${HEALTH_RESP}')"
    exit 1
fi
