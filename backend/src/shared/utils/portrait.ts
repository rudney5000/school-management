import sharp from 'sharp';
import { AppError } from '@/shared/errors/app-error';

/** What a photo may be when it arrives: a picture of at most 6 MB and 25 million pixels. */
export const PHOTO_MAX_UPLOAD = '6mb';
const MAX_PIXELS = 25_000_000;
const FORMATS = ['jpeg', 'png', 'webp'];

/** The size a photo is kept at: a passport-like portrait, enough for a card or a report card. */
const WIDTH = 300;
const HEIGHT = 390;

/** A portrait of this size, as a JPEG: from the picture sent, whatever its size and orientation. */
export async function reduce(
  input: Buffer | Uint8Array,
  size: { width: number; height: number } = { width: WIDTH, height: HEIGHT },
): Promise<Buffer> {
  return sharp(Buffer.from(input), { limitInputPixels: MAX_PIXELS, failOn: 'error' })
    .rotate()
    .resize(size.width, size.height, { fit: 'cover', position: 'attention' })
    .jpeg({ quality: 82 })
    .toBuffer();
}

/**
 * Turns what was sent into a person's photo: a JPEG of 300 × 390, with no metadata. The
 * format is read from the bytes, not from what the request claims; an SVG can carry code, so it
 * is refused.
 */
export async function toPortrait(input: Buffer): Promise<Buffer> {
  let format: string | undefined;
  try {
    format = (await sharp(input, { limitInputPixels: MAX_PIXELS, failOn: 'error' }).metadata())
      .format;
  } catch {
    throw new AppError('BAD_REQUEST', "Ce fichier n'est pas une image lisible", 400);
  }
  if (!format || !FORMATS.includes(format)) {
    throw new AppError('BAD_REQUEST', 'La photo doit être une image JPEG, PNG ou WebP', 415);
  }
  try {
    return await reduce(input);
  } catch {
    throw new AppError('BAD_REQUEST', "Ce fichier n'est pas une image lisible", 400);
  }
}

export const dataUrl = (bytes: Buffer | Uint8Array) =>
  `data:image/jpeg;base64,${Buffer.from(bytes).toString('base64')}`;
