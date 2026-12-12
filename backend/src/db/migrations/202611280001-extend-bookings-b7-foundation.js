/**
 * Migration: Extend bookings lifecycle statuses and add commercial_snapshot (Phase B7.1).
 *
 * Additive-only: preserves all existing bookings rows and legacy statuses.
 */
import { tableExists } from '../migration-helpers.js';

export async function up(queryInterface, Sequelize) {
  const exists = await tableExists(queryInterface, 'bookings');
  if (!exists) {
    throw new Error('Cannot run 202611280001: prerequisite table "bookings" is missing.');
  }

  await queryInterface.sequelize.query(`
    ALTER TABLE \`bookings\`
    MODIFY COLUMN \`status\` ENUM(
      'pending_partner_confirmation',
      'partially_confirmed',
      'confirmed',
      'modification_requested',
      'cancellation_requested',
      'rejected',
      'completed',
      'cancelled'
    ) NOT NULL DEFAULT 'pending_partner_confirmation';
  `);

  const columns = await queryInterface.describeTable('bookings');
  if (!columns.commercial_snapshot) {
    await queryInterface.addColumn('bookings', 'commercial_snapshot', {
      type: Sequelize.JSON,
      allowNull: true,
    });
  }
}

export async function down(queryInterface) {
  const exists = await tableExists(queryInterface, 'bookings');
  if (!exists) return;

  const [rows] = await queryInterface.sequelize.query(`
    SELECT COUNT(*) AS cnt
    FROM \`bookings\`
    WHERE \`status\` IN ('partially_confirmed', 'modification_requested', 'cancellation_requested');
  `);
  const inUseCount = Number(rows?.[0]?.cnt || 0);
  if (inUseCount > 0) {
    throw new Error(
      `Cannot safely narrow bookings.status ENUM: ${inUseCount} row(s) use Phase B7 statuses.`,
    );
  }

  const columns = await queryInterface.describeTable('bookings');
  if (columns.commercial_snapshot) {
    await queryInterface.removeColumn('bookings', 'commercial_snapshot');
  }

  await queryInterface.sequelize.query(`
    ALTER TABLE \`bookings\`
    MODIFY COLUMN \`status\` ENUM(
      'pending_partner_confirmation',
      'confirmed',
      'rejected',
      'completed',
      'cancelled'
    ) NOT NULL DEFAULT 'pending_partner_confirmation';
  `);
}
