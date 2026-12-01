/**
 * BookingPayment Model (Phase 4).
 *
 * Persists payment records (deposits, balances, refunds) for bookings.
 */
import { DataTypes, Model } from 'sequelize';

export const PAYMENT_TYPES = ['deposit', 'balance', 'full', 'partial', 'refund'];
export const PAYMENT_METHODS = ['bank_transfer', 'credit_card_manual', 'cash', 'wire', 'other'];
export const PAYMENT_STATUSES = ['pending', 'completed', 'failed', 'refunded'];
export const PAYMENT_STATUS_TRANSITIONS = {
  pending: ['completed', 'failed'],
  completed: [],
  failed: [],
  refunded: [],
};

export class BookingPayment extends Model {
  static initModel(sequelize) {
    if (BookingPayment.sequelize === sequelize) {
      return BookingPayment;
    }

    BookingPayment.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false,
        },
        bookingId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'booking_id',
          references: { model: 'bookings', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        paymentReference: {
          type: DataTypes.STRING(60),
          allowNull: false,
          unique: true,
          field: 'payment_reference',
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
        paymentType: {
          type: DataTypes.ENUM(...PAYMENT_TYPES),
          allowNull: false,
          defaultValue: 'full',
          field: 'payment_type',
        },
        paymentMethod: {
          type: DataTypes.ENUM(...PAYMENT_METHODS),
          allowNull: false,
          defaultValue: 'bank_transfer',
          field: 'payment_method',
        },
        paymentDate: {
          type: DataTypes.DATE,
          allowNull: false,
          defaultValue: DataTypes.NOW,
          field: 'payment_date',
        },
        status: {
          type: DataTypes.ENUM(...PAYMENT_STATUSES),
          allowNull: false,
          defaultValue: 'completed',
        },
        recordedByUserId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'recorded_by_user_id',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        reconciled: {
          type: DataTypes.BOOLEAN,
          allowNull: false,
          defaultValue: true,
        },
        reconciledByUserId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'reconciled_by_user_id',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        reconciledAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'reconciled_at',
        },
        notes: {
          type: DataTypes.TEXT,
          allowNull: true,
        },
        metadata: {
          type: DataTypes.JSON,
          allowNull: true,
        },
        createdAt: {
          type: DataTypes.DATE,
          allowNull: false,
          defaultValue: DataTypes.NOW,
          field: 'created_at',
        },
        updatedAt: {
          type: DataTypes.DATE,
          allowNull: false,
          defaultValue: DataTypes.NOW,
          field: 'updated_at',
        },
      },
      {
        sequelize,
        tableName: 'booking_payments',
        modelName: 'BookingPayment',
        timestamps: true,
        underscored: true,
      },
    );

    return BookingPayment;
  }
}
