/**
 * Migration: Enhance quotations, add quotation_status_histories and attachments (Phase 3).
 */
export async function up(queryInterface, Sequelize) {
  const DataTypes = Sequelize.DataTypes || Sequelize;

  // 1. Add columns to quotations
  await queryInterface.addColumn('quotations', 'quote_request_id', {
    type: DataTypes.INTEGER.UNSIGNED,
    allowNull: true,
    references: {
      model: 'quote_requests',
      key: 'id',
    },
    onDelete: 'SET NULL',
    onUpdate: 'CASCADE',
  });

  await queryInterface.addColumn('quotations', 'quote_assignment_id', {
    type: DataTypes.INTEGER.UNSIGNED,
    allowNull: true,
    references: {
      model: 'quote_assignments',
      key: 'id',
    },
    onDelete: 'SET NULL',
    onUpdate: 'CASCADE',
  });

  await queryInterface.addColumn('quotations', 'cancellation_policy', {
    type: DataTypes.TEXT,
    allowNull: true,
  });

  await queryInterface.addColumn('quotations', 'terms_conditions', {
    type: DataTypes.TEXT,
    allowNull: true,
  });

  await queryInterface.addColumn('quotations', 'itinerary_summary', {
    type: DataTypes.TEXT,
    allowNull: true,
  });

  // Expand quotation status ENUM to include full Phase 3 lifecycle
  await queryInterface.sequelize.query(`
    ALTER TABLE \`quotations\`
    MODIFY COLUMN \`status\` ENUM(
      'draft',
      'submitted',
      'under_review',
      'revision_requested',
      'revised',
      'accepted_by_customer',
      'accepted',
      'rejected',
      'expired',
      'withdrawn'
    ) NOT NULL DEFAULT 'draft';
  `);

  await queryInterface.addIndex('quotations', ['quote_request_id'], {
    name: 'idx_quotations_quote_request_id',
  });
  await queryInterface.addIndex('quotations', ['quote_assignment_id'], {
    name: 'idx_quotations_quote_assignment_id',
  });

  // 2. Create quotation_status_histories
  await queryInterface.createTable('quotation_status_histories', {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
      allowNull: false,
    },
    quotation_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: {
        model: 'quotations',
        key: 'id',
      },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
    from_status: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    to_status: {
      type: DataTypes.STRING(50),
      allowNull: false,
    },
    changed_by: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      references: {
        model: 'users',
        key: 'id',
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
    },
    reason: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
  });

  await queryInterface.addIndex('quotation_status_histories', ['quotation_id'], {
    name: 'idx_quotation_status_histories_quotation_id',
  });

  // 3. Create attachments table
  await queryInterface.createTable('attachments', {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
      allowNull: false,
    },
    attachable_type: {
      type: DataTypes.STRING(60),
      allowNull: false,
    },
    attachable_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
    },
    file_name: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    file_url: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    file_size: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
    },
    mime_type: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    uploaded_by: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      references: {
        model: 'users',
        key: 'id',
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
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

  await queryInterface.addIndex('attachments', ['attachable_type', 'attachable_id'], {
    name: 'idx_attachments_polymorphic',
  });
}

export async function down(queryInterface) {
  await queryInterface.dropTable('attachments');
  await queryInterface.dropTable('quotation_status_histories');
  await queryInterface.removeColumn('quotations', 'itinerary_summary');
  await queryInterface.removeColumn('quotations', 'terms_conditions');
  await queryInterface.removeColumn('quotations', 'cancellation_policy');
  await queryInterface.removeColumn('quotations', 'quote_assignment_id');
  await queryInterface.removeColumn('quotations', 'quote_request_id');
}
