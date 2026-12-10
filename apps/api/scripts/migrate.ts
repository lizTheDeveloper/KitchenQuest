// Deploy step: npm run migrate -w @kitchenquest/api. Applies apps/api/migrations to DATABASE_URL (one process at a
// time: see migrate() in src/db/client.ts). The production image runs it before the server starts.
import { createDb, migrate } from '../src/db/client.js';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');

const { db, sql } = createDb(url, { max: 1 });
try {
  await migrate(db);
  console.log('migrations applied');
} finally {
  await sql.end({ timeout: 5 });
}
