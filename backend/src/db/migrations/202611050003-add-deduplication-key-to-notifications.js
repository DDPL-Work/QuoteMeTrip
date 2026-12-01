/**
 * Additive Migration: Add deduplication_key and unique constraint to notifications.
 *
 * Implements:
 * - Dedicated `deduplication_key` column on `notifications` table.
 * - Unique composite index on `(user_id, channel, deduplication_key)`:
 *   - Enforces database-level atomic deduplication across concurrent processes.
 *   - Allows multiple NULL values in MySQL without collision for legacy or non-deduplicated notifications.
 * - Rollback safety: Drops index and column cleanly.
 *
 * NOTE: Prepared as part of Phase 2 Reliability Remediation. DO NOT EXECUTE without authorization.
 */
import {
  addMigrationColumns,
  removeMigrationColumns,
  ensureIndex,
  tableExists,
} from '../migration-helpers.js';

const TABLE_NAME = 'notifications';
const MIGRATION_NAME = '202611050003-add-deduplication-key-to-notifications';
const DEDUP_INDEX_NAME = 'uq_notifications_user_channel_dedup';

export const NOTIFICATION_DEDUP_COLUMNS = ['deduplication_key'];

export async function up(queryInterface, Sequelize) {
  const exists = await tableExists(queryInterface, TABLE_NAME);
  if (!exists) {
    throw new Error(`Migration error: "${TABLE_NAME}" table does not exist.`);
  }

  const columns = {
    deduplication_key: {
      definition: {
        type: Sequelize.STRING(191),
        allowNull: true,
        defaultValue: null,
      },
      typeMatch: /^VARCHAR\(191\)$/i,
      allowNull: true,
    },
  };

  // 1. Add column safely with ownership tracking
  await addMigrationColumns(queryInterface, TABLE_NAME, MIGRATION_NAME, columns);

  // 2. Add unique index across user_id, channel, and deduplication_key
  await ensureIndex(queryInterface, TABLE_NAME, {
    name: DEDUP_INDEX_NAME,
    fields: ['user_id', 'channel', 'deduplication_key'],
    unique: true,
  });
}

export async function down(queryInterface) {
  // 1. Remove unique index if present
  try {
    const existingIndexes = await queryInterface.showIndex(TABLE_NAME);
    const found = existingIndexes.find((idx) => idx.name === DEDUP_INDEX_NAME);
    if (found) {
      await queryInterface.removeIndex(TABLE_NAME, DEDUP_INDEX_NAME);
    }
  } catch (err) {
    console.warn(`[Migration Rollback] Warning dropping index ${DEDUP_INDEX_NAME}:`, err.message);
  }

  // 2. Remove column safely with ownership verification
  await removeMigrationColumns(
    queryInterface,
    TABLE_NAME,
    MIGRATION_NAME,
    NOTIFICATION_DEDUP_COLUMNS,
  );
}

