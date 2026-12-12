/**
 * Migration: Extend quote_requests lifecycle statuses and timestamps (Phase B1).
 *
 * Adds the 9-step multi-service workflow statuses while preserving all existing
 * Phase 2/3 status values ('matching', 'quoted', 'accepted', 'completed')
 * so existing rows and queries remain 100% compatible.
 */
import { tableExists } from '../migration-helpers.js';

export async function up(queryInterface, Sequelize) {
  const exists = await tableExists(queryInterface, 'quote_requests');
  if (!exists) {
    throw new Error('Cannot run 202611270001: prerequisite table "quote_requests" is missing.');
  }

  await queryInterface.sequelize.query(`
    ALTER TABLE \`quote_requests\`
    MODIFY COLUMN \`status\` ENUM(
      'draft',
      'submitted',
      'under_review',
      'partner_assigned',
      'waiting_for_offers',
      'offers_ready',
      'customer_selected',
      'booking_handoff',
      'closed',
      'cancelled',
      'matching',
      'quoted',
      'accepted',
      'completed'
    ) NOT NULL DEFAULT 'submitted';
  `);

  const columns = await queryInterface.describeTable('quote_requests');
  if (!columns.submitted_at) {
    await queryInterface.addColumn('quote_requests', 'submitted_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
  }
  if (!columns.closed_at) {
    await queryInterface.addColumn('quote_requests', 'closed_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
  }
}

export async function down(queryInterface) {
  const exists = await tableExists(queryInterface, 'quote_requests');
  if (!exists) return;

  const columns = await queryInterface.describeTable('quote_requests');
  if (columns.closed_at) {
    await queryInterface.removeColumn('quote_requests', 'closed_at');
  }
  if (columns.submitted_at) {
    await queryInterface.removeColumn('quote_requests', 'submitted_at');
  }

  // Note: Rollback assumes no rows currently hold new-only statuses.
  await queryInterface.sequelize.query(`
    ALTER TABLE \`quote_requests\`
    MODIFY COLUMN \`status\` ENUM(
      'draft',
      'submitted',
      'matching',
      'quoted',
      'accepted',
      'cancelled',
      'completed'
    ) NOT NULL DEFAULT 'submitted';
  `);
}
