import { env } from '@/config/env';
import { AppError } from '@/shared/errors/app-error';

export type LivekitSettings = { url: string; apiKey: string; apiSecret: string };

/** The LiveKit server, or null when this API runs without one. */
export const livekit: LivekitSettings | null =
  env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET
    ? { url: env.LIVEKIT_URL, apiKey: env.LIVEKIT_API_KEY, apiSecret: env.LIVEKIT_API_SECRET }
    : null;

/**
 * For whatever opens a video room. A school's local server runs without
 * LiveKit (ADR-010 D7): video calls and live classes need the internet, so
 * they are refused there with a clear answer rather than a crash.
 */
export function requireLivekit(): LivekitSettings {
  if (!livekit) {
    throw new AppError(
      'VIDEO_UNAVAILABLE',
      'La visio et les cours en direct ne sont pas disponibles sur ce serveur',
      503,
    );
  }
  return livekit;
}
