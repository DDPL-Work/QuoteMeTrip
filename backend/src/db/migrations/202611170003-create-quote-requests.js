/**
/**
 * Migration: Create quote_requests table (Phase 2).
 *
 * Implements production-safe central quote request persistence for
 * single-service and multi-service quote requests with unique QMT reference,
 * guest/authenticated traveller support, and idempotency protection.
 */
import {
  tableExists,
  validateExistingColumns,
  ensureIndex,
} from '../migration-helpers.js';

const TABLE_NAME = 'quote_requests';

export async function up(queryInterface, Sequelize) {
  const exists = await tableExists(queryInterface, TABLE_NAME);

  if (!exists) {
    await queryInterface.createTable(TABLE_NAME, {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      reference_no: {
        type: Sequelize.STRING(50),
        allowNull: false,
        unique: true,
      },
      traveller_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      title: {
        type: Sequelize.STRING(255),
        allowNull: true,
      },
      status: {
        type: Sequelize.ENUM(
          'draft',
          'submitted',
          'matching',
          'quoted',
          'accepted',
          'cancelled',
          'completed',
        ),
        allowNull: false,
        defaultValue: 'submitted',
      },
      overall_start_date: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      overall_end_date: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      total_days: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
      },
      adults_count: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 1,
      },
      children_count: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
      },
      children_ages: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      preferred_currency: {
        type: Sequelize.STRING(10),
        allowNull: false,
        defaultValue: 'EUR',
      },
      estimated_budget: {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: true,
      },
      budget_currency: {
        type: Sequelize.STRING(10),
        allowNull: true,
        defaultValue: 'EUR',
      },
      special_requirements: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      contact_name: {
        type: Sequelize.STRING(150),
        allowNull: true,
      },
      contact_email: {
        type: Sequelize.STRING(150),
        allowNull: true,
      },
      contact_phone: {
        type: Sequelize.STRING(50),
        allowNull: true,
      },
      idempotency_key: {
        type: Sequelize.STRING(100),
        allowNull: true,
        unique: true,
      },
      travel_request_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'travel_requests', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      metadata: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP'),
      },
      deleted_at: {
        type: Sequelize.DATE,
        allowNull: true,
      },
    });
  } else {
    await validateExistingColumns(queryInterface, TABLE_NAME, {
      id: { allowNull: false },
      reference_no: { allowNull: false },
      status: { allowNull: false },
      created_at: { allowNull: false },
    });
  }

  // Ensure indices
  await ensureIndex(queryInterface, TABLE_NAME, {
    name: 'idx_quote_requests_reference_no',
    fields: ['reference_no'],
    unique: true,
  });

  await ensureIndex(queryInterface, TABLE_NAME, {
    name: 'idx_quote_requests_traveller_id',
    fields: ['traveller_id'],
  });

  await ensureIndex(queryInterface, TABLE_NAME, {
    name: 'idx_quote_requests_status',
    fields: ['status'],
  });

  await ensureIndex(queryInterface, TABLE_NAME, {
    name: 'idx_quote_requests_idempotency_key',
    fields: ['idempotency_key'],
    unique: true,
  });

  await ensureIndex(queryInterface, TABLE_NAME, {
    name: 'idx_quote_requests_travel_request_id',
    fields: ['travel_request_id'],
  });

  // Make travel_requests.route_id nullable to support route-free standalone service bookings
  if (await tableExists(queryInterface, 'travel_requests')) {
    await queryInterface.changeColumn('travel_requests', 'route_id', {
      type: Sequelize.INTEGER.UNSIGNED,
      allowNull: true,
      references: { model: 'routes', key: 'id' },
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
    });
  }
}

export async function down(queryInterface) {
  const exists = await tableExists(queryInterface, TABLE_NAME);
  if (exists) {
    await queryInterface.dropTable(TABLE_NAME);
  }
}
