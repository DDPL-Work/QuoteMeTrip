import { Sequelize } from 'sequelize';
import { assertStagingDatabaseSafety } from '../src/config/staging-guard.js';

assertStagingDatabaseSafety();

async function updateDb(dbName) {
  const sequelize = new Sequelize(dbName, process.env.DB_USER || 'root', process.env.DB_PASSWORD || 'root', {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3307,
    dialect: 'mysql',
    logging: false,
  });

  try {
    console.log(`Updating ${dbName}...`);
    await sequelize.query('ALTER TABLE `quotations` MODIFY COLUMN `travel_request_id` INT UNSIGNED NULL;');
    await sequelize.query(`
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
    await sequelize.query(`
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
    console.log(`Successfully updated ${dbName}`);
  } catch (err) {
    console.warn(`Could not update ${dbName}: ${err.message}`);
  } finally {
    await sequelize.close();
  }
}

async function main() {
  await updateDb(process.env.DB_NAME || 'troublefree_holiday');
  await updateDb(process.env.DB_TEST_NAME || 'troublefree_holiday_test');
}

main();
