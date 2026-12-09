/**
 * Migration: Update default hero_cta_configs destination_url to full-page booking routes
 *
 * Maps hero CTA buttons directly to the dedicated full-page booking experiences:
 * - BLUE_CRUISE -> /book/blue-cruise
 * - FULL_PACKAGE -> /book/full-turkey
 * - HOTEL_ONLY -> /book/hotels
 * - VEHICLE_DRIVER -> /book/vehicle-driver
 * - GUIDE_ACTIVITIES -> /book/guide-activities
 * - AIRPORT_TRANSFER -> /book/airport-transfer
 */

import { tableExists } from '../migration-helpers.js';

const CTA_ROUTE_MAP = {
  BLUE_CRUISE: { from: '/travel-services/blue-cruise', to: '/book/blue-cruise' },
  FULL_PACKAGE: { from: '/travel-services/full-package', to: '/book/full-turkey' },
  HOTEL_ONLY: { from: '/travel-services/hotel-only', to: '/book/hotels' },
  VEHICLE_DRIVER: { from: '/travel-services/vehicle-driver', to: '/book/vehicle-driver' },
  GUIDE_ACTIVITIES: { from: '/travel-services/guide-activities', to: '/book/guide-activities' },
  AIRPORT_TRANSFER: { from: '/travel-services/airport-transfer', to: '/book/airport-transfer' },
};

export async function up(queryInterface) {
  if (!(await tableExists(queryInterface, 'hero_cta_configs'))) {
    throw new Error('Cannot run 202611230001: prerequisite table "hero_cta_configs" is missing.');
  }
  for (const [ctaCode, routes] of Object.entries(CTA_ROUTE_MAP)) {
    await queryInterface.bulkUpdate(
      'hero_cta_configs',
      { destination_url: routes.to },
      { cta_code: ctaCode, destination_url: routes.from },
    );
  }
}

export async function down(queryInterface) {
  if (!(await tableExists(queryInterface, 'hero_cta_configs'))) {
    return;
  }
  for (const [ctaCode, routes] of Object.entries(CTA_ROUTE_MAP)) {
    await queryInterface.bulkUpdate(
      'hero_cta_configs',
      { destination_url: routes.from },
      { cta_code: ctaCode, destination_url: routes.to },
    );
  }
}
