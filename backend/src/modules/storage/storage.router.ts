import express, { Router, type Request, type Response } from 'express';
import { storage, storageTokens, UPLOAD_EXTENSIONS } from '@/config/storage';
import { InvalidStorageToken } from '@/lib/storage/signed-token';
import { StorageKeyError } from '@/lib/storage/disk-object-storage';
import { env } from '@/config/env';
import { downloadFromCloud } from '@/lib/school-server/cloud-files';
import { asyncHandler } from '@/shared/utils/async-handler';

/** The largest file any upload accepts (curricula and documents). */
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;

const MIME_BY_EXTENSION: Record<string, string> = Object.fromEntries(
  Object.entries(UPLOAD_EXTENSIONS).map(([mime, extension]) => [extension, mime]),
);

function contentTypeOf(key: string): string {
  const extension = key.split('.').pop()?.toLowerCase() ?? '';
  return MIME_BY_EXTENSION[extension] ?? 'application/octet-stream';
}

/**
 * Answers like S3 does for a bad presigned URL: 403, with no detail on which
 * check failed. A key outside the folder is refused the same way.
 */
function refuse(res: Response): void {
  res.status(403).json({
    success: false,
    error: { code: 'FORBIDDEN', message: 'Lien de fichier invalide ou expiré' },
  });
}

/**
 * The URLs the disk storage hands out (ADR-010 D8), mounted only when
 * STORAGE_DRIVER=disk. They need no session: the signed token is the
 * permission, as with an S3 presigned URL.
 */
export const storageRouter = Router();

storageRouter.put(
  '/upload/:token',
  express.raw({ type: () => true, limit: MAX_UPLOAD_BYTES }),
  asyncHandler(async (req: Request, res: Response) => {
    let grant;
    try {
      grant = storageTokens.verify(req.params.token, 'put');
    } catch (error) {
      if (error instanceof InvalidStorageToken) return refuse(res);
      throw error;
    }

    // What S3 checks on a presigned upload: the signed type, and the declared size.
    const body: unknown = req.body;
    const contentType = (req.headers['content-type'] ?? '').split(';')[0].trim();
    if (!Buffer.isBuffer(body) || contentType !== grant.mimeType) return refuse(res);
    if (grant.size !== undefined && body.length !== grant.size) return refuse(res);

    try {
      await storage.put(grant.key, body, grant.mimeType);
    } catch (error) {
      if (error instanceof StorageKeyError) return refuse(res);
      throw error;
    }
    res.status(200).end();
  }),
);

storageRouter.get(
  '/files/:token',
  asyncHandler(async (req: Request, res: Response) => {
    let grant;
    try {
      grant = storageTokens.verify(req.params.token, 'get');
    } catch (error) {
      if (error instanceof InvalidStorageToken) return refuse(res);
      throw error;
    }

    let bytes: Uint8Array | undefined;
    try {
      bytes = await storage.get(grant.key);
    } catch (error) {
      if (error instanceof StorageKeyError) return refuse(res);
      const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
      // A school's server keeps the files it made. One made before it existed (a
      // programme of the cloud, an old attachment) is fetched once, then kept.
      if (missing && env.DEPLOYMENT_MODE === 'school') {
        try {
          bytes = await downloadFromCloud(grant.key);
          await storage.put(grant.key, bytes, contentTypeOf(grant.key));
        } catch {
          bytes = undefined;
        }
      }
      if (!bytes) {
        if (!missing) throw error;
        res.status(404).json({
          success: false,
          error: { code: 'NOT_FOUND', message: 'Fichier introuvable' },
        });
        return;
      }
    }

    res.set({
      'Content-Type': contentTypeOf(grant.key),
      'Content-Length': String(bytes.length),
      // The frontend is served from another origin: without this, helmet's
      // default policy stops the browser from showing an image or a PDF.
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': 'private, max-age=300',
      ...(grant.filename
        ? {
            'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(grant.filename)}`,
          }
        : {}),
    });
    res.status(200).end(Buffer.from(bytes));
  }),
);
