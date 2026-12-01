/**
 * BookingServiceItem Model (Phase B7.1).
 *
 * Relational service-level booking items derived from selected quotation coverage
 * and corresponding QuoteRequestService records.
 */
import { DataTypes, Model } from 'sequelize';

export const BOOKING_SERVICE_ITEM_STATUSES = [
  'pending_confirmation',
  'confirmed',
  'rejected',
  'modification_requested',
  'cancellation_requested',
  'cancelled',
  'completed',
];

export const BOOKING_SERVICE_ITEM_TRANSITIONS = {
  pending_confirmation: [
    'confirmed',
    'rejected',
    'modification_requested',
    'cancellation_requested',
  ],
  confirmed: ['modification_requested', 'cancellation_requested', 'completed'],
  rejected: [],
  modification_requested: ['pending_confirmation', 'confirmed', 'cancelled'],
  cancellation_requested: ['pending_confirmation', 'confirmed', 'cancelled'],
  cancelled: [],
  completed: [],
};

export class BookingServiceItem extends Model {
  static initModel(sequelize) {
    if (BookingServiceItem.sequelize === sequelize) {
      return BookingServiceItem;
    }

    BookingServiceItem.init(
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
        quoteRequestId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'quote_request_id',
          references: { model: 'quote_requests', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        quotationId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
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
        quoteRequestServiceId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'quote_request_service_id',
          references: { model: 'quote_request_services', key: 'id' },
          onDelete: 'RESTRICT',
          onUpdate: 'CASCADE',
        },
        serviceType: {
          type: DataTypes.STRING(64),
          allowNull: false,
          field: 'service_type',
        },
        serviceStatus: {
          type: DataTypes.ENUM(...BOOKING_SERVICE_ITEM_STATUSES),
          allowNull: false,
          defaultValue: 'pending_confirmation',
          field: 'service_status',
        },
        destinationCity: {
          type: DataTypes.STRING(150),
          allowNull: true,
          field: 'destination_city',
        },
        startDate: {
          type: DataTypes.DATEONLY,
          allowNull: true,
          field: 'start_date',
        },
        endDate: {
          type: DataTypes.DATEONLY,
          allowNull: true,
          field: 'end_date',
        },
        durationDays: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'duration_days',
        },
        passengerCount: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'passenger_count',
        },
        allocatedAmount: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: true,
          field: 'allocated_amount',
        },
        currency: {
          type: DataTypes.CHAR(3),
          allowNull: false,
          defaultValue: 'USD',
        },
        serviceSnapshot: {
          type: DataTypes.JSON,
          allowNull: true,
          field: 'service_snapshot',
        },
        partnerNotes: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: 'partner_notes',
        },
        rejectionReason: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: 'rejection_reason',
        },
        confirmedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'confirmed_at',
        },
        cancelledAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'cancelled_at',
        },
        completedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'completed_at',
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
        tableName: 'booking_service_items',
        modelName: 'BookingServiceItem',
        timestamps: true,
        underscored: true,
        indexes: [
          {
            name: 'uq_bsi_booking_service',
            unique: true,
            fields: ['booking_id', 'quote_request_service_id'],
          },
          {
            name: 'idx_bsi_booking_status',
            fields: ['booking_id', 'service_status'],
          },
          {
            name: 'idx_bsi_partner_status',
            fields: ['partner_id', 'service_status'],
          },
        ],
      },
    );

    return BookingServiceItem;
  }
}
