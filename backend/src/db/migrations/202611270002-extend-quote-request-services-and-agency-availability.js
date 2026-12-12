/**
 * Migration: Extend quote_request_services and agency_profiles (Phase B1).
 *
 * 1. Adds queryable `destination_city` and `passenger_count` to `quote_request_services`.
 * 2. Adds `is_accepting_requests` (default TRUE) to `agency_profiles` so existing
 *    approved agencies remain eligible without disruption.
 */
import { tableExists, ensureIndex } from '../migration-helpers.js';

export async function up(queryInterface, Sequelize) {
  if (!(await tableExists(queryInterface, 'quote_request_services'))) {
    throw new Error('Cannot run 202611270002: prerequisite table "quote_request_services" is missing.');
  }
  {
    const qrsCols = await queryInterface.describeTable('quote_request_services');
    if (!qrsCols.destination_city) {
      await queryInterface.addColumn('quote_request_services', 'destination_city', {
        type: Sequelize.STRING(150),
        allowNull: true,
      });
    }
    if (!qrsCols.passenger_count) {
      await queryInterface.addColumn('quote_request_services', 'passenger_count', {
        type: Sequelize.INTEGER.UNSIGNED,
        allowNull: true,
      });
    }
    await ensureIndex(queryInterface, 'quote_request_services', {
      name: 'idx_qrs_destination_city',
      fields: ['destination_city'],
    });
  }

  if (!(await tableExists(queryInterface, 'agency_profiles'))) {
    throw new Error('Cannot run 202611270002: prerequisite table "agency_profiles" is missing.');
  }
  {
    const apCols = await queryInterface.describeTable('agency_profiles');
    if (!apCols.is_accepting_requests) {
      await queryInterface.addColumn('agency_profiles', 'is_accepting_requests', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      });
    }
    await ensureIndex(queryInterface, 'agency_profiles', {
      name: 'idx_agency_profiles_accepting',
      fields: ['is_accepting_requests'],
    });
  }
}

export async function down(queryInterface) {
  if (!(await tableExists(queryInterface, 'agency_profiles'))) {
    throw new Error('Cannot run 202611270002: prerequisite table "agency_profiles" is missing.');
  }
  {
    const apCols = await queryInterface.describeTable('agency_profiles');
    if (apCols.is_accepting_requests) {
      await queryInterface.removeColumn('agency_profiles', 'is_accepting_requests');
    }
  }

  if (await tableExists(queryInterface, 'quote_request_services')) {
    const qrsCols = await queryInterface.describeTable('quote_request_services');
    if (qrsCols.passenger_count) {
      await queryInterface.removeColumn('quote_request_services', 'passenger_count');
    }
    if (qrsCols.destination_city) {
      await queryInterface.removeColumn('quote_request_services', 'destination_city');
    }
  }
}
