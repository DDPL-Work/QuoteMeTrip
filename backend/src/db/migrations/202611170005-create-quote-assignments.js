/**
 * Migration: Create quote_assignments table (Phase 3).
 *
 * Persists partner assignments to quote requests with lifecycle tracking
 * (assigned -> accepted / declined / expired / quotation_submitted).
 */
import { tableExists, validateExistingColumns, ensureIndex } from '../migration-helpers.js';

export async function up(queryInterface, Sequelize) {
  const DataTypes = Sequelize.DataTypes || Sequelize;

  if (!(await tableExists(queryInterface, 'quote_requests'))) {
    throw new Error('Cannot run 202611170005: prerequisite table "quote_requests" is missing.');
  }
  if (!(await tableExists(queryInterface, 'agency_profiles'))) {
    throw new Error('Cannot run 202611170005: prerequisite table "agency_profiles" is missing.');
  }

  if (!(await tableExists(queryInterface, 'quote_assignments'))) {
    await queryInterface.createTable('quote_assignments', {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
      allowNull: false,
    },
    quote_request_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: {
        model: 'quote_requests',
        key: 'id',
      },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
    travel_request_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      references: {
        model: 'travel_requests',
        key: 'id',
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
    },
    partner_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: {
        model: 'agency_profiles',
        key: 'id',
      },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
    status: {
      type: DataTypes.ENUM(
        'assigned',
        'accepted',
        'declined',
        'expired',
        'quotation_submitted',
      ),
      allowNull: false,
      defaultValue: 'assigned',
    },
    assigned_by: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      references: {
        model: 'users',
        key: 'id',
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
    },
    assigned_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    responded_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    decline_reason: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    deadline_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    updated_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      },
    });
  } else {
    await validateExistingColumns(queryInterface, 'quote_assignments', {
      id: { allowNull: false },
      quote_request_id: { allowNull: false },
      partner_id: { allowNull: false },
      status: { allowNull: false },
    });
  }

  await ensureIndex(queryInterface, 'quote_assignments', {
    fields: ['quote_request_id', 'partner_id'],
    unique: true,
    name: 'uq_quote_assignments_request_partner',
  });
  await ensureIndex(queryInterface, 'quote_assignments', {
    fields: ['partner_id'],
    name: 'idx_quote_assignments_partner_id',
  });
  await ensureIndex(queryInterface, 'quote_assignments', {
    fields: ['status'],
    name: 'idx_quote_assignments_status',
  });
  await ensureIndex(queryInterface, 'quote_assignments', {
    fields: ['deadline_at'],
    name: 'idx_quote_assignments_deadline_at',
  });
}

export async function down(queryInterface) {
  if (await tableExists(queryInterface, 'quote_assignments')) {
    const [[{ cnt }]] = await queryInterface.sequelize.query('SELECT COUNT(*) AS cnt FROM `quote_assignments`');
    if (Number(cnt) > 0) {
      throw new Error(`Cannot safely drop quote_assignments: ${cnt} row(s) exist.`);
    }
    await queryInterface.dropTable('quote_assignments');
  }
}
