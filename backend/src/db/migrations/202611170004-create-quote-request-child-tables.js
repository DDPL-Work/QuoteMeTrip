/**
 * Migration: Create quote request child tables (Phase 2).
 *
 * Implements:
 * 1. `quote_request_services`: individual service configurations (Blue Cruise, Hotel, Airport Transfer, etc.)
 * 2. `quote_destinations`: multi-destination sequence with city, country, Google place_id
 * 3. `quote_travelers`: adult and child traveller records with ages
 * 4. `quote_status_history`: lifecycle audit trail
 */
import {
  tableExists,
  ensureIndex,
} from '../migration-helpers.js';

export async function up(queryInterface, Sequelize) {
  // 1. quote_request_services
  const servicesExists = await tableExists(queryInterface, 'quote_request_services');
  if (!servicesExists) {
    await queryInterface.createTable('quote_request_services', {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      quote_request_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'quote_requests', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      service_type: {
        type: Sequelize.ENUM(
          'blue_cruise',
          'full_turkey_package',
          'hotel_reservation',
          'vehicle_with_driver',
          'guide_activities',
          'airport_transfer',
        ),
        allowNull: false,
      },
      service_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'travel_services', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      start_date: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      end_date: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      duration_days: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
      },
      service_data: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      special_requests: {
        type: Sequelize.TEXT,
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
    });

    await ensureIndex(queryInterface, 'quote_request_services', {
      name: 'idx_qrs_request_id',
      fields: ['quote_request_id'],
    });

    await ensureIndex(queryInterface, 'quote_request_services', {
      name: 'idx_qrs_service_type',
      fields: ['service_type'],
    });
  }

  // 2. quote_destinations
  const destExists = await tableExists(queryInterface, 'quote_destinations');
  if (!destExists) {
    await queryInterface.createTable('quote_destinations', {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      quote_request_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'quote_requests', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      country: {
        type: Sequelize.STRING(100),
        allowNull: false,
        defaultValue: 'Türkiye',
      },
      city: {
        type: Sequelize.STRING(150),
        allowNull: false,
      },
      place_id: {
        type: Sequelize.STRING(255),
        allowNull: true,
      },
      arrival_date: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      departure_date: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      order_index: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        defaultValue: 0,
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
    });

    await ensureIndex(queryInterface, 'quote_destinations', {
      name: 'idx_qd_request_id',
      fields: ['quote_request_id'],
    });
  }

  // 3. quote_travelers
  const travExists = await tableExists(queryInterface, 'quote_travelers');
  if (!travExists) {
    await queryInterface.createTable('quote_travelers', {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      quote_request_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'quote_requests', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      traveler_type: {
        type: Sequelize.ENUM('adult', 'child'),
        allowNull: false,
        defaultValue: 'adult',
      },
      age: {
        type: Sequelize.INTEGER.UNSIGNED,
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
    });

    await ensureIndex(queryInterface, 'quote_travelers', {
      name: 'idx_qt_request_id',
      fields: ['quote_request_id'],
    });
  }

  // 4. quote_status_history
  const histExists = await tableExists(queryInterface, 'quote_status_history');
  if (!histExists) {
    await queryInterface.createTable('quote_status_history', {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
      },
      quote_request_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'quote_requests', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      previous_status: {
        type: Sequelize.STRING(50),
        allowNull: true,
      },
      new_status: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },
      changed_by_user_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      reason: {
        type: Sequelize.STRING(255),
        allowNull: true,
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
    });

    await ensureIndex(queryInterface, 'quote_status_history', {
      name: 'idx_qsh_request_id',
      fields: ['quote_request_id'],
    });
  }
}

export async function down(queryInterface) {
  const tables = [
    'quote_status_history',
    'quote_travelers',
    'quote_destinations',
    'quote_request_services',
  ];
  for (const tbl of tables) {
    if (await tableExists(queryInterface, tbl)) {
      await queryInterface.dropTable(tbl);
    }
  }
}
