/**
 * Migration: Create quote_assignment_services and quotation_service_scopes (Phase B1).
 *
 * Enables service-level partner assignment scoping and explicit service coverage
 * tracking for individual and consolidated quotations.
 */
import { tableExists, ensureIndex } from '../migration-helpers.js';

export async function up(queryInterface, Sequelize) {
  const DataTypes = Sequelize.DataTypes || Sequelize;

  if (!(await tableExists(queryInterface, 'quote_assignment_services'))) {
    await queryInterface.createTable('quote_assignment_services', {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false,
      },
      quote_assignment_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'quote_assignments', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      quote_request_service_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'quote_request_services', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'),
      },
    });

    await ensureIndex(queryInterface, 'quote_assignment_services', {
      name: 'uq_qas_assignment_service',
      unique: true,
      fields: ['quote_assignment_id', 'quote_request_service_id'],
    });
    await ensureIndex(queryInterface, 'quote_assignment_services', {
      name: 'idx_qas_service_id',
      fields: ['quote_request_service_id'],
    });
  }

  if (!(await tableExists(queryInterface, 'quotation_service_scopes'))) {
    await queryInterface.createTable('quotation_service_scopes', {
      id: {
        type: DataTypes.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false,
      },
      quotation_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'quotations', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      quote_request_service_id: {
        type: DataTypes.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'quote_request_services', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'),
      },
    });

    await ensureIndex(queryInterface, 'quotation_service_scopes', {
      name: 'uq_qss_quotation_service',
      unique: true,
      fields: ['quotation_id', 'quote_request_service_id'],
    });
    await ensureIndex(queryInterface, 'quotation_service_scopes', {
      name: 'idx_qss_service_id',
      fields: ['quote_request_service_id'],
    });
  }
}

export async function down(queryInterface) {
  if (await tableExists(queryInterface, 'quotation_service_scopes')) {
    await queryInterface.dropTable('quotation_service_scopes');
  }
  if (await tableExists(queryInterface, 'quote_assignment_services')) {
    await queryInterface.dropTable('quote_assignment_services');
  }
}
