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
  const [[{ nullCount }]] = await queryInterface.sequelize.query(
    'SELECT COUNT(*) AS nullCount FROM `quotations` WHERE `travel_request_id` IS NULL',
  );
  if (Number(nullCount) > 0) {
    throw new Error(
      `Cannot safely revert 202611170007: ${nullCount} quotation(s) have NULL travel_request_id. Restore from backup or clean up standalone quotations first.`,
    );
  }

  const [[{ narrowedQuotationCount }]] = await queryInterface.sequelize.query(
    "SELECT COUNT(*) AS narrowedQuotationCount FROM `quotations` WHERE `quotation_type` IN ('blue_cruise', 'package', 'custom', 'itemized')",
  );
  if (Number(narrowedQuotationCount) > 0) {
    throw new Error(
      `Cannot safely revert 202611170007: ${narrowedQuotationCount} quotation(s) use B1/B3 quotation_type values that would be truncated.`,
    );
  }

  const [[{ narrowedItemCount }]] = await queryInterface.sequelize.query(
    "SELECT COUNT(*) AS narrowedItemCount FROM `quotation_items` WHERE `item_type` IN ('blue_cruise', 'full_package', 'airport_transfer', 'activity')",
  );
  if (Number(narrowedItemCount) > 0) {
    throw new Error(
      `Cannot safely revert 202611170007: ${narrowedItemCount} quotation_item(s) use item_type values that would be truncated.`,
    );
  }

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
