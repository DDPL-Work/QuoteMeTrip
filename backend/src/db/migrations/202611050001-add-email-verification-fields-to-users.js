/**
 * Additive Migration: Add email verification fields to users.
 *
 * Implements production-safe idempotency, strict column validation,
 * partial recovery, and conservative rollback safety.
 */
import {
  addMigrationColumns,
  removeMigrationColumns,
} from '../migration-helpers.js';

const TABLE_NAME = 'users';
const MIGRATION_NAME = '202611050001-add-email-verification-fields-to-users';

export const USER_VERIFICATION_COLUMNS = [
  'is_email_verified',
  'email_verified_at',
];

export async function up(queryInterface, Sequelize) {
  const columns = {
    is_email_verified: {
      definition: {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      typeMatch: /^TINYINT(?:\(1\))?$/i,
      allowNull: false,
      defaultValue: false,
    },
    email_verified_at: {
      definition: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      typeMatch: /^DATETIME$/i,
      allowNull: true,
    },
  };

  await addMigrationColumns(queryInterface, TABLE_NAME, MIGRATION_NAME, columns);
}

export async function down(queryInterface) {
  await removeMigrationColumns(
    queryInterface,
    TABLE_NAME,
    MIGRATION_NAME,
    USER_VERIFICATION_COLUMNS,
  );
}

