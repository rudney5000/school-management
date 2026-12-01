import { storage, UPLOAD_EXTENSIONS } from '@/config/storage';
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

const MIME_BY_EXTENSION: Record<string, string> = Object.fromEntries(
  Object.entries(UPLOAD_EXTENSIONS).map(([mime, extension]) => [extension, mime]),
);

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/**
 * The files a campus's server may send to the cloud or fetch from it, and only
 * its own: the frozen PDFs of its documents, as the engine names them
 * (`documents/<school>/<campus>/<type>/<id>.pdf`), and the files of its
 * attachments, as the upload names them (`schools/<campus>/<type>s/<record>/<id>.<ext>`).
 */
export const campusKeyPattern = (schoolId: string, subSchoolId: string): RegExp =>
  new RegExp(
    `^(documents/${schoolId}/${subSchoolId}/[a-z]+/${UUID}\\.pdf|schools/${subSchoolId}/[a-z]+/${UUID}/${UUID}\\.[a-z0-9]{2,5})$`,
    'i',
  );

/** The type a file is stored under, from its extension: the same list every upload uses. */
export function mimeOfKey(key: string): string {
  const extension = key.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXTENSION[extension] ?? 'application/octet-stream';
}
