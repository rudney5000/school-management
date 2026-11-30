import { env } from '@/config/env';
import { appVersion } from '@/lib/app-version';
import type { BackupSettings } from './backups';
import { BackupScheduler, setCurrentBackupScheduler } from './backup-scheduler';

/** On a school's server with BACKUP_DIR set, how to back it up; otherwise null. */
export function schoolBackupSettings(): BackupSettings | null {
  if (env.DEPLOYMENT_MODE !== 'school' || !env.BACKUP_DIR) return null;
  return {
    databaseUrl: env.DATABASE_URL,
    backupDir: env.BACKUP_DIR,
    filesDir: env.STORAGE_DRIVER === 'disk' ? env.STORAGE_DIR : undefined,
    pgBinDir: env.PG_BIN_DIR,
  };
}

/**
 * Starts the nightly backups of a school's server (ADR-015 D8). Does nothing
 * in the cloud. Never stops the API from starting.
 */
export function startSchoolBackups(): BackupScheduler | null {
  if (env.DEPLOYMENT_MODE !== 'school') return null;
  const settings = schoolBackupSettings();
  if (!settings) {
    console.warn('Backups not started: BACKUP_DIR is not set');
    return null;
  }
  const scheduler = new BackupScheduler(settings, appVersion());
  setCurrentBackupScheduler(scheduler);
  scheduler.start();
  console.log(`✓ Backups to ${settings.backupDir} started`);
  return scheduler;
}
