/**
 * QuoteRequest Model (Phase 2).
 *
 * Persists centralized multi-service and single-service quote requests with
 * unique QMT references, customer contact details, and status tracking.
 */
import { DataTypes, Model } from 'sequelize';

export const QUOTE_REQUEST_STATUSES = [
  'draft',
  'submitted',
  'under_review',
  'partner_assigned',
  'waiting_for_offers',
  'offers_ready',
  'customer_selected',
  'booking_handoff',
  'closed',
  'cancelled',
  // Legacy Phase 2/3 statuses preserved for backward compatibility
  'matching',
  'quoted',
  'accepted',
  'completed',
];

export class QuoteRequest extends Model {
  static initModel(sequelize) {
    if (QuoteRequest.sequelize === sequelize) {
      return QuoteRequest;
    }

    QuoteRequest.init(
      {
        id: {
          type: DataTypes.INTEGER.UNSIGNED,
          autoIncrement: true,
          primaryKey: true,
        },
        referenceNo: {
          type: DataTypes.STRING(50),
          allowNull: false,
          unique: true,
          field: 'reference_no',
        },
        travellerId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'traveller_id',
          references: { model: 'users', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        title: {
          type: DataTypes.STRING(255),
          allowNull: true,
        },
        status: {
          type: DataTypes.ENUM(...QUOTE_REQUEST_STATUSES),
          allowNull: false,
          defaultValue: 'submitted',
        },
        overallStartDate: {
          type: DataTypes.DATEONLY,
          allowNull: true,
          field: 'overall_start_date',
        },
        overallEndDate: {
          type: DataTypes.DATEONLY,
          allowNull: true,
          field: 'overall_end_date',
        },
        totalDays: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'total_days',
        },
        adultsCount: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          defaultValue: 1,
          field: 'adults_count',
        },
        childrenCount: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: false,
          defaultValue: 0,
          field: 'children_count',
        },
        childrenAges: {
          type: DataTypes.JSON,
          allowNull: true,
          field: 'children_ages',
        },
        preferredCurrency: {
          type: DataTypes.STRING(10),
          allowNull: false,
          defaultValue: 'EUR',
          field: 'preferred_currency',
        },
        estimatedBudget: {
          type: DataTypes.DECIMAL(12, 2),
          allowNull: true,
          field: 'estimated_budget',
        },
        budgetCurrency: {
          type: DataTypes.STRING(10),
          allowNull: true,
          defaultValue: 'EUR',
          field: 'budget_currency',
        },
        specialRequirements: {
          type: DataTypes.TEXT,
          allowNull: true,
          field: 'special_requirements',
        },
        contactName: {
          type: DataTypes.STRING(150),
          allowNull: true,
          field: 'contact_name',
        },
        contactEmail: {
          type: DataTypes.STRING(150),
          allowNull: true,
          field: 'contact_email',
        },
        contactPhone: {
          type: DataTypes.STRING(50),
          allowNull: true,
          field: 'contact_phone',
        },
        idempotencyKey: {
          type: DataTypes.STRING(100),
          allowNull: true,
          unique: true,
          field: 'idempotency_key',
        },
        travelRequestId: {
          type: DataTypes.INTEGER.UNSIGNED,
          allowNull: true,
          field: 'travel_request_id',
          references: { model: 'travel_requests', key: 'id' },
          onDelete: 'SET NULL',
          onUpdate: 'CASCADE',
        },
        submittedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'submitted_at',
        },
        closedAt: {
          type: DataTypes.DATE,
          allowNull: true,
          field: 'closed_at',
        },
        metadata: {
          type: DataTypes.JSON,
          allowNull: true,
        },
      },
      {
        sequelize,
        tableName: 'quote_requests',
        modelName: 'QuoteRequest',
        paranoid: true,
        timestamps: true,
        underscored: true,
      },
    );

    return QuoteRequest;
  }
}
