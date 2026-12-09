/**
 * Migration: Create booking_payments table for Phase 4 payment workflow.
 */
import { tableExists, validateExistingColumns, ensureIndex } from '../migration-helpers.js';

export async function up(queryInterface, Sequelize) {
  const DataTypes = Sequelize.DataTypes || Sequelize;

  if (!(await tableExists(queryInterface, 'bookings'))) {
    throw new Error('Cannot run 202611180003: prerequisite table "bookings" is missing.');
  }

  if (!(await tableExists(queryInterface, 'booking_payments'))) {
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
  } else {
    await validateExistingColumns(queryInterface, 'booking_payments', {
      id: { allowNull: false },
      booking_id: { allowNull: false },
      payment_reference: { allowNull: false },
      amount: { allowNull: false },
      status: { allowNull: false },
    });
  }

  await ensureIndex(queryInterface, 'booking_payments', {
    fields: ['booking_id'],
    name: 'idx_booking_payments_booking_id',
  });
  await ensureIndex(queryInterface, 'booking_payments', {
    fields: ['payment_reference'],
    name: 'idx_booking_payments_reference',
  });
  await ensureIndex(queryInterface, 'booking_payments', {
    fields: ['status'],
    name: 'idx_booking_payments_status',
  });
  await ensureIndex(queryInterface, 'booking_payments', {
    fields: ['payment_date'],
    name: 'idx_booking_payments_payment_date',
  });
}

export async function down(queryInterface) {
  if (await tableExists(queryInterface, 'booking_payments')) {
    const [[{ cnt }]] = await queryInterface.sequelize.query('SELECT COUNT(*) AS cnt FROM `booking_payments`');
    if (Number(cnt) > 0) {
      throw new Error(`Cannot safely drop booking_payments: ${cnt} row(s) exist.`);
    }
    await queryInterface.dropTable('booking_payments');
  }
}
