import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { describe, expect, it } from 'vitest';
import { BUCKET_NAME, s3Client } from '@/config/storage';

describe('presigned upload URL', () => {
  it('carries no checksum, since the file is unknown when the server signs it', async () => {
    const url = await getSignedUrl(
      s3Client,
      new PutObjectCommand({
        Bucket: BUCKET_NAME,
        Key: 'schools/a/students/b/file.png',
        ContentType: 'image/png',
        ContentLength: 3,
      }),
      { expiresIn: 300 },
    );

    const parameters = [...new URL(url).searchParams.keys()].map((name) => name.toLowerCase());

    expect(parameters.filter((name) => name.includes('checksum'))).toEqual([]);
  });
});
