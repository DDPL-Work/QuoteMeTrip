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

const CTA_ROUTE_MAP = {
  BLUE_CRUISE: '/book/blue-cruise',
  FULL_PACKAGE: '/book/full-turkey',
  HOTEL_ONLY: '/book/hotels',
  VEHICLE_DRIVER: '/book/vehicle-driver',
  GUIDE_ACTIVITIES: '/book/guide-activities',
  AIRPORT_TRANSFER: '/book/airport-transfer',
};

export async function up(queryInterface, Sequelize) {
  for (const [ctaCode, destinationUrl] of Object.entries(CTA_ROUTE_MAP)) {
    await queryInterface.bulkUpdate(
      'hero_cta_configs',
      { destination_url: destinationUrl },
      { cta_code: ctaCode },
    );
  }
}

export async function down(queryInterface, Sequelize) {
  const REVERT_MAP = {
    BLUE_CRUISE: '/travel-services/blue-cruise',
    FULL_PACKAGE: '/travel-services/full-package',
    HOTEL_ONLY: '/travel-services/hotel-only',
    VEHICLE_DRIVER: '/travel-services/vehicle-driver',
    GUIDE_ACTIVITIES: '/travel-services/guide-activities',
    AIRPORT_TRANSFER: '/travel-services/airport-transfer',
  };

  for (const [ctaCode, destinationUrl] of Object.entries(REVERT_MAP)) {
    await queryInterface.bulkUpdate(
      'hero_cta_configs',
      { destination_url: destinationUrl },
      { cta_code: ctaCode },
    );
  }
}
