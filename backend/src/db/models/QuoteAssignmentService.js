/**
 * QuoteAssignmentService Model (Phase B1).
 *
 * Scopes a partner QuoteAssignment to specific QuoteRequestService rows
 * within a centralized multi-service QuoteRequest.
 */
import { DataTypes, Model } from 'sequelize';

export class QuoteAssignmentService extends Model {
  static initModel(sequelize) {
    if (QuoteAssignmentService.sequelize === sequelize) {
      return QuoteAssignmentService;
    }

    QuoteAssignmentService.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false,
        },
        quoteAssignmentId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'quote_assignment_id',
          references: { model: 'quote_assignments', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        quoteRequestServiceId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'quote_request_service_id',
          references: { model: 'quote_request_services', key: 'id' },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
      },
      {
        sequelize,
        tableName: 'quote_assignment_services',
        modelName: 'QuoteAssignmentService',
        timestamps: true,
        underscored: true,
        indexes: [
          {
            unique: true,
            name: 'uq_qas_assignment_service',
            fields: ['quote_assignment_id', 'quote_request_service_id'],
          },
          {
            name: 'idx_qas_service_id',
            fields: ['quote_request_service_id'],
          },
        ],
      },
    );

    return QuoteAssignmentService;
  }
}
