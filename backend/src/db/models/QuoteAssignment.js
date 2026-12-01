/**
 * QuoteAssignment Model (Phase 3).
 *
 * Persists partner assignments to quote requests with status tracking:
 * assigned -> accepted / declined / expired / quotation_submitted.
 */
import { DataTypes, Model } from 'sequelize';

export const QUOTE_ASSIGNMENT_STATUSES = [
  'assigned',
  'accepted',
  'declined',
  'expired',
  'quotation_submitted',
];

export class QuoteAssignment extends Model {
  static initModel(sequelize) {
    if (QuoteAssignment.sequelize === sequelize) {
      return QuoteAssignment;
    }

    QuoteAssignment.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
          allowNull: false,
        },
        quoteRequestId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'quote_request_id',
          references: {
            model: 'quote_requests',
            key: 'id',
          },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        travelRequestId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'travel_request_id',
          references: {
            model: 'travel_requests',
            key: 'id',
          },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        partnerId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          field: 'partner_id',
          references: {
            model: 'agency_profiles',
            key: 'id',
          },
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        status: {
          type: DataTypes.ENUM(...QUOTE_ASSIGNMENT_STATUSES),
          allowNull: false,
          defaultValue: 'assigned',
        },
        assignedBy: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'assigned_by',
          references: {
            model: 'users',
            key: 'id',
          },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        assignedAt: {
          type: DataTypes.DATE,
          allowNull: false,
          defaultValue: DataTypes.NOW,
          field: 'assigned_at',
        },
        respondedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'responded_at',
        },
        declineReason: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: 'decline_reason',
        },
        deadlineAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'deadline_at',
        },
        notes: {
          type: DataTypes.TEXT,
          allowNull: true,
        },
      },
      {
        sequelize,
        tableName: 'quote_assignments',
        modelName: 'QuoteAssignment',
        timestamps: true,
        underscored: true,
      },
    );

    return QuoteAssignment;
  }
}
