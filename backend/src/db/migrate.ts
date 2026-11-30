import path from 'node:path';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { appVersion } from '@/lib/app-version';
import { backupBeforeMigrations } from '@/lib/school-server/backup-scheduler';

// Deliberately reads DATABASE_URL directly instead of the validated env module:
// applying migrations must not depend on MinIO or LiveKit being configured.
const databaseUrl = process.env.DATABASE_URL;

// In the production image the migrations sit next to the app (see Dockerfile),
// which is why this defaults to ./migrations rather than src/db/migrations.
const migrationsFolder = process.env.MIGRATIONS_DIR ?? path.resolve(process.cwd(), 'migrations');

async function main(): Promise<void> {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run migrations');
  }

  // On a school's server, an update's migrations wait for a backup (ADR-015
  // D9). Read here from the environment, like DATABASE_URL above.
  if (process.env.DEPLOYMENT_MODE === 'school' && process.env.BACKUP_DIR) {
    await backupBeforeMigrations(
      {
        databaseUrl,
        backupDir: process.env.BACKUP_DIR,
        filesDir: process.env.STORAGE_DIR || undefined,
        pgBinDir: process.env.PG_BIN_DIR || undefined,
      },
      migrationsFolder,
      appVersion(),
    );
  }

  const client = postgres(databaseUrl, { max: 1, onnotice: () => {} });

  try {
    await migrate(drizzle(client), { migrationsFolder });
    console.log(`✓ Migrations applied from ${migrationsFolder}`);
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('✗ Migration failed:', error);
  process.exit(1);
});
