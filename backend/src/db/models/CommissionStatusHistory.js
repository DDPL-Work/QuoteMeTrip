/**
 * CommissionStatusHistory Model (Phase 4).
 *
 * Audit logs of commission status, rate, or amount adjustments.
 */
import { DataTypes, Model } from 'sequelize';

export class CommissionStatusHistory extends Model {
  static initModel(sequelize) {
    if (CommissionStatusHistory.sequelize === sequelize) {
      return CommissionStatusHistory;
    }

    CommissionStatusHistory.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false,
        },
        commissionId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'commission_id',
          references: { model: 'commissions', key: 'id' },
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
        changedByUserId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'changed_by_user_id',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        amountChange: {
          type: DataTypes.DECIMAL(10, 2),
          allowNull: true,
          field: 'amount_change',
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
        tableName: 'commission_status_histories',
        modelName: 'CommissionStatusHistory',
        timestamps: false,
        underscored: true,
      },
    );

    return CommissionStatusHistory;
  }
}
