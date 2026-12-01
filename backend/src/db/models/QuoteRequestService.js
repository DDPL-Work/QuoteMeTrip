/**
 * QuoteRequestService Model (Phase 2).
 *
 * Persists child service allocations (Blue Cruise, Hotel, Airport Transfer, etc.)
 * within a centralized quote request.
 */
import { DataTypes, Model } from 'sequelize';

export const QUOTE_SERVICE_TYPES = [
  'blue_cruise',
  'full_turkey_package',
  'hotel_reservation',
  'vehicle_with_driver',
  'guide_activities',
  'airport_transfer',
];

export class QuoteRequestService extends Model {
  static initModel(sequelize) {
    if (QuoteRequestService.sequelize === sequelize) {
      return QuoteRequestService;
    }

    QuoteRequestService.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
        },
        quoteRequestId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'quote_request_id',
          references: { model: 'quote_requests', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        serviceType: {
          type: DataTypes.ENUM(...QUOTE_SERVICE_TYPES),
          allowNull: false,
          field: 'service_type',
        },
        serviceId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'service_id',
          references: { model: 'travel_services', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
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
        destinationCity: {
          type: DataTypes.STRING(150),
          allowNull: true,
          field: 'destination_city',
        },
        passengerCount: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'passenger_count',
        },
        serviceData: {
          type: DataTypes.JSON,
          allowNull: true,
          field: 'service_data',
        },
        specialRequests: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: 'special_requests',
        },
      },
      {
        sequelize,
        tableName: 'quote_request_services',
        modelName: 'QuoteRequestService',
        timestamps: true,
        underscored: true,
      },
    );

    return QuoteRequestService;
  }
}
