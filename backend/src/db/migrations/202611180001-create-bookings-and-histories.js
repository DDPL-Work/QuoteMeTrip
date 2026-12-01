/**
 * Migration: Create bookings and booking_status_histories tables (Phase 4).
 */
export async function up(queryInterface, Sequelize) {
  const DataTypes = Sequelize.DataTypes || Sequelize;

  // 1. Create bookings table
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

  await queryInterface.addIndex('bookings', ['partner_id'], { name: 'idx_bookings_partner_id' });
  await queryInterface.addIndex('bookings', ['customer_id'], { name: 'idx_bookings_customer_id' });
  await queryInterface.addIndex('bookings', ['quote_request_id'], { name: 'idx_bookings_quote_request_id' });
  await queryInterface.addIndex('bookings', ['travel_request_id'], { name: 'idx_bookings_travel_request_id' });
  await queryInterface.addIndex('bookings', ['status'], { name: 'idx_bookings_status' });
  await queryInterface.addIndex('bookings', ['created_at'], { name: 'idx_bookings_created_at' });

  // 2. Create booking_status_histories table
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

  await queryInterface.addIndex('booking_status_histories', ['booking_id'], {
    name: 'idx_bsh_booking_id',
  });
}

export async function down(queryInterface) {
  await queryInterface.dropTable('booking_status_histories');
  await queryInterface.dropTable('bookings');
}
