import { describe, expect, it } from 'vitest';
import { storage } from '@/config/storage';

describe('presigned upload URL', () => {
  it('carries no checksum, since the file is unknown when the server signs it', async () => {
    const url = await storage.uploadUrl(
      'schools/a/students/b/file.png',
      { mimeType: 'image/png', size: 3 },
      300,
    );

    const parameters = [...new URL(url).searchParams.keys()].map((name) => name.toLowerCase());

    expect(parameters.filter((name) => name.includes('checksum'))).toEqual([]);
  });

  it('names the downloaded file when asked, and only then', async () => {
    const named = new URL(
      await storage.downloadUrl('schools/a/curriculums/b/x.pdf', 60, {
        filename: 'Programme 6e.pdf',
      }),
    );
    const plain = new URL(await storage.downloadUrl('schools/a/curriculums/b/x.pdf', 60));

    expect(named.searchParams.get('response-content-disposition')).toBe(
      "attachment; filename*=UTF-8''Programme%206e.pdf",
    );
    expect(plain.searchParams.has('response-content-disposition')).toBe(false);
  });
});
