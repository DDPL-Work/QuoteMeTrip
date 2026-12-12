/**
 * Migration: Extend booking_status_histories with service item and audit metadata (Phase B7.1).
 */
import { tableExists, ensureIndex } from '../migration-helpers.js';

export async function up(queryInterface, Sequelize) {
  const exists = await tableExists(queryInterface, 'booking_status_histories');
  if (!exists) {
    throw new Error('Cannot run 202611280003: prerequisite table "booking_status_histories" is missing.');
  }

  const columns = await queryInterface.describeTable('booking_status_histories');
  if (!columns.booking_service_item_id) {
    await queryInterface.addColumn('booking_status_histories', 'booking_service_item_id', {
      type: Sequelize.INTEGER.UNSIGNED,
      allowNull: true,
      references: { model: 'booking_service_items', key: 'id' },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
    });
  }
  if (typeof queryInterface.showIndex === 'function') {
    await ensureIndex(queryInterface, 'booking_status_histories', {
      name: 'idx_bsh_service_item',
      fields: ['booking_service_item_id'],
    });
  } else if (!columns.booking_service_item_id) {
    await queryInterface.addIndex('booking_status_histories', ['booking_service_item_id'], {
      name: 'idx_bsh_service_item',
    });
  }
  if (!columns.actor_role) {
    await queryInterface.addColumn('booking_status_histories', 'actor_role', {
      type: Sequelize.STRING(30),
      allowNull: true,
    });
  }
  if (!columns.action) {
    await queryInterface.addColumn('booking_status_histories', 'action', {
      type: Sequelize.STRING(60),
      allowNull: true,
    });
  }
  if (!columns.source) {
    await queryInterface.addColumn('booking_status_histories', 'source', {
      type: Sequelize.STRING(40),
      allowNull: true,
    });
  }
}

export async function down(queryInterface) {
  const exists = await tableExists(queryInterface, 'booking_status_histories');
  if (!exists) return;

  const columns = await queryInterface.describeTable('booking_status_histories');
  if (columns.source) {
    await queryInterface.removeColumn('booking_status_histories', 'source');
  }
  if (columns.action) {
    await queryInterface.removeColumn('booking_status_histories', 'action');
  }
  if (columns.actor_role) {
    await queryInterface.removeColumn('booking_status_histories', 'actor_role');
  }
  if (columns.booking_service_item_id) {
    try {
      await queryInterface.removeIndex('booking_status_histories', 'idx_bsh_service_item');
    } catch {
      // Index may not exist in partial states
    }
    await queryInterface.removeColumn('booking_status_histories', 'booking_service_item_id');
  }
}
