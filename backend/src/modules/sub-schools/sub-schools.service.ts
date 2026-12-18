import { and, eq, inArray } from 'drizzle-orm';
import sharp from 'sharp';
import { db } from '@/db';
import { subSchoolLogos, subSchools } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import type { CreateSubSchoolDto, UpdateSubSchoolDto } from './sub-schools.schema';

export type SubSchoolRecord = typeof subSchools.$inferSelect & {
  /** When the logo was last set (epoch ms), or null: it is also the address of its picture. */
  logoVersion: number | null;
};

/** A logo is a small square picture: bigger ones are reduced to this. */
const LOGO_SIZE = 256;
/** What the database accepts (`ck_sub_school_logos_size`), with room to spare. */
const LOGO_MAX_BYTES = 240 * 1024;
/** Photos of a logo from a phone are up to a dozen megapixels; much more is not a logo. */
const LOGO_MAX_PIXELS = 25_000_000;
const LOGO_FORMATS = ['png', 'jpeg', 'webp'];

/**
 * Turns whatever was sent into the logo: a PNG of at most 256 px, with no metadata. The format is
 * read from the bytes, not from what the request claims, and an SVG is refused (it can carry code).
 */
export async function toLogo(input: Buffer): Promise<Buffer> {
  const image = sharp(input, { limitInputPixels: LOGO_MAX_PIXELS, failOn: 'error' });
  let format: string | undefined;
  try {
    format = (await image.metadata()).format;
  } catch {
    throw new AppError('BAD_REQUEST', "Ce fichier n'est pas une image lisible", 400);
  }
  if (!format || !LOGO_FORMATS.includes(format)) {
    throw new AppError('BAD_REQUEST', 'Le logo doit être une image PNG, JPEG ou WebP', 415);
  }

  try {
    const resized = image.rotate().resize(LOGO_SIZE, LOGO_SIZE, {
      fit: 'inside',
      withoutEnlargement: true,
    });
    let png = await resized.clone().png({ compressionLevel: 9 }).toBuffer();
    // A noisy picture can stay heavy as a PNG: fewer colours keep it under the limit.
    if (png.length > LOGO_MAX_BYTES) {
      png = await resized.clone().png({ palette: true, quality: 70 }).toBuffer();
    }
    if (png.length > LOGO_MAX_BYTES) {
      throw new AppError(
        'BAD_REQUEST',
        'Ce logo est trop chargé : choisissez-en un plus simple',
        400,
      );
    }
    return png;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('BAD_REQUEST', "Ce fichier n'est pas une image lisible", 400);
  }
}

export class SubSchoolsService {
  /** The campuses as they are sent: with the version of their logo, never the picture. */
  private async withLogoVersions(
    rows: (typeof subSchools.$inferSelect)[],
  ): Promise<SubSchoolRecord[]> {
    if (rows.length === 0) return [];
    const logos = await db
      .select({ id: subSchoolLogos.subSchoolId, updatedAt: subSchoolLogos.updatedAt })
      .from(subSchoolLogos)
      .where(
        inArray(
          subSchoolLogos.subSchoolId,
          rows.map((row) => row.id),
        ),
      );
    const versions = new Map(logos.map((logo) => [logo.id, logo.updatedAt.getTime()]));
    return rows.map((row) => ({ ...row, logoVersion: versions.get(row.id) ?? null }));
  }

  private async withOne(row: typeof subSchools.$inferSelect): Promise<SubSchoolRecord> {
    return (await this.withLogoVersions([row]))[0];
  }

  async findAll(schoolId: string): Promise<SubSchoolRecord[]> {
    return this.withLogoVersions(
      await db.select().from(subSchools).where(eq(subSchools.schoolId, schoolId)),
    );
  }

  async findById(id: string, schoolId: string): Promise<SubSchoolRecord> {
    const [subSchool] = await db
      .select()
      .from(subSchools)
      .where(and(eq(subSchools.id, id), eq(subSchools.schoolId, schoolId)));

    if (!subSchool) {
      throw new AppError('NOT_FOUND', 'Sous-école introuvable', 404);
    }

    return this.withOne(subSchool);
  }

  async create(input: CreateSubSchoolDto): Promise<SubSchoolRecord> {
    const [subSchool] = await db
      .insert(subSchools)
      .values({
        name: input.name,
        code: input.code,
        email: input.email,
        phone: input.phone,
        address: input.address,
        logo: input.logo,
        schoolId: input.schoolId,
      })
      .returning();

    return this.withOne(subSchool);
  }

  async update(id: string, schoolId: string, input: UpdateSubSchoolDto): Promise<SubSchoolRecord> {
    await this.findById(id, schoolId);

    const [subSchool] = await db
      .update(subSchools)
      .set({
        ...input,
        updatedAt: new Date(),
      })
      .where(and(eq(subSchools.id, id), eq(subSchools.schoolId, schoolId)))
      .returning();

    return this.withOne(subSchool);
  }

  /** Sets the school's colour, or clears it (null) to go back to the default. */
  async setThemeColor(id: string, color: string | null): Promise<SubSchoolRecord> {
    const [subSchool] = await db
      .update(subSchools)
      .set({ themeColor: color, updatedAt: new Date() })
      .where(eq(subSchools.id, id))
      .returning();

    if (!subSchool) {
      throw new AppError('NOT_FOUND', 'Sous-école introuvable', 404);
    }
    return this.withOne(subSchool);
  }

  /** Replaces the logo of a campus with the picture sent, reduced and turned into a PNG. */
  async setLogo(id: string, picture: Buffer): Promise<SubSchoolRecord> {
    const data = await toLogo(picture);
    const now = new Date();
    await db
      .insert(subSchoolLogos)
      .values({ subSchoolId: id, mime: 'image/png', data, updatedAt: now })
      .onConflictDoUpdate({
        target: subSchoolLogos.subSchoolId,
        set: { mime: 'image/png', data, updatedAt: now },
      });
    return this.currentOf(id);
  }

  async removeLogo(id: string): Promise<SubSchoolRecord> {
    await db.delete(subSchoolLogos).where(eq(subSchoolLogos.subSchoolId, id));
    return this.currentOf(id);
  }

  /** The picture of a campus's logo, or null when it has none. */
  async findLogo(id: string): Promise<{ data: Buffer; mime: string; updatedAt: Date } | null> {
    const [logo] = await db
      .select({
        data: subSchoolLogos.data,
        mime: subSchoolLogos.mime,
        updatedAt: subSchoolLogos.updatedAt,
      })
      .from(subSchoolLogos)
      .where(eq(subSchoolLogos.subSchoolId, id));
    return logo ?? null;
  }

  private async currentOf(id: string): Promise<SubSchoolRecord> {
    const [subSchool] = await db.select().from(subSchools).where(eq(subSchools.id, id));
    if (!subSchool) {
      throw new AppError('NOT_FOUND', 'Sous-école introuvable', 404);
    }
    return this.withOne(subSchool);
  }

  async remove(id: string, schoolId: string): Promise<void> {
    await this.findById(id, schoolId);
    await db
      .delete(subSchools)
      .where(and(eq(subSchools.id, id), eq(subSchools.schoolId, schoolId)));
  }
}
