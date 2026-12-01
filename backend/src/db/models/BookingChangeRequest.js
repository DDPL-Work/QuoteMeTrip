/**
 * BookingChangeRequest Model (Phase B7.1).
 *
 * Unified modification and cancellation request foundation supporting
 * whole-booking (bookingServiceItemId = null) and service-item-level requests.
 */
import { DataTypes, Model } from 'sequelize';

export const BOOKING_CHANGE_REQUEST_TYPES = ['modification', 'cancellation'];
export const BOOKING_CHANGE_REQUEST_STATUSES = ['pending', 'approved', 'declined', 'withdrawn'];
export const BOOKING_CHANGE_REQUEST_TRANSITIONS = {
  pending: ['approved', 'declined', 'withdrawn'],
  approved: [],
  declined: [],
  withdrawn: [],
};

export class BookingChangeRequest extends Model {
  static initModel(sequelize) {
    if (BookingChangeRequest.sequelize === sequelize) {
      return BookingChangeRequest;
    }

    BookingChangeRequest.init(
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
          onDelete: 'RESTRICT',
          onUpdate: 'CASCADE',
        },
        bookingServiceItemId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'booking_service_item_id',
          references: { model: 'booking_service_items', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        requestType: {
          type: DataTypes.ENUM(...BOOKING_CHANGE_REQUEST_TYPES),
          allowNull: false,
          field: 'request_type',
        },
        status: {
          type: DataTypes.ENUM(...BOOKING_CHANGE_REQUEST_STATUSES),
          allowNull: false,
          defaultValue: 'pending',
        },
        requestedByUserId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'requested_by_user_id',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        reason: {
          type: DataTypes.TEXT,
          allowNull: true,
        },
        requestedChanges: {
          type: DataTypes.JSON,
          allowNull: true,
          field: 'requested_changes',
        },
        respondedByUserId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'responded_by_user_id',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        responseNotes: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: 'response_notes',
        },
        respondedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'responded_at',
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
        tableName: 'booking_change_requests',
        modelName: 'BookingChangeRequest',
        timestamps: true,
        underscored: true,
        indexes: [
          {
            name: 'idx_bcr_booking_status',
            fields: ['booking_id', 'status'],
          },
          {
            name: 'idx_bcr_service_item',
            fields: ['booking_service_item_id'],
          },
        ],
      },
    );

    return BookingChangeRequest;
  }
}
