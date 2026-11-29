import { env } from '@/config/env';
import { BUCKET_NAME, s3Client } from '@/config/storage';
import { initStorage, OpenStorageError } from '@/config/storage-init';

// A freshly started container needs a few seconds before it accepts requests.
const ATTEMPTS = 30;
const DELAY_MS = 1_000;

async function main(): Promise<void> {
  if (!s3Client) {
    // STORAGE_DRIVER=disk: files go in a folder, created on the first write.
    console.log(`✓ Files kept on disk in ${env.STORAGE_DIR}: no bucket to set up`);
    return;
  }

  for (let attempt = 1; ; attempt += 1) {
    try {
      const { created } = await initStorage({
        client: s3Client,
        endpoint: env.MINIO_ENDPOINT!,
        bucket: BUCKET_NAME,
      });
      console.log(`✓ Bucket "${BUCKET_NAME}" ${created ? 'created' : 'already there'}`);
      console.log('✓ Anonymous access refused');
      return;
    } catch (error) {
      if (error instanceof OpenStorageError || attempt === ATTEMPTS) throw error;
      await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
    }
  }
}

main().catch((error) => {
  console.error('✗ Storage setup failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
