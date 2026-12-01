/**
 * Commission model (Phase 4 & Phase 7).
 *
 * Tracks administrative commission records for accepted marketplace jobs and bookings.
 */
import { DataTypes, Model } from 'sequelize';

export const COMMISSION_STATUSES = [
  'pending',
  'confirmed',
  'invoiced',
  'paid',
  'adjusted',
  'waived',
  'cancelled',
];

export class Commission extends Model {
  static initModel(sequelize) {
    if (Commission.sequelize === sequelize) {
      return Commission;
    }
    Commission.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
        },
        bookingId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          unique: true,
          field: 'booking_id',
          references: { model: 'bookings', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        agencyId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'agency_id',
          references: { model: 'agency_profiles', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        jobId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'job_id',
          references: { model: 'jobs', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        quotationId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'quotation_id',
          references: { model: 'quotations', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        commissionType: {
          type: DataTypes.ENUM('percentage', 'fixed'),
          allowNull: false,
          defaultValue: 'percentage',
          field: 'commission_type',
        },
        jobAmount: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: false,
          field: 'job_amount',
        },
        commissionRate: {
          type: DataTypes.DECIMAL(5, 2),
          allowNull: false,
          defaultValue: 10.0,
          field: 'commission_rate',
        },
        fixedAmount: {
          type: DataTypes.DECIMAL(10, 2),
          allowNull: true,
          field: 'fixed_amount',
        },
        calculationBasis: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: 'calculation_basis',
        },
        commissionAmount: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: false,
          field: 'commission_amount',
        },
        expectedAmount: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
          field: 'expected_amount',
        },
        receivedAmount: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
          field: 'received_amount',
        },
        outstandingAmount: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
          field: 'outstanding_amount',
        },
        adjustedAmount: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.00,
          field: 'adjusted_amount',
        },
        currency: {
          type: DataTypes.CHAR(3),
          allowNull: false,
          defaultValue: 'USD',
        },
        status: {
          type: DataTypes.ENUM(...COMMISSION_STATUSES),
          allowNull: false,
          defaultValue: 'pending',
        },
        notes: {
          type: DataTypes.TEXT,
          allowNull: true,
        },
        confirmedBy: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'confirmed_by',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        confirmedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'confirmed_at',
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
        tableName: 'commissions',
        modelName: 'Commission',
        timestamps: true,
        underscored: true,
        indexes: [
          { fields: ['agency_id'] },
          { fields: ['booking_id'] },
          { fields: ['job_id'] },
          { fields: ['quotation_id'] },
          { fields: ['status'] },
        ],
      },
    );

    return Commission;
  }
}
