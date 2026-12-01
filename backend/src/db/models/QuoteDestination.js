/**
 * QuoteDestination Model (Phase 2).
 *
 * Persists destination sequences with country, city, and Google place_id.
 */
import { DataTypes, Model } from 'sequelize';

export class QuoteDestination extends Model {
  static initModel(sequelize) {
    if (QuoteDestination.sequelize === sequelize) {
      return QuoteDestination;
    }

    QuoteDestination.init(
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
        country: {
          type: DataTypes.STRING(100),
          allowNull: false,
          defaultValue: 'Türkiye',
        },
        city: {
          type: DataTypes.STRING(150),
          allowNull: false,
        },
        placeId: {
          type: DataTypes.STRING(255),
          allowNull: true,
          field: 'place_id',
        },
        arrivalDate: {
          type: DataTypes.DATEONLY,
          allowNull: true,
          field: 'arrival_date',
        },
        departureDate: {
          type: DataTypes.DATEONLY,
          allowNull: true,
          field: 'departure_date',
        },
        orderIndex: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          defaultValue: 0,
          field: 'order_index',
        },
      },
      {
        sequelize,
        tableName: 'quote_destinations',
        modelName: 'QuoteDestination',
        timestamps: true,
        underscored: true,
      },
    );

    return QuoteDestination;
  }
}
