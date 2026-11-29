import type { FileStore } from '@school-hub/documents';
import { storage } from '@/config/storage';

/** The documents engine's files, kept in the app's storage like every other upload. */
export class S3FileStore implements FileStore {
  put(key: string, bytes: Uint8Array, mime: string) {
    return storage.put(key, bytes, mime);
  }

  get(key: string) {
    return storage.get(key);
  }
}
