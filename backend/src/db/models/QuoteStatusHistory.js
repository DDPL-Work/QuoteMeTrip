/**
 * QuoteStatusHistory Model (Phase 2).
 *
 * Persists status lifecycle events and audit trail for quote requests.
 */
import { DataTypes, Model } from 'sequelize';

export class QuoteStatusHistory extends Model {
  static initModel(sequelize) {
    if (QuoteStatusHistory.sequelize === sequelize) {
      return QuoteStatusHistory;
    }

    QuoteStatusHistory.init(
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
        previousStatus: {
          type: DataTypes.STRING(50),
          allowNull: true,
          field: 'previous_status',
        },
        newStatus: {
          type: DataTypes.STRING(50),
          allowNull: false,
          field: 'new_status',
        },
        changedByUserId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'changed_by_user_id',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        reason: {
          type: DataTypes.STRING(255),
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
        tableName: 'quote_status_history',
        modelName: 'QuoteStatusHistory',
        timestamps: false,
        underscored: true,
      },
    );

    return QuoteStatusHistory;
  }
}
