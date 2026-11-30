import { storage } from '@/config/storage';
import type { ObjectStorage } from '@/lib/storage/object-storage';

/** The part of the storage that sync uses: read and write a file by key. */
export type FileBytes = Pick<ObjectStorage, 'get' | 'put'>;

let files: FileBytes = storage;

/** Where sync reads and writes files: the app's storage. Tests swap it. */
export const syncFiles = (): FileBytes => files;
export const useSyncFiles = (replacement: FileBytes | null): void => {
  files = replacement ?? storage;
};

/** Whether a file is there: its bytes are read, which S3 and a disk both allow. */
export async function fileExists(store: FileBytes, key: string): Promise<boolean> {
  try {
    await store.get(key);
    return true;
  } catch {
    return false;
  }
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/**
 * The frozen PDFs a campus's documents are kept in, as the engine names them
 * (`documents/<school>/<campus>/<type>/<id>.pdf`): the only files a server may
 * send or fetch, and only its own.
 */
export const documentKeyPattern = (schoolId: string, subSchoolId: string): RegExp =>
  new RegExp(`^documents/${schoolId}/${subSchoolId}/[a-z]+/${UUID}\\.pdf$`, 'i');
