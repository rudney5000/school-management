import { readFile } from 'fs/promises';
import path from 'path';
import postgres from 'postgres';
import {
  createBackup,
  freeBytes,
  isBackupDue,
  listBackups,
  pruneBackups,
  type BackupInfo,
  type BackupReason,
  type BackupSettings,
} from './backups';

const HOUR_MS = 3_600_000;
/** After starting, so that a backup does not slow the server's first minute. */
const FIRST_CHECK_MS = 60_000;

/** Backs up a school's server every night, one backup at a time (ADR-015 D8). */
export class BackupScheduler {
  private running: Promise<BackupInfo> | null = null;
  private lastError: string | null = null;
  private timers: NodeJS.Timeout[] = [];

  constructor(
    private readonly settings: BackupSettings,
    private readonly appVersion: string,
    private readonly now: () => Date = () => new Date(),
  ) {}

  start(): void {
    this.timers.push(setTimeout(() => void this.tick(), FIRST_CHECK_MS).unref());
    this.timers.push(setInterval(() => void this.tick(), HOUR_MS).unref());
  }

  stop(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }

  /** Backs up when one is due; a failure is logged and tried again next hour. */
  async tick(): Promise<BackupInfo | null> {
    const [last] = await listBackups(this.settings.backupDir);
    if (!isBackupDue(this.now(), last ? new Date(last.createdAt) : null)) return null;
    try {
      return await this.run('nightly');
    } catch {
      return null;
    }
  }

  /** Backs up now; while one is under way, asking again waits for that one. */
  run(reason: BackupReason): Promise<BackupInfo> {
    if (this.running) return this.running;
    this.running = (async () => {
      try {
        const backup = await createBackup(this.settings, reason, this.appVersion, this.now());
        const removed = await pruneBackups(this.settings.backupDir, this.now());
        this.lastError = null;
        console.log(
          `✓ Backup ${backup.id} (${removed.length ? `${removed.length} old one(s) removed` : 'none removed'})`,
        );
        return backup;
      } catch (error) {
        this.lastError = error instanceof Error ? error.message : String(error);
        console.error(`✗ Backup failed: ${this.lastError}`);
        throw error;
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  /** For the server's control screen (ADR-015 D10). */
  async status() {
    const backups = await listBackups(this.settings.backupDir);
    return {
      running: this.running !== null,
      lastError: this.lastError,
      lastBackupAt: backups[0]?.createdAt ?? null,
      freeBytes: await freeBytes(this.settings.backupDir).catch(() => null),
      backups,
    };
  }
}

let current: BackupScheduler | null = null;

export function currentBackupScheduler(): BackupScheduler | null {
  return current;
}

export function setCurrentBackupScheduler(scheduler: BackupScheduler | null): void {
  current = scheduler;
}

/** Migrations not yet applied to the database: how many. */
async function pendingMigrations(databaseUrl: string, migrationsFolder: string): Promise<number> {
  const journal = JSON.parse(
    await readFile(path.join(migrationsFolder, 'meta', '_journal.json'), 'utf8'),
  ) as { entries: unknown[] };
  const client = postgres(databaseUrl, { max: 1, onnotice: () => {} });
  try {
    const [{ table }] = await client<{ table: string | null }[]>`
      SELECT to_regclass('drizzle.__drizzle_migrations')::text AS table`;
    // A database never migrated is empty: nothing to save.
    if (!table) return 0;
    const [{ applied }] = await client<{ applied: number }[]>`
      SELECT count(*)::int AS applied FROM drizzle.__drizzle_migrations`;
    return applied === 0 ? 0 : journal.entries.length - applied;
  } finally {
    await client.end();
  }
}

/**
 * Before migrations change the schema of a school's database (an update,
 * ADR-015 D9), a backup of what it holds. Without a backup, the migrations
 * do not run: a failed update could otherwise not be undone.
 */
export async function backupBeforeMigrations(
  settings: BackupSettings,
  migrationsFolder: string,
  appVersion: string,
): Promise<BackupInfo | null> {
  const pending = await pendingMigrations(settings.databaseUrl, migrationsFolder);
  if (pending <= 0) return null;
  const backup = await createBackup(settings, 'before-update', appVersion);
  console.log(`✓ Backup ${backup.id} before ${pending} migration(s)`);
  return backup;
}
