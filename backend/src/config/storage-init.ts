import { CreateBucketCommand, HeadBucketCommand, type S3Client } from '@aws-sdk/client-s3';

interface StorageInitConfig {
  client: S3Client;
  endpoint: string;
  bucket: string;
}

/** The storage answered, but anyone can read it: retrying cannot fix that. */
export class OpenStorageError extends Error {}

/**
 * Prepares the object storage: creates the bucket if it is missing, then checks
 * that an unsigned request is refused. A misconfigured S3 server can start with
 * authentication off and serve every school's files to anyone.
 */
export async function initStorage({
  client,
  endpoint,
  bucket,
}: StorageInitConfig): Promise<{ created: boolean }> {
  let created = false;

  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch (error) {
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status !== 404) throw error;

    await client.send(new CreateBucketCommand({ Bucket: bucket }));
    created = true;
  }

  const anonymous = await fetch(`${endpoint.replace(/\/$/, '')}/${bucket}?list-type=2`);
  if (anonymous.status !== 401 && anonymous.status !== 403) {
    throw new OpenStorageError(
      `Bucket "${bucket}" answered an anonymous request with HTTP ${anonymous.status}: ` +
        'check the storage credentials before storing any file',
    );
  }

  return { created };
}
