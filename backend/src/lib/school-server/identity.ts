import { chmod, readFile, writeFile } from 'fs/promises';

/**
 * Who this school's server is to the cloud (ADR-013 D4). Kept in a file of its
 * own, readable by its owner only, and never in the database: database backups
 * go on USB keys (ADR-010 D10), and a lost key must not let anyone pass for
 * the server.
 */
export type ServerIdentity = {
  cloudUrl: string;
  serverId: string;
  subSchoolId: string;
  token: string;
  activatedAt: string;
};

export async function writeIdentity(path: string, identity: ServerIdentity): Promise<void> {
  await writeFile(path, `${JSON.stringify(identity, null, 2)}\n`, { mode: 0o600 });
  // writeFile keeps the mode of a file that already exists.
  await chmod(path, 0o600);
}

export async function readIdentity(path: string): Promise<ServerIdentity | null> {
  try {
    return JSON.parse(await readFile(path, 'utf8')) as ServerIdentity;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
