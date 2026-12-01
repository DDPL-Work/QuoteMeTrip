import { Sequelize } from 'sequelize';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertStagingDatabaseSafety } from '../src/config/staging-guard.js';

assertStagingDatabaseSafety();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, '../src/db/migrations');

async function syncAllMigrations(dbName) {
  console.log(`\n========================================\nSyncing All Migrations to: ${dbName}\n========================================`);
  const sequelize = new Sequelize(dbName, process.env.DB_USER || 'root', process.env.DB_PASSWORD || 'root', {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT) || 3307,
    dialect: 'mysql',
    logging: false,
  });

  const queryInterface = sequelize.getQueryInterface();

  const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.js')).sort();

  for (const file of files) {
    try {
      const [meta] = await sequelize.query(
        'SELECT name FROM `SequelizeMeta` WHERE name = :name',
        { replacements: { name: file } }
      );
      if (meta && meta.length > 0) {
        continue;
      }

      console.log(`[APPLYING TO ${dbName}] ${file}...`);
      const migrationPath = path.join(migrationsDir, file);
      const migration = await import(`file://${migrationPath.replace(/\\/g, '/')}`);
      await migration.up(queryInterface, Sequelize);
      await sequelize.query(
        'INSERT INTO `SequelizeMeta` (name) VALUES (:name)',
        { replacements: { name: file } }
      );
      console.log(`[SUCCESS] ${file}`);
    } catch (err) {
      console.error(`[ERROR] Failed running ${file} on ${dbName}:`, err.message);
      throw err;
    }
  }

  await sequelize.close();
}

async function main() {
  try {
    await syncAllMigrations(process.env.DB_NAME || 'troublefree_holiday');
    await syncAllMigrations(process.env.DB_TEST_NAME || 'troublefree_holiday_test');
    console.log('\nAll migrations fully synchronized on dev and test databases!\n');
    process.exit(0);
  } catch (err) {
    console.error('Sync failed:', err);
    process.exit(1);
  }
}

main();
