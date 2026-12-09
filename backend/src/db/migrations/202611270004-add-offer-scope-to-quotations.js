/**
 * Migration: Add offer_scope to quotations (Phase B1).
 *
 * Supports 'single_service', 'multi_service', and 'consolidated' offer scopes
 * with a non-destructive default of 'single_service' for existing quotations.
 */
import { tableExists, ensureIndex } from '../migration-helpers.js';

export async function up(queryInterface, Sequelize) {
  if (!(await tableExists(queryInterface, 'quotations'))) {
    throw new Error('Cannot run 202611270004: prerequisite table "quotations" is missing.');
  }

  const cols = await queryInterface.describeTable('quotations');
  if (!cols.offer_scope) {
    await queryInterface.addColumn('quotations', 'offer_scope', {
      type: Sequelize.ENUM('single_service', 'multi_service', 'consolidated'),
      allowNull: false,
      defaultValue: 'single_service',
    });
  }

  await ensureIndex(queryInterface, 'quotations', {
    name: 'idx_quotations_offer_scope',
    fields: ['offer_scope'],
  });
}

export async function down(queryInterface) {
  if (!(await tableExists(queryInterface, 'quotations'))) return;

  const cols = await queryInterface.describeTable('quotations');
  if (cols.offer_scope) {
    await queryInterface.removeColumn('quotations', 'offer_scope');
  }
}
