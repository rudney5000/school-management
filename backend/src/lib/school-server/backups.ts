import { spawn } from 'child_process';
import { createReadStream, createWriteStream } from 'fs';
import fs from 'fs/promises';
import path from 'path';
import { pipeline } from 'stream/promises';

/**
 * Backups of a school's server (ADR-015 D8): its database and its files, in
 * one folder per backup under BACKUP_DIR:
 *
 *   20261130-020000-000-nightly/
 *     manifest.json     what, when, from which version
 *     database.dump     pg_dump's custom format, compressed
 *     files/            a copy of STORAGE_DIR
 *
 * A file unchanged since the previous backup is a hard link to its copy
 * there, so it takes no room twice. The server's token is never in a
 * backup: a replacement PC gets its own by activation (ADR-013 D4).
 */

export type BackupSettings = {
  databaseUrl: string;
  backupDir: string;
  /** STORAGE_DIR; unset, only the database is backed up. */
  filesDir?: string;
  /** Where pg_dump and pg_restore are; unset, they are looked up in PATH. */
  pgBinDir?: string;
};

export type BackupReason = 'nightly' | 'before-update' | 'manual';

export type BackupInfo = {
  id: string;
  createdAt: string;
  reason: BackupReason;
  appVersion: string;
  databaseBytes: number;
  /** The files' total size, and how much of it this backup had to copy. */
  filesBytes: number;
  filesCopiedBytes: number;
};

const MANIFEST = 'manifest.json';
const DATABASE = 'database.dump';
const FILES = 'files';
const PARTIAL = '.partial';
const DAY_MS = 86_400_000;
/** Below this, a backup is not even tried: it would fill the disk the school needs. */
export const MIN_FREE_BYTES = 500 * 1024 * 1024;

export class BackupError extends Error {}

const pad = (n: number) => String(n).padStart(2, '0');

function backupId(at: Date, reason: BackupReason): string {
  const date = `${at.getUTCFullYear()}${pad(at.getUTCMonth() + 1)}${pad(at.getUTCDate())}`;
  const time = `${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}${pad(at.getUTCSeconds())}`;
  // Milliseconds too: two backups asked within one second must not collide.
  const ms = String(at.getUTCMilliseconds()).padStart(3, '0');
  return `${date}-${time}-${ms}-${reason}`;
}

function tool(settings: BackupSettings, name: 'pg_dump' | 'pg_restore'): string {
  const file = process.platform === 'win32' ? `${name}.exe` : name;
  return settings.pgBinDir ? path.join(settings.pgBinDir, file) : file;
}

/** The connection, with the password out of the command line, where others could read it. */
function connection(databaseUrl: string): { url: string; env: NodeJS.ProcessEnv } {
  const url = new URL(databaseUrl);
  const password = decodeURIComponent(url.password);
  url.password = '';
  return { url: url.toString(), env: { ...process.env, PGPASSWORD: password } };
}

/** Runs pg_dump or pg_restore, its output or input streamed to or from a file. */
async function runTool(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv,
  io: { stdoutTo?: string; stdinFrom?: string },
): Promise<void> {
  const child = spawn(command, args, {
    env,
    stdio: [io.stdinFrom ? 'pipe' : 'ignore', io.stdoutTo ? 'pipe' : 'ignore', 'pipe'],
    windowsHide: true,
  });
  let stderr = '';
  child.stderr!.on('data', (chunk: Buffer) => {
    stderr = (stderr + chunk.toString()).slice(-4000);
  });
  const exited = new Promise<number>((resolve, reject) => {
    child.on('error', (error) => reject(new BackupError(`${command}: ${error.message}`)));
    child.on('close', (code) => resolve(code ?? 1));
  });
  const streams: Promise<void>[] = [];
  if (io.stdoutTo) streams.push(pipeline(child.stdout!, createWriteStream(io.stdoutTo)));
  if (io.stdinFrom) streams.push(pipeline(createReadStream(io.stdinFrom), child.stdin!));
  const [code] = await Promise.all([exited, ...streams]);
  if (code !== 0) {
    throw new BackupError(`${path.basename(command)} a échoué (code ${code}) : ${stderr.trim()}`);
  }
}

async function exists(target: string): Promise<boolean> {
  return fs.access(target).then(
    () => true,
    () => false,
  );
}

/**
 * Copies `source` into `target`, linking each file unchanged since `previous`
 * (same size and modification time) instead of copying it.
 */
