import { randomUUID } from 'crypto';
import { and, count, desc, eq, sql } from 'drizzle-orm';
import sharp from 'sharp';
import { db } from '@/db';
import { documentTemplates, documentTemplateVersions, templateAssets } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { documentFiles } from './documents.module';

/** What a school can put on its documents. A background covers a whole page. */
export const ASSET_KINDS = ['logo', 'stamp', 'signature', 'image', 'background'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

/** Longest side, in pixels, kept for each kind: more than a printer shows at its printed size. */
const MAX_SIDE: Record<AssetKind, number> = {
  logo: 512,
  stamp: 600,
  signature: 600,
  image: 1400,
  // A page at 200 dpi is about 1650 by 2340 pixels.
  background: 2400,
};
/** A page background is bigger than a stamp; the others stay small. */
const MAX_BYTES_OF: Record<AssetKind, number> = {
  logo: 600 * 1024,
  stamp: 600 * 1024,
  signature: 600 * 1024,
  image: 600 * 1024,
  background: 3 * 1024 * 1024,
};
/** Photos of a phone are up to a dozen megapixels; much more is not a stamp. */
const MAX_PIXELS = 40_000_000;
const FORMATS = ['png', 'jpeg', 'webp'];
/** A school keeps a handful of images; the limit keeps the library readable and the storage bounded. */
const MAX_PER_SCHOOL = 60;

export interface AssetSummary {
  id: string;
  kind: AssetKind;
  width: number | null;
  height: number | null;
  sizeBytes: number;
  createdAt: Date;
}

const summary = {
  id: templateAssets.id,
  kind: templateAssets.kind,
  width: templateAssets.width,
  height: templateAssets.height,
  sizeBytes: templateAssets.sizeBytes,
  createdAt: templateAssets.createdAt,
};

/**
 * A scan of a stamp or a signature comes on white paper: the white would hide
 * what is under it (the signature under the stamp), so it becomes transparent,
 * softly, so the edge of the ink is not jagged.
 */
async function whiteToTransparent(png: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const lightest = Math.min(data[i], data[i + 1], data[i + 2]);
    if (lightest >= 245) data[i + 3] = 0;
    else if (lightest > 200) data[i + 3] = Math.round((data[i + 3] * (245 - lightest)) / 45);
  }
  return sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/**
 * Turns whatever was sent into the image the renderer prints: a PNG, reduced,
 * with no metadata. The format is read from the bytes, not from what the
 * request claims, and an SVG is refused (it can carry code).
 */
export async function toAsset(
  input: Buffer,
  kind: AssetKind,
): Promise<{ data: Buffer; width: number; height: number; mime: 'image/png' | 'image/jpeg' }> {
  const image = sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' });
  let meta;
  try {
    meta = await image.metadata();
  } catch {
    throw new AppError('BAD_REQUEST', "Ce fichier n'est pas une image lisible", 400);
  }
  if (!meta.format || !FORMATS.includes(meta.format)) {
    throw new AppError('BAD_REQUEST', "L'image doit être au format PNG, JPEG ou WebP", 415);
  }

  try {
    const side = MAX_SIDE[kind];
    const limit = MAX_BYTES_OF[kind];
    const resized = image.rotate().resize(side, side, { fit: 'inside', withoutEnlargement: true });
    let png: Buffer = await resized.clone().png({ compressionLevel: 9 }).toBuffer();
    // Only a picture without transparency is a scan on paper; some tools save one with an
    // alpha channel that is opaque everywhere, which is the same.
    const opaque = (await sharp(png).stats()).isOpaque;
    if ((kind === 'stamp' || kind === 'signature') && opaque) {
      png = await whiteToTransparent(png);
    }

    // A page background is a picture, often a photo or a painting: as a PNG it would be heavy,
    // so an opaque one is kept as a JPEG.
    if (kind === 'background' && opaque) {
      const jpeg = await resized.clone().jpeg({ quality: 85, mozjpeg: true }).toBuffer();
      if (jpeg.length <= limit) {
        const out = await sharp(jpeg).metadata();
        return { data: jpeg, width: out.width ?? 0, height: out.height ?? 0, mime: 'image/jpeg' };
      }
      throw new AppError(
        'BAD_REQUEST',
        'Cette image est trop lourde : choisissez-en une plus légère',
        400,
      );
    }

    // A noisy picture can stay heavy as a PNG: fewer colours keep it light.
    if (png.length > limit) {
      png = await sharp(png).png({ palette: true, quality: 70 }).toBuffer();
    }
    if (png.length > limit) {
      throw new AppError(
        'BAD_REQUEST',
        'Cette image est trop chargée : choisissez-en une plus simple',
        400,
      );
    }
    const out = await sharp(png).metadata();
    return { data: png, width: out.width ?? 0, height: out.height ?? 0, mime: 'image/png' };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('BAD_REQUEST', "Ce fichier n'est pas une image lisible", 400);
  }
}

export class AssetsService {
  async list(schoolId: string, kind?: AssetKind): Promise<AssetSummary[]> {
    const rows = await db
      .select(summary)
      .from(templateAssets)
      .where(
        kind
          ? and(eq(templateAssets.schoolId, schoolId), eq(templateAssets.kind, kind))
          : eq(templateAssets.schoolId, schoolId),
      )
      .orderBy(desc(templateAssets.createdAt));
    return rows as AssetSummary[];
  }

  async upload(
    schoolId: string,
    userId: string,
    kind: AssetKind,
    bytes: Buffer,
  ): Promise<AssetSummary> {
    const [{ total }] = await db
      .select({ total: count() })
      .from(templateAssets)
      .where(eq(templateAssets.schoolId, schoolId));
    if (total >= MAX_PER_SCHOOL) {
      throw new AppError(
        'CONFLICT',
        `Une école garde au plus ${MAX_PER_SCHOOL} images : supprimez-en une avant d'en ajouter`,
        409,
      );
    }

    const image = await toAsset(bytes, kind);
    const id = randomUUID();
    const key = `template-assets/${schoolId}/${id}.${image.mime === 'image/jpeg' ? 'jpg' : 'png'}`;
    await documentFiles().put(key, image.data, image.mime);
    const [row] = await db
      .insert(templateAssets)
      .values({
        id,
        schoolId,
        subSchoolId: null,
        kind,
        s3Key: key,
        mime: image.mime,
        width: image.width,
        height: image.height,
        sizeBytes: image.data.length,
        createdBy: userId,
      })
      .returning(summary);
    return row as AssetSummary;
  }

  /** The picture, for the editor to show: an image of another school is not there. */
  async read(schoolId: string, id: string): Promise<{ data: Uint8Array; mime: string }> {
    const [row] = await db
      .select({ key: templateAssets.s3Key, mime: templateAssets.mime })
      .from(templateAssets)
      .where(and(eq(templateAssets.id, id), eq(templateAssets.schoolId, schoolId)));
    if (!row) throw new AppError('NOT_FOUND', 'Image introuvable', 404);
    return { data: await documentFiles().get(row.key), mime: row.mime };
  }

  /**
   * Published versions are kept for good and a draft is being worked on: an
   * image any template of the school still points to stays.
   */
  async remove(schoolId: string, id: string): Promise<void> {
    const [row] = await db
      .select({ key: templateAssets.s3Key })
      .from(templateAssets)
      .where(and(eq(templateAssets.id, id), eq(templateAssets.schoolId, schoolId)));
    if (!row) throw new AppError('NOT_FOUND', 'Image introuvable', 404);

    const mention = `%asset:${id}%`;
    const [inDraft] = await db
      .select({ id: documentTemplates.id })
      .from(documentTemplates)
      .where(
        and(
          eq(documentTemplates.schoolId, schoolId),
          sql`${documentTemplates.draftLayout}::text LIKE ${mention}`,
        ),
      )
      .limit(1);
    const [inVersion] = inDraft
      ? [inDraft]
      : await db
          .select({ id: documentTemplates.id })
          .from(documentTemplateVersions)
          .innerJoin(
            documentTemplates,
            eq(documentTemplates.id, documentTemplateVersions.templateId),
          )
          .where(
            and(
              eq(documentTemplates.schoolId, schoolId),
              sql`${documentTemplateVersions.layout}::text LIKE ${mention}`,
            ),
          )
          .limit(1);
    if (inVersion) {
      throw new AppError(
        'CONFLICT',
        'Cette image est utilisée par un modèle : retirez-la du modèle avant de la supprimer',
        409,
      );
    }

    await db
      .delete(templateAssets)
      .where(and(eq(templateAssets.id, id), eq(templateAssets.schoolId, schoolId)));
    await documentFiles().delete?.(row.key);
  }
}
