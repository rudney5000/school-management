import 'dotenv/config';
import { createApp } from './app';
import { env } from './config/env';
import { db } from './db';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { createServer } from 'node:http';
import { initSocketServer } from '@/socket/socket';
import path from 'node:path';
import { startDocumentWorker } from '@/modules/documents/documents.module';
import { installBaseTemplates } from '@/modules/documents/starters/install-base-templates';
import { startSchoolSync } from '@/lib/school-server/start-sync';
import { backupBeforeMigrations } from '@/lib/school-server/backup-scheduler';
import { appVersion } from '@/lib/app-version';
import { schoolBackupSettings, startSchoolBackups } from '@/lib/school-server/start-backups';

async function bootstrap(): Promise<void> {
  if (env.NODE_ENV === 'production') {
    const migrationsFolder = path.join(process.cwd(), 'migrations');
    // On a school's server, an update's migrations wait for a backup (ADR-015 D9).
    const backups = schoolBackupSettings();
    if (backups) await backupBeforeMigrations(backups, migrationsFolder, appVersion());
    console.log('Running migrations...');
    await migrate(db, { migrationsFolder });
    console.log('✓ Migrations done');
  }

  await db.execute(sql`SELECT 1`);
  console.log('✓ Database connected');

  // A failure here must not stop the server: the rest of the app works without templates.
  // A school's server installs none: its templates come from the cloud, with the
  // same ids, so that what it issues is understood there (ADR-011).
  try {
    const { installed, upgraded, retired } =
      env.DEPLOYMENT_MODE === 'school'
        ? { installed: 0, upgraded: 0, retired: 0 }
        : await installBaseTemplates();
    if (installed) console.log(`✓ ${installed} base document template(s) installed`);
    if (upgraded) console.log(`✓ ${upgraded} base document template(s) updated`);
    if (retired) console.log(`✓ ${retired} duplicate document template(s) archived`);
  } catch (error) {
    console.warn(
      'Base document templates not installed:',
      error instanceof Error ? error.message : error,
    );
  }

  const app = createApp();
  const httpServer = createServer(app);

  initSocketServer(httpServer);
  // A process killed mid-action rolls back its row, which stays pending: no shutdown hook needed.
  startDocumentWorker();
  // On a school's server: send its changes to the cloud (ADR-012).
  await startSchoolSync();
  // On a school's server: back it up every night (ADR-015 D8).
  startSchoolBackups();
  const port = process.env.PORT || env.PORT_BACKEND;

  httpServer.listen(port, () => {
    console.log(`✓ Server running on port ${port}`);
    console.log(`  Health  → http://localhost:${port}/health`);
    console.log(`  API     → http://localhost:${port}/api`);
    console.log(`  Env     → ${env.NODE_ENV}`);
  });
}

bootstrap().catch((err) => {
  console.error('✗ Failed to start server:', err);
  process.exit(1);
});
