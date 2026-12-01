/**
 * Booking Model (Phase 4).
 *
 * Persists finalized bookings created from accepted quotations.
 */
import { DataTypes, Model } from 'sequelize';

export const BOOKING_STATUSES = [
  'pending_partner_confirmation',
  'partially_confirmed',
  'confirmed',
  'modification_requested',
  'cancellation_requested',
  'rejected',
  'completed',
  'cancelled',
];

export const BOOKING_TRANSITIONS = {
  pending_partner_confirmation: [
    'partially_confirmed',
    'confirmed',
    'rejected',
    'modification_requested',
    'cancellation_requested',
    'cancelled',
  ],
  partially_confirmed: [
    'confirmed',
    'modification_requested',
    'cancellation_requested',
    'rejected',
    'cancelled',
  ],
  confirmed: [
    'partially_confirmed',
    'modification_requested',
    'cancellation_requested',
    'completed',
    'cancelled',
  ],
  modification_requested: [
    'pending_partner_confirmation',
    'partially_confirmed',
    'confirmed',
    'cancellation_requested',
    'cancelled',
  ],
  cancellation_requested: [
    'pending_partner_confirmation',
    'partially_confirmed',
    'confirmed',
    'cancelled',
  ],
  rejected: [],
  completed: [],
  cancelled: [],
};

export class Booking extends Model {
  static initModel(sequelize) {
    if (Booking.sequelize === sequelize) {
      return Booking;
    }

    Booking.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false,
        },
        bookingReference: {
          type: DataTypes.STRING(40),
          allowNull: false,
          unique: true,
          field: 'booking_reference',
        },
        quoteRequestId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'quote_request_id',
          references: { model: 'quote_requests', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        travelRequestId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'travel_request_id',
          references: { model: 'travel_requests', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        quotationId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          unique: true,
          field: 'quotation_id',
          references: { model: 'quotations', key: 'id' },
          onDelete: 'RESTRICT',
          onUpdate: 'CASCADE',
        },
        partnerId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'partner_id',
          references: { model: 'agency_profiles', key: 'id' },
          onDelete: 'RESTRICT',
          onUpdate: 'CASCADE',
        },
        customerId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'customer_id',
          references: { model: 'users', key: 'id' },
          onDelete: 'RESTRICT',
          onUpdate: 'CASCADE',
        },
        status: {
          type: DataTypes.ENUM(...BOOKING_STATUSES),
          allowNull: false,
          defaultValue: 'pending_partner_confirmation',
        },
        totalAmount: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: false,
          defaultValue: 0.0,
          field: 'total_amount',
        },
        currency: {
          type: DataTypes.CHAR(3),
          allowNull: false,
          defaultValue: 'USD',
        },
        quotationVersion: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          defaultValue: 1,
          field: 'quotation_version',
        },
        packageType: {
          type: DataTypes.STRING(80),
          allowNull: true,
          field: 'package_type',
        },
        servicesSummary: {
          type: DataTypes.JSON,
          allowNull: true,
          field: 'services_summary',
        },
        destinationsSummary: {
          type: DataTypes.JSON,
          allowNull: true,
          field: 'destinations_summary',
        },
        travelStartDate: {
          type: DataTypes.DATEONLY,
          allowNull: true,
          field: 'travel_start_date',
        },
        travelEndDate: {
          type: DataTypes.DATEONLY,
          allowNull: true,
          field: 'travel_end_date',
        },
        agreedConditions: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: 'agreed_conditions',
        },
        cancellationPolicy: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: 'cancellation_policy',
        },
        rejectionReason: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: 'rejection_reason',
        },
        commercialSnapshot: {
          type: DataTypes.JSON,
          allowNull: true,
          field: 'commercial_snapshot',
        },
        initiatedByUserId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'initiated_by_user_id',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        partnerConfirmedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'partner_confirmed_at',
        },
        completedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'completed_at',
        },
        cancelledAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'cancelled_at',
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
        tableName: 'bookings',
        modelName: 'Booking',
        timestamps: true,
        underscored: true,
      },
    );

    return Booking;
  }
}
