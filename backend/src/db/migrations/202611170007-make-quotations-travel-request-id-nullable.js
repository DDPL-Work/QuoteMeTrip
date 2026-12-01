/**
 * Migration: Make travel_request_id nullable, extend quotation_type in quotations, and extend item_type in quotation_items (Phase 3).
 */
export async function up(queryInterface, Sequelize) {
  // 1. Make travel_request_id nullable
  await queryInterface.sequelize.query(`
    ALTER TABLE \`quotations\`
    MODIFY COLUMN \`travel_request_id\` INT UNSIGNED NULL;
  `);

  // 2. Extend quotation_type ENUM
  await queryInterface.sequelize.query(`
    ALTER TABLE \`quotations\`
    MODIFY COLUMN \`quotation_type\` ENUM(
      'blue_cruise',
      'full_package',
      'hotel_only',
      'vehicle_driver',
      'guide_activities',
      'package',
      'custom',
      'itemized'
    ) NOT NULL DEFAULT 'full_package';
  `);

  // 3. Extend quotation_items item_type ENUM
  await queryInterface.sequelize.query(`
    ALTER TABLE \`quotation_items\`
    MODIFY COLUMN \`item_type\` ENUM(
      'hotel',
      'vehicle',
      'driver',
      'guide',
      'blue_cruise',
      'full_package',
      'airport_transfer',
      'activity',
      'service',
      'other'
    ) NOT NULL DEFAULT 'other';
  `);
}

export async function down(queryInterface, Sequelize) {
  await queryInterface.sequelize.query(`
    ALTER TABLE \`quotation_items\`
    MODIFY COLUMN \`item_type\` ENUM(
      'hotel',
      'vehicle',
      'driver',
      'guide',
      'service',
      'other'
    ) NOT NULL DEFAULT 'other';
  `);

  await queryInterface.sequelize.query(`
    ALTER TABLE \`quotations\`
    MODIFY COLUMN \`quotation_type\` ENUM(
      'hotel_only',
      'vehicle_driver',
      'full_package'
    ) NOT NULL;
  `);

  await queryInterface.sequelize.query(`
    ALTER TABLE \`quotations\`
    MODIFY COLUMN \`travel_request_id\` INT UNSIGNED NOT NULL;
  `);
}
