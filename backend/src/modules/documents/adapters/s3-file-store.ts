import type { FileStore } from '@school-hub/documents';
import { env } from '@/config/env';
import { storage } from '@/config/storage';
import { downloadFromCloud } from '@/lib/school-server/cloud-files';

/** The documents engine's files, kept in the app's storage like every other upload. */
export class S3FileStore implements FileStore {
  put(key: string, bytes: Uint8Array, mime: string) {
    return storage.put(key, bytes, mime);
  }

  delete(key: string) {
    return storage.delete(key);
  }

  async get(key: string) {
    try {
      return await storage.get(key);
    } catch (error) {
      // A school's server holds the documents it issued. One issued before it
      // existed is fetched once from the cloud, then kept.
      if (env.DEPLOYMENT_MODE !== 'school') throw error;
      try {
        const bytes = await downloadFromCloud(key);
        await storage.put(key, bytes, 'application/pdf');
        return bytes;
      } catch {
        throw error;
      }
    }
  }
}
