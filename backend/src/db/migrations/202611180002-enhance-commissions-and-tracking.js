/**
 * Migration: Enhance commissions and create commission_status_histories (Phase 4).
 */
export async function up(queryInterface, Sequelize) {
  const DataTypes = Sequelize.DataTypes || Sequelize;

  // 1. Make commissions.job_id nullable
  await queryInterface.sequelize.query(`
    ALTER TABLE \`commissions\`
    MODIFY COLUMN \`job_id\` INT UNSIGNED NULL;
  `);

  // 2. Add booking_id to commissions
  const commCols = await queryInterface.describeTable('commissions');
  if (!commCols.booking_id) {
    await queryInterface.addColumn('commissions', 'booking_id', {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      unique: true,
      references: {
        model: 'bookings',
        key: 'id',
      },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    });
  }

  // 3. Add commission structure columns
  if (!commCols.commission_type) {
    await queryInterface.addColumn('commissions', 'commission_type', {
      type: DataTypes.ENUM('percentage', 'fixed'),
      allowNull: false,
      defaultValue: 'percentage',
    });
  }

  if (!commCols.fixed_amount) {
    await queryInterface.addColumn('commissions', 'fixed_amount', {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
    });
  }

  if (!commCols.calculation_basis) {
    await queryInterface.addColumn('commissions', 'calculation_basis', {
      type: DataTypes.TEXT,
      allowNull: true,
    });
  }

  if (!commCols.expected_amount) {
    await queryInterface.addColumn('commissions', 'expected_amount', {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.00,
    });
  }

  if (!commCols.received_amount) {
    await queryInterface.addColumn('commissions', 'received_amount', {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.00,
    });
  }

  if (!commCols.outstanding_amount) {
    await queryInterface.addColumn('commissions', 'outstanding_amount', {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.00,
    });
  }

  if (!commCols.adjusted_amount) {
    await queryInterface.addColumn('commissions', 'adjusted_amount', {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.00,
    });
  }

  // 4. Expand commissions.status ENUM
  await queryInterface.sequelize.query(`
    ALTER TABLE \`commissions\`
    MODIFY COLUMN \`status\` ENUM(
      'pending',
      'confirmed',
      'invoiced',
      'paid',
      'adjusted',
      'waived',
      'cancelled'
    ) NOT NULL DEFAULT 'pending';
  `);

  // 5. Create commission_status_histories table
  await queryInterface.createTable('commission_status_histories', {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
      allowNull: false,
    },
    commission_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: {
        model: 'commissions',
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
    changed_by_user_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      references: {
        model: 'users',
        key: 'id',
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
    },
    amount_change: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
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

  await queryInterface.addIndex('commission_status_histories', ['commission_id'], {
    name: 'idx_csh_commission_id',
  });

  // 6. Add commission configuration columns to agency_profiles
  await queryInterface.addColumn('agency_profiles', 'commission_rate', {
    type: DataTypes.DECIMAL(5, 2),
    allowNull: false,
    defaultValue: 10.00,
  });

  await queryInterface.addColumn('agency_profiles', 'commission_type', {
    type: DataTypes.ENUM('percentage', 'fixed'),
    allowNull: false,
    defaultValue: 'percentage',
  });

  await queryInterface.addColumn('agency_profiles', 'fixed_commission_amount', {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: true,
  });
}

export async function down(queryInterface) {
  await queryInterface.removeColumn('agency_profiles', 'fixed_commission_amount');
  await queryInterface.removeColumn('agency_profiles', 'commission_type');
  await queryInterface.removeColumn('agency_profiles', 'commission_rate');
  await queryInterface.dropTable('commission_status_histories');
  await queryInterface.removeColumn('commissions', 'adjusted_amount');
  await queryInterface.removeColumn('commissions', 'outstanding_amount');
  await queryInterface.removeColumn('commissions', 'received_amount');
  await queryInterface.removeColumn('commissions', 'expected_amount');
  await queryInterface.removeColumn('commissions', 'calculation_basis');
  await queryInterface.removeColumn('commissions', 'fixed_amount');
  await queryInterface.removeColumn('commissions', 'commission_type');
  await queryInterface.removeColumn('commissions', 'booking_id');
}