async function copyFiles(
  source: string,
  target: string,
  previous: string | null,
): Promise<{ total: number; copied: number }> {
  let total = 0;
  let copied = 0;
  await fs.mkdir(target, { recursive: true });
  for (const entry of await fs.readdir(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(target, entry.name);
    const before = previous ? path.join(previous, entry.name) : null;
    if (entry.isDirectory()) {
      const sub = await copyFiles(from, to, before);
      total += sub.total;
      copied += sub.copied;
      continue;
    }
    if (!entry.isFile()) continue;
    const stat = await fs.stat(from);
    total += stat.size;
    const old = before ? await fs.stat(before).catch(() => null) : null;
    // Within 2 ms: a time set back by utimes comes back a hair off.
    if (old && old.size === stat.size && Math.abs(old.mtimeMs - stat.mtimeMs) < 2) {
      await fs.link(before!, to);
      continue;
    }
    await fs.copyFile(from, to);
    // Kept, so that the next backup recognises the file as unchanged.
    await fs.utimes(to, stat.atime, stat.mtime);
    copied += stat.size;
  }
  return { total, copied };
}

/** The backups in `backupDir`, newest first; unfinished ones are left out. */
export async function listBackups(backupDir: string): Promise<BackupInfo[]> {
  const entries = await fs.readdir(backupDir, { withFileTypes: true }).catch(() => []);
  const found: BackupInfo[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.endsWith(PARTIAL)) continue;
    try {
      const raw = await fs.readFile(path.join(backupDir, entry.name, MANIFEST), 'utf8');
      found.push(JSON.parse(raw) as BackupInfo);
    } catch {
      // Not one of ours, or damaged: never listed, never deleted.
    }
  }
  return found.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Free room on the disk holding `dir`. */
export async function freeBytes(dir: string): Promise<number> {
  const stats = await fs.statfs(dir);
  return stats.bavail * stats.bsize;
}

/** Backs up the database and the files, in one go: a backup is complete or absent. */
export async function createBackup(
  settings: BackupSettings,
  reason: BackupReason,
  appVersion: string,
  now: Date = new Date(),
): Promise<BackupInfo> {
  await fs.mkdir(settings.backupDir, { recursive: true });
  const free = await freeBytes(settings.backupDir);
  if (free < MIN_FREE_BYTES) {
    throw new BackupError(
      `Espace disque insuffisant pour sauvegarder (${Math.round(free / 1024 / 1024)} Mo libres)`,
    );
  }

  const previous = (await listBackups(settings.backupDir))[0] ?? null;
  const id = backupId(now, reason);
  const final = path.join(settings.backupDir, id);
  const work = final + PARTIAL;
  // What an interrupted backup left behind.
  for (const entry of await fs.readdir(settings.backupDir)) {
    if (entry.endsWith(PARTIAL)) {
      await fs.rm(path.join(settings.backupDir, entry), { recursive: true, force: true });
    }
  }
  await fs.mkdir(work);

  try {
    const { url, env } = connection(settings.databaseUrl);
    await runTool(
      tool(settings, 'pg_dump'),
      ['--format=custom', '--no-owner', '--no-privileges', `--dbname=${url}`],
      env,
      { stdoutTo: path.join(work, DATABASE) },
    );
    const databaseBytes = (await fs.stat(path.join(work, DATABASE))).size;

    let files = { total: 0, copied: 0 };
    if (settings.filesDir && (await exists(settings.filesDir))) {
      const before = previous ? path.join(settings.backupDir, previous.id, FILES) : null;
      files = await copyFiles(settings.filesDir, path.join(work, FILES), before);
    }

    const info: BackupInfo = {
      id,
      createdAt: now.toISOString(),
      reason,
      appVersion,
      databaseBytes,
      filesBytes: files.total,
      filesCopiedBytes: files.copied,
    };
    await fs.writeFile(path.join(work, MANIFEST), JSON.stringify(info, null, 2));
    await fs.rename(work, final);
    return info;
  } catch (error) {
    await fs.rm(work, { recursive: true, force: true });
    throw error;
  }
}

/**
 * Loads a backup's database into `targetDatabaseUrl`, an empty database, and
 * puts its files back into `filesDir` when given.
 */
export async function restoreBackup(
  settings: BackupSettings,
  id: string,
  targetDatabaseUrl: string,
  filesDir?: string,
): Promise<void> {
  const folder = path.join(settings.backupDir, path.basename(id));
  if (!(await exists(path.join(folder, MANIFEST)))) {
    throw new BackupError(`Sauvegarde introuvable : ${id}`);
  }
  const { url, env } = connection(targetDatabaseUrl);
  await runTool(
    tool(settings, 'pg_restore'),
    ['--no-owner', '--no-privileges', '--exit-on-error', '--single-transaction', `--dbname=${url}`],
    env,
    { stdinFrom: path.join(folder, DATABASE) },
  );
  if (filesDir && (await exists(path.join(folder, FILES)))) {
    await fs.cp(path.join(folder, FILES), filesDir, { recursive: true, preserveTimestamps: true });
  }
}

/**
 * Whether a backup is due: one a day, at 2 a.m. local time, or as soon as the
 * PC is on when it was off then.
 */
export function isBackupDue(now: Date, last: Date | null): boolean {
  if (!last) return true;
  if (now.getTime() - last.getTime() >= DAY_MS) return true;
  const tonight = new Date(now);
  tonight.setHours(2, 0, 0, 0);
  return now >= tonight && last < tonight;
}

/** Monday of the backup's week, in UTC: the key of its week. */
function weekOf(at: Date): string {
  const monday = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return monday.toISOString().slice(0, 10);
}

/**
 * The backups to remove: kept are all those of the last 7 days, the newest of
 * each of the 4 weeks before, and in any case the 3 newest, so that a PC off
 * for months still has its last backups when it comes back.
 */
export function backupsToDelete(backups: BackupInfo[], now: Date): BackupInfo[] {
  const newestFirst = [...backups].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const keep = new Set(newestFirst.slice(0, 3).map((b) => b.id));
  const weeksSeen = new Set<string>();
  for (const backup of newestFirst) {
    const at = new Date(backup.createdAt);
    const age = now.getTime() - at.getTime();
    if (age < 7 * DAY_MS) {
      keep.add(backup.id);
    } else if (age < 35 * DAY_MS && !weeksSeen.has(weekOf(at))) {
      weeksSeen.add(weekOf(at));
      keep.add(backup.id);
    }
  }
  return newestFirst.filter((b) => !keep.has(b.id));
}

export async function pruneBackups(backupDir: string, now: Date = new Date()): Promise<string[]> {
  const removed: string[] = [];
  for (const backup of backupsToDelete(await listBackups(backupDir), now)) {
    await fs.rm(path.join(backupDir, path.basename(backup.id)), { recursive: true, force: true });
    removed.push(backup.id);
  }
  return removed;
}
