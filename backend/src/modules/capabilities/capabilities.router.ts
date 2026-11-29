import { Router } from 'express';
import { env } from '@/config/env';
import { livekit } from '@/lib/livekit';
import { respond } from '@/shared/utils/respond';

export type Capabilities = {
  /** Lets a client check that an address is an EcoLinga API (ADR-013 D5). */
  service: 'ecolinga';
  mode: 'cloud' | 'school';
  /** The chat is cloud-only, for everyone (ADR-011). */
  chat: boolean;
  /** Video calls and live classes need LiveKit and the internet (ADR-010 D7). */
  video: boolean;
};

export function currentCapabilities(): Capabilities {
  const inCloud = env.DEPLOYMENT_MODE === 'cloud';
  return {
    service: 'ecolinga',
    mode: env.DEPLOYMENT_MODE,
    chat: inCloud,
    video: inCloud && livekit !== null,
  };
}

/**
 * What this API offers, so the interface hides what it cannot use (ADR-013
 * D6). Public: the desktop app reads it before anyone signs in, when it checks
 * the address of a school's server.
 */
export const capabilitiesRouter = Router();

capabilitiesRouter.get('/', (_req, res) => {
  respond(res, currentCapabilities());
});
