/**
 * QuoteTraveler Model (Phase 2).
 *
 * Persists traveller demographic breakdown (adults, children, ages).
 */
import { DataTypes, Model } from 'sequelize';

export class QuoteTraveler extends Model {
  static initModel(sequelize) {
    if (QuoteTraveler.sequelize === sequelize) {
      return QuoteTraveler;
    }

    QuoteTraveler.init(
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
        travelerType: {
          type: DataTypes.ENUM('adult', 'child'),
          allowNull: false,
          defaultValue: 'adult',
          field: 'traveler_type',
        },
        age: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
        },
      },
      {
        sequelize,
        tableName: 'quote_travelers',
        modelName: 'QuoteTraveler',
        timestamps: true,
        underscored: true,
      },
    );

    return QuoteTraveler;
  }
}
