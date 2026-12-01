/**
 * QuotationServiceScope Model (Phase B1).
 *
 * Maps a Quotation (individual or consolidated) to the specific
 * QuoteRequestService rows it covers.
 */
import { DataTypes, Model } from 'sequelize';

export class QuotationServiceScope extends Model {
  static initModel(sequelize) {
    if (QuotationServiceScope.sequelize === sequelize) {
      return QuotationServiceScope;
    }

    QuotationServiceScope.init(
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
          references: { model: 'quotations', key: 'id' },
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
        tableName: 'quotation_service_scopes',
        modelName: 'QuotationServiceScope',
        timestamps: true,
        underscored: true,
        indexes: [
          {
            unique: true,
            name: 'uq_qss_quotation_service',
            fields: ['quotation_id', 'quote_request_service_id'],
          },
          {
            name: 'idx_qss_service_id',
            fields: ['quote_request_service_id'],
          },
        ],
      },
    );

    return QuotationServiceScope;
  }
}
