/**
 * Migration: Create quote_assignments table (Phase 3).
 *
 * Persists partner assignments to quote requests with lifecycle tracking
 * (assigned -> accepted / declined / expired / quotation_submitted).
 */
export async function up(queryInterface, Sequelize) {
  const DataTypes = Sequelize.DataTypes || Sequelize;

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

  await queryInterface.addIndex('quote_assignments', ['quote_request_id', 'partner_id'], {
    unique: true,
    name: 'uq_quote_assignments_request_partner',
  });
  await queryInterface.addIndex('quote_assignments', ['partner_id'], {
    name: 'idx_quote_assignments_partner_id',
  });
  await queryInterface.addIndex('quote_assignments', ['status'], {
    name: 'idx_quote_assignments_status',
  });
  await queryInterface.addIndex('quote_assignments', ['deadline_at'], {
    name: 'idx_quote_assignments_deadline_at',
  });
}

export async function down(queryInterface) {
  await queryInterface.dropTable('quote_assignments');
}
