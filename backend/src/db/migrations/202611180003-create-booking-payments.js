/**
 * Migration: Create booking_payments table for Phase 4 payment workflow.
 */
export async function up(queryInterface, Sequelize) {
  const DataTypes = Sequelize.DataTypes || Sequelize;

  await queryInterface.createTable('booking_payments', {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
      allowNull: false,
    },
    booking_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: {
        model: 'bookings',
        key: 'id',
      },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
    payment_reference: {
      type: DataTypes.STRING(60),
      allowNull: false,
      unique: true,
    },
    amount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
    },
    currency: {
      type: DataTypes.CHAR(3),
      allowNull: false,
      defaultValue: 'USD',
    },
    payment_type: {
      type: DataTypes.ENUM('deposit', 'balance', 'full', 'partial', 'refund'),
      allowNull: false,
      defaultValue: 'full',
    },
    payment_method: {
      type: DataTypes.ENUM('bank_transfer', 'credit_card_manual', 'cash', 'wire', 'other'),
      allowNull: false,
      defaultValue: 'bank_transfer',
    },
    payment_date: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    status: {
      type: DataTypes.ENUM('pending', 'completed', 'failed', 'refunded'),
      allowNull: false,
      defaultValue: 'completed',
    },
    recorded_by_user_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      references: {
        model: 'users',
        key: 'id',
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
    },
    reconciled: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    reconciled_by_user_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      references: {
        model: 'users',
        key: 'id',
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
    },
    reconciled_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    metadata: {
      type: DataTypes.JSON,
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

  await queryInterface.addIndex('booking_payments', ['booking_id'], {
    name: 'idx_booking_payments_booking_id',
  });
  await queryInterface.addIndex('booking_payments', ['payment_reference'], {
    name: 'idx_booking_payments_reference',
  });
  await queryInterface.addIndex('booking_payments', ['status'], {
    name: 'idx_booking_payments_status',
  });
  await queryInterface.addIndex('booking_payments', ['payment_date'], {
    name: 'idx_booking_payments_payment_date',
  });
}

export async function down(queryInterface) {
  await queryInterface.dropTable('booking_payments');
}
