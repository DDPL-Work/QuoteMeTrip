/**
 * QuotationStatusHistory Model (Phase 3).
 *
 * Records user-attributed status transitions across the quotation lifecycle.
 */
import { DataTypes, Model } from 'sequelize';

export class QuotationStatusHistory extends Model {
  static initModel(sequelize) {
    if (QuotationStatusHistory.sequelize === sequelize) {
      return QuotationStatusHistory;
    }

    QuotationStatusHistory.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false,
        },
        quotationId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'quotation_id',
          references: {
            model: 'quotations',
            key: 'id',
          },
          onDelete: 'CASCADE',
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
        changedBy: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'changed_by',
          references: {
            model: 'users',
            key: 'id',
          },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        reason: {
          type: DataTypes.TEXT,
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
        tableName: 'quotation_status_histories',
        modelName: 'QuotationStatusHistory',
        timestamps: false,
        underscored: true,
      },
    );

    return QuotationStatusHistory;
  }
}
