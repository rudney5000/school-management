import express, { type RequestHandler } from 'express';
import { AppError } from '@/shared/errors/app-error';
import { PHOTO_MAX_UPLOAD } from '@/shared/utils/portrait';

const readPicture = express.raw({
  type: ['image/png', 'image/jpeg', 'image/webp'],
  limit: PHOTO_MAX_UPLOAD,
});

/** The picture as the body, and one that is too big said in the API's own words. */
export const photoBody: RequestHandler = (req, res, next) =>
  readPicture(req, res, (error?: unknown) => {
    if ((error as { type?: string } | undefined)?.type === 'entity.too.large') {
      next(new AppError('BAD_REQUEST', 'La photo ne doit pas dépasser 6 Mo', 413));
      return;
    }
    next(error);
  });
