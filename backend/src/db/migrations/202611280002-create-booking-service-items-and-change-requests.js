/**
 * Migration: Create booking_service_items and booking_change_requests (Phase B7.1).
 */
import { tableExists } from '../migration-helpers.js';

export async function up(queryInterface, Sequelize) {
  const bookingsExist = await tableExists(queryInterface, 'bookings');
  if (!bookingsExist) {
    throw new Error('Cannot run 202611280002: prerequisite table "bookings" is missing.');
  }

  const hasServiceItems = await tableExists(queryInterface, 'booking_service_items');
  if (!hasServiceItems) {
    await queryInterface.createTable('booking_service_items', {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false,
      },
      booking_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'bookings', key: 'id' },
        onDelete: 'CASCADE',
        onUpdate: 'CASCADE',
      },
      quote_request_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'quote_requests', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      quotation_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'quotations', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      partner_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'agency_profiles', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      quote_request_service_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'quote_request_services', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      service_type: {
        type: Sequelize.STRING(64),
        allowNull: false,
      },
      service_status: {
        type: Sequelize.ENUM(
          'pending_confirmation',
          'confirmed',
          'rejected',
          'modification_requested',
          'cancellation_requested',
          'cancelled',
          'completed',
        ),
        allowNull: false,
        defaultValue: 'pending_confirmation',
      },
      destination_city: {
        type: Sequelize.STRING(150),
        allowNull: true,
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
      passenger_count: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
      },
      allocated_amount: {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: true,
      },
      currency: {
        type: Sequelize.CHAR(3),
        allowNull: false,
        defaultValue: 'USD',
      },
      service_snapshot: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      partner_notes: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      rejection_reason: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      confirmed_at: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      cancelled_at: {
        type: Sequelize.DATE,
        allowNull: true,
      },
      completed_at: {
        type: Sequelize.DATE,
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
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.addIndex(
      'booking_service_items',
      ['booking_id', 'quote_request_service_id'],
      {
        name: 'uq_bsi_booking_service',
        unique: true,
      },
    );
    await queryInterface.addIndex('booking_service_items', ['booking_id', 'service_status'], {
      name: 'idx_bsi_booking_status',
    });
    await queryInterface.addIndex('booking_service_items', ['partner_id', 'service_status'], {
      name: 'idx_bsi_partner_status',
    });
  }

  const hasChangeRequests = await tableExists(queryInterface, 'booking_change_requests');
  if (!hasChangeRequests) {
    await queryInterface.createTable('booking_change_requests', {
      id: {
        type: Sequelize.INTEGER.UNSIGNED,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false,
      },
      booking_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: false,
        references: { model: 'bookings', key: 'id' },
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      },
      booking_service_item_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'booking_service_items', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      request_type: {
        type: Sequelize.ENUM('modification', 'cancellation'),
        allowNull: false,
      },
      status: {
        type: Sequelize.ENUM('pending', 'approved', 'declined', 'withdrawn'),
        allowNull: false,
        defaultValue: 'pending',
      },
      requested_by_user_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      reason: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      requested_changes: {
        type: Sequelize.JSON,
        allowNull: true,
      },
      responded_by_user_id: {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
        onUpdate: 'CASCADE',
      },
      response_notes: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      responded_at: {
        type: Sequelize.DATE,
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
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.addIndex('booking_change_requests', ['booking_id', 'status'], {
      name: 'idx_bcr_booking_status',
    });
    await queryInterface.addIndex('booking_change_requests', ['booking_service_item_id'], {
      name: 'idx_bcr_service_item',
    });
  }
}

export async function down(queryInterface) {
  if (await tableExists(queryInterface, 'booking_change_requests')) {
    await queryInterface.dropTable('booking_change_requests');
  }
  if (await tableExists(queryInterface, 'booking_service_items')) {
    await queryInterface.dropTable('booking_service_items');
  }
}
