import { spawnSync } from 'child_process';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import postgres from 'postgres';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import {
  BackupScheduler,
  backupBeforeMigrations,
  setCurrentBackupScheduler,
} from '@/lib/school-server/backup-scheduler';
import {
  BackupError,
  backupsToDelete,
  createBackup,
  isBackupDue,
  listBackups,
  restoreBackup,
  type BackupInfo,
} from '@/lib/school-server/backups';
import { bearer } from '../setup/auth';
import { TEST_DATABASE_URL } from '../setup/database-url';
import { createTenant } from '../setup/factories';

/**
 * pg_dump from PG_BIN_DIR, or else from PATH, of the test server's version.
 * Without it, the real backups are skipped locally, never in CI.
 */
const pgBinDir = process.env.PG_BIN_DIR || undefined;
const pgDump = pgBinDir ? path.join(pgBinDir, 'pg_dump') : 'pg_dump';
const hasPgDump = spawnSync(pgDump, ['--version']).status === 0;

const director = () =>
  bearer({
    id: crypto.randomUUID(),
    role: 'director',
    schoolId: crypto.randomUUID(),
    subSchoolId: crypto.randomUUID(),
  });

const at = (iso: string) => new Date(iso);
const backup = (createdAt: string): BackupInfo => ({
  id: createdAt,
  createdAt,
  reason: 'nightly',
  appVersion: '0.1.0',
  databaseBytes: 1,
  filesBytes: 0,
  filesCopiedBytes: 0,
});

describe('when a backup is due (ADR-015 D8)', () => {
  it('at 2 a.m., or as soon as the PC is on when it was off then', () => {
    expect(isBackupDue(at('2026-12-01T10:00:00'), null)).toBe(true);
    // Last night's is done: nothing until tonight.
    expect(isBackupDue(at('2026-12-01T10:00:00'), at('2026-12-01T02:00:05'))).toBe(false);
    expect(isBackupDue(at('2026-12-01T23:59:00'), at('2026-12-01T02:00:05'))).toBe(false);
    expect(isBackupDue(at('2026-12-02T02:00:00'), at('2026-12-01T02:00:05'))).toBe(true);
    // Off last night: done when switched on this morning.
    expect(isBackupDue(at('2026-12-01T08:00:00'), at('2026-11-30T15:00:00'))).toBe(true);
    // Done yesterday evening: not again before 2 a.m.
    expect(isBackupDue(at('2026-12-01T01:00:00'), at('2026-11-30T21:00:00'))).toBe(false);
  });
});

