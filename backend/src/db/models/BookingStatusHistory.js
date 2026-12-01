/**
 * BookingStatusHistory Model (Phase 4).
 *
 * Immutable audit logs of booking status transitions.
 */
import { DataTypes, Model } from 'sequelize';

export class BookingStatusHistory extends Model {
  static initModel(sequelize) {
    if (BookingStatusHistory.sequelize === sequelize) {
      return BookingStatusHistory;
    }

    BookingStatusHistory.init(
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
        bookingServiceItemId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'booking_service_item_id',
          references: { model: 'booking_service_items', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        fromStatus: {
          type: DataTypes.STRING(50),
          allowNull: true,
          field: 'from_status',
        },
        toStatus: {
          type: DataTypes.STRING(50),
          allowNull: false,
          field: 'to_status',
        },
        changedByUserId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'changed_by_user_id',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        actorRole: {
          type: DataTypes.STRING(30),
          allowNull: true,
          field: 'actor_role',
        },
        action: {
          type: DataTypes.STRING(60),
          allowNull: true,
        },
        source: {
          type: DataTypes.STRING(40),
          allowNull: true,
        },
        reason: {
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
      },
      {
        sequelize,
        tableName: 'booking_status_histories',
        modelName: 'BookingStatusHistory',
        timestamps: false,
        underscored: true,
      },
    );

    return BookingStatusHistory;
  }
}
