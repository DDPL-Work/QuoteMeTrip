/**
 * Migration: Create bookings and booking_status_histories tables (Phase 4).
 */
import { tableExists, validateExistingColumns, ensureIndex } from '../migration-helpers.js';

export async function up(queryInterface, Sequelize) {
  const DataTypes = Sequelize.DataTypes || Sequelize;

  if (!(await tableExists(queryInterface, 'quotations'))) {
    throw new Error('Cannot run 202611180001: prerequisite table "quotations" is missing.');
  }
  if (!(await tableExists(queryInterface, 'agency_profiles'))) {
    throw new Error('Cannot run 202611180001: prerequisite table "agency_profiles" is missing.');
  }
  if (!(await tableExists(queryInterface, 'users'))) {
    throw new Error('Cannot run 202611180001: prerequisite table "users" is missing.');
  }

  // 1. Create bookings table
  if (!(await tableExists(queryInterface, 'bookings'))) {
    await queryInterface.createTable('bookings', {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
      allowNull: false,
    },
    booking_reference: {
      type: DataTypes.STRING(40),
      allowNull: false,
      unique: true,
    },
    quote_request_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      references: {
        model: 'quote_requests',
        key: 'id',
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
    },
    travel_request_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      references: {
        model: 'travel_requests',
        key: 'id',
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
    },
    quotation_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      unique: true,
      references: {
        model: 'quotations',
        key: 'id',
      },
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
    },
    partner_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: {
        model: 'agency_profiles',
        key: 'id',
      },
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
    },
    customer_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: {
        model: 'users',
        key: 'id',
      },
      onDelete: 'RESTRICT',
      onUpdate: 'CASCADE',
    },
    status: {
      type: DataTypes.ENUM(
        'pending_partner_confirmation',
        'confirmed',
        'rejected',
        'completed',
        'cancelled'
      ),
      allowNull: false,
      defaultValue: 'pending_partner_confirmation',
    },
    total_amount: {
      type: DataTypes.DECIMAL(12, 2),
      allowNull: false,
      defaultValue: 0.00,
    },
    currency: {
      type: DataTypes.CHAR(3),
      allowNull: false,
      defaultValue: 'USD',
    },
    quotation_version: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      defaultValue: 1,
    },
    package_type: {
      type: DataTypes.STRING(80),
      allowNull: true,
    },
    services_summary: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    destinations_summary: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    travel_start_date: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    travel_end_date: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    agreed_conditions: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    cancellation_policy: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    rejection_reason: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    initiated_by_user_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
      references: {
        model: 'users',
        key: 'id',
      },
      onDelete: 'SET NULL',
      onUpdate: 'CASCADE',
    },
    partner_confirmed_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    completed_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    cancelled_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
    },
    updated_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      },
    });
  } else {
    await validateExistingColumns(queryInterface, 'bookings', {
      id: { allowNull: false },
      booking_reference: { allowNull: false },
      quotation_id: { allowNull: false },
      partner_id: { allowNull: false },
      customer_id: { allowNull: false },
      status: { allowNull: false },
    });
  }

  await ensureIndex(queryInterface, 'bookings', { fields: ['partner_id'], name: 'idx_bookings_partner_id' });
  await ensureIndex(queryInterface, 'bookings', { fields: ['customer_id'], name: 'idx_bookings_customer_id' });
  await ensureIndex(queryInterface, 'bookings', { fields: ['quote_request_id'], name: 'idx_bookings_quote_request_id' });
  await ensureIndex(queryInterface, 'bookings', { fields: ['travel_request_id'], name: 'idx_bookings_travel_request_id' });
  await ensureIndex(queryInterface, 'bookings', { fields: ['status'], name: 'idx_bookings_status' });
  await ensureIndex(queryInterface, 'bookings', { fields: ['created_at'], name: 'idx_bookings_created_at' });

  // 2. Create booking_status_histories table
  if (!(await tableExists(queryInterface, 'booking_status_histories'))) {
    await queryInterface.createTable('booking_status_histories', {
    id: {
      type: DataTypes.INTEGER.UNSIGNED,
      autoIncrement: true,
      primaryKey: true,
      allowNull: false,
    },
    booking_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: false,
      references: {
        model: 'bookings',
        key: 'id',
      },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    },
    from_status: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    to_status: {
      type: DataTypes.STRING(50),
      allowNull: false,
    },
    changed_by_user_id: {
      type: DataTypes.INTEGER.UNSIGNED,
      allowNull: true,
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
    metadata: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    created_at: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      },
    });
  } else {
    await validateExistingColumns(queryInterface, 'booking_status_histories', {
      id: { allowNull: false },
      booking_id: { allowNull: false },
      to_status: { allowNull: false },
    });
  }

  await ensureIndex(queryInterface, 'booking_status_histories', {
    fields: ['booking_id'],
    name: 'idx_bsh_booking_id',
  });
}

export async function down(queryInterface) {
  if (await tableExists(queryInterface, 'bookings')) {
    const [[{ cnt }]] = await queryInterface.sequelize.query('SELECT COUNT(*) AS cnt FROM `bookings`');
    if (Number(cnt) > 0) {
      throw new Error(`Cannot safely drop bookings: ${cnt} row(s) exist.`);
    }
  }
  if (await tableExists(queryInterface, 'booking_status_histories')) {
    await queryInterface.dropTable('booking_status_histories');
  }
  if (await tableExists(queryInterface, 'bookings')) {
    await queryInterface.dropTable('bookings');
  }
}