describe('which backups are kept', () => {
  const now = at('2026-12-31T12:00:00Z');

  it('those of the last 7 days, then the newest of each of 4 weeks', () => {
    const daily = Array.from({ length: 40 }, (_, i) =>
      backup(new Date(now.getTime() - i * 86_400_000).toISOString()),
    );

    const removed = new Set(backupsToDelete(daily, now).map((b) => b.id));
    const kept = daily.filter((b) => !removed.has(b.id));

    // 7 days, plus one per week between 7 and 35 days old.
    const ages = kept.map((b) =>
      Math.round((now.getTime() - Date.parse(b.createdAt)) / 86_400_000),
    );
    expect(ages.slice(0, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(ages.slice(7).every((age) => age >= 7 && age < 35)).toBe(true);
    expect(ages.length).toBeGreaterThanOrEqual(11);
    expect(ages.length).toBeLessThanOrEqual(12);
    expect(ages.some((age) => age >= 35)).toBe(false);
  });

  it('always the 3 newest, even on a PC off for months', () => {
    const old = ['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04'].map((day) =>
      backup(`${day}T02:00:00.000Z`),
    );

    expect(backupsToDelete(old, now).map((b) => b.createdAt)).toEqual(['2026-06-01T02:00:00.000Z']);
  });
});

// pg_dump and pg_restore of the whole schema: seconds, not milliseconds.
describe.skipIf(!hasPgDump && !process.env.CI)(
  'backing up and restoring a school server',
  { timeout: 60_000 },
  () => {
    let root: string;
    let settings: { databaseUrl: string; backupDir: string; filesDir: string; pgBinDir?: string };

    beforeEach(async () => {
      root = await fs.mkdtemp(path.join(os.tmpdir(), 'ecolinga-backups-'));
      settings = {
        databaseUrl: TEST_DATABASE_URL,
        backupDir: path.join(root, 'backups'),
        filesDir: path.join(root, 'files'),
        pgBinDir,
      };
      await fs.mkdir(path.join(settings.filesDir, 'documents'), { recursive: true });
      await fs.writeFile(path.join(settings.filesDir, 'documents', 'bulletin.pdf'), 'PDF-1');
    });

    afterEach(async () => {
      setCurrentBackupScheduler(null);
      await fs.rm(root, { recursive: true, force: true });
    });

    it('restores what it saved into an empty database, files included', async () => {
      const tenant = await createTenant();
      const saved = await createBackup(settings, 'manual', '0.1.0');
      expect(saved).toMatchObject({ reason: 'manual', appVersion: '0.1.0', filesBytes: 5 });
      expect(saved.databaseBytes).toBeGreaterThan(0);

      const name = `restore_${crypto.randomUUID().replace(/-/g, '')}`;
      const admin = postgres(TEST_DATABASE_URL, { max: 1, onnotice: () => {} });
      await admin.unsafe(`CREATE DATABASE ${name}`);
      const target = new URL(TEST_DATABASE_URL);
      target.pathname = `/${name}`;
      const restoredFiles = path.join(root, 'restored-files');
      try {
        await restoreBackup(settings, saved.id, target.toString(), restoredFiles);

        const restored = postgres(target.toString(), { max: 1 });
        try {
          const rows = await restored`SELECT id FROM sub_schools WHERE id = ${tenant.subSchoolId}`;
          expect(rows).toHaveLength(1);
        } finally {
          await restored.end();
        }
        expect(
          await fs.readFile(path.join(restoredFiles, 'documents', 'bulletin.pdf'), 'utf8'),
        ).toBe('PDF-1');
      } finally {
        await admin.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
        await admin.end();
      }
    });

    it('copies only the files that changed since the last backup', async () => {
      const first = await createBackup(settings, 'nightly', '0.1.0', at('2026-12-01T02:00:00Z'));
      await fs.writeFile(path.join(settings.filesDir, 'documents', 'new.pdf'), 'PDF-22');

      const second = await createBackup(settings, 'nightly', '0.1.0', at('2026-12-02T02:00:00Z'));

      expect(first.filesCopiedBytes).toBe(5);
      expect(second).toMatchObject({ filesBytes: 11, filesCopiedBytes: 6 });
      const copyOf = (id: string) =>
        path.join(settings.backupDir, id, 'files', 'documents', 'bulletin.pdf');
      // The same file on disk, not a second copy.
      expect((await fs.stat(copyOf(second.id))).ino).toBe((await fs.stat(copyOf(first.id))).ino);
      expect((await listBackups(settings.backupDir)).map((b) => b.id)).toEqual([
        second.id,
        first.id,
      ]);
    });

    it('leaves nothing behind when pg_dump fails', async () => {
      const broken = { ...settings, pgBinDir: path.join(root, 'nowhere') };

      await expect(createBackup(broken, 'nightly', '0.1.0')).rejects.toBeInstanceOf(BackupError);

      expect(await fs.readdir(settings.backupDir)).toEqual([]);
    });

    it('backs up before migrations an update brings, and only then', async () => {
      const migrations = path.resolve('src/db/migrations');
      expect(await backupBeforeMigrations(settings, migrations, '0.1.0')).toBeNull();

      // An update: one migration more than the database has.
      const update = path.join(root, 'migrations');
      await fs.mkdir(path.join(update, 'meta'), { recursive: true });
      const journal = JSON.parse(
        await fs.readFile(path.join(migrations, 'meta', '_journal.json'), 'utf8'),
      ) as { entries: unknown[] };
      journal.entries.push({ idx: journal.entries.length, tag: '9999_next' });
      await fs.writeFile(path.join(update, 'meta', '_journal.json'), JSON.stringify(journal));

      const made = await backupBeforeMigrations(settings, update, '0.2.0');

      expect(made).toMatchObject({ reason: 'before-update', appVersion: '0.2.0' });
    });

    it('answers the control screen, and backs up when asked, one at a time', async () => {
      const scheduler = new BackupScheduler(settings, '0.1.0');
      setCurrentBackupScheduler(scheduler);
      const app = createApp();

      const [a, b] = [scheduler.run('manual'), scheduler.run('manual')];
      expect(a).toBe(b);
      await a;

      const made = await request(app)
        .post('/api/backups')
        .set('Authorization', director())
        .expect(201);
      expect(made.body.data.reason).toBe('manual');
      const status = await request(app)
        .get('/api/backups')
        .set('Authorization', director())
        .expect(200);
      expect(status.body.data).toMatchObject({ enabled: true, running: false, lastError: null });
      expect(status.body.data.backups).toHaveLength(2);
      expect(status.body.data.freeBytes).toBeGreaterThan(0);
    });
  },
);

describe('in the cloud', () => {
  it('has no backups to show nor to make', async () => {
    const app = createApp();

    const status = await request(app)
      .get('/api/backups')
      .set('Authorization', director())
      .expect(200);
    expect(status.body.data).toEqual({ enabled: false });
    await request(app).post('/api/backups').set('Authorization', director()).expect(409);
  });

  it('keeps them from those who do not run the school', async () => {
    const teacher = bearer({
      id: crypto.randomUUID(),
      role: 'teacher',
      schoolId: crypto.randomUUID(),
      subSchoolId: crypto.randomUUID(),
    });

    await request(createApp()).get('/api/backups').set('Authorization', teacher).expect(403);
  });
});
