/**
 * Run seeders (idempotent): `npm run db:seed --workspace=@troublefree/backend`
 */
import 'dotenv/config';
import { assertStagingDatabaseSafety } from '../src/config/staging-guard.js';
import { getSequelize, closeDatabase } from '../src/db/sequelize.js';
import { runSeeds } from '../src/db/runner.js';

assertStagingDatabaseSafety();

try {
  const sequelize = getSequelize();
  const done = await runSeeds(sequelize);
  console.log(done.length === 0 ? 'No seeders found.' : `Seeded: ${done.join(', ')}`);
} finally {
  await closeDatabase();
}
