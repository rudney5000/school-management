import { mkdir, readFile, rename, unlink, writeFile } from 'fs/promises';
import { randomUUID } from 'crypto';
import path from 'path';
import type { ObjectStorage, UploadedFile } from './object-storage';
import type { StorageTokenSigner } from './signed-token';

/** The routes of `modules/storage` that serve the URLs this storage hands out. */
export const DISK_UPLOAD_PATH = '/api/storage/upload/';
export const DISK_DOWNLOAD_PATH = '/api/storage/files/';

export class StorageKeyError extends Error {}

/**
 * Files in a folder of the machine, for a school's local server (ADR-010 D8).
 * Browsers send and fetch them through the API, with signed URLs that work
 * like S3 presigned ones, so the frontend does not see the difference.
 */
export class DiskObjectStorage implements ObjectStorage {
  private readonly root: string;

  constructor(
    root: string,
    private readonly publicApiUrl: string,
    private readonly signer: StorageTokenSigner,
  ) {
    this.root = path.resolve(root);
  }

  async uploadUrl(key: string, file: UploadedFile, expiresInSeconds: number): Promise<string> {
    this.pathOf(key);
    const token = this.signer.sign({
      op: 'put',
      key,
      mimeType: file.mimeType,
      size: file.size,
      expiresAt: Date.now() + expiresInSeconds * 1000,
    });
    return `${this.publicApiUrl}${DISK_UPLOAD_PATH}${token}`;
  }

  async downloadUrl(
    key: string,
    expiresInSeconds: number,
    options: { filename?: string } = {},
  ): Promise<string> {
    this.pathOf(key);
    const token = this.signer.sign({
      op: 'get',
      key,
      filename: options.filename,
      expiresAt: Date.now() + expiresInSeconds * 1000,
    });
    return `${this.publicApiUrl}${DISK_DOWNLOAD_PATH}${token}`;
  }

  async put(key: string, bytes: Uint8Array): Promise<void> {
    const target = this.pathOf(key);
    await mkdir(path.dirname(target), { recursive: true });
    // Written aside, then moved in place: a reader never sees half a file,
    // even if the machine stops in the middle.
    const partial = `${target}.${randomUUID()}.partial`;
    await writeFile(partial, bytes);
    await rename(partial, target);
  }

  async get(key: string): Promise<Uint8Array> {
    return new Uint8Array(await readFile(this.pathOf(key)));
  }

  /** Like S3, removing a file that is not there is not an error. */
  async delete(key: string): Promise<void> {
    try {
      await unlink(this.pathOf(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  /**
   * The file a key names, which must stay inside the storage folder. Keys are
   * built by the server, but some come back from clients: one that climbs out
   * of the folder would read or overwrite any file of the machine.
   */
  private pathOf(key: string): string {
    const parts = key.split('/');
    const unsafe =
      key.length === 0 ||
      key.includes('\\') ||
      key.includes('\0') ||
      path.isAbsolute(key) ||
      parts.some((part) => part === '' || part === '.' || part === '..');
    if (unsafe) throw new StorageKeyError(`Invalid storage key: ${key}`);

    const target = path.resolve(this.root, ...parts);
    if (!target.startsWith(this.root + path.sep)) {
      throw new StorageKeyError(`Invalid storage key: ${key}`);
    }
    return target;
  }
}
