import { networkInterfaces } from 'os';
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
  /** School fees are followed in the cloud: payments are not synced to a school's server yet. */
  fees: boolean;
  /** School cards are printed in the cloud, where their QR code can be checked. */
  cards: boolean;
  /** The decisions of the class council are written in the cloud, and not synced yet. */
  council: boolean;
  /** The photos of the students are set in the cloud, and not synced yet. */
  photos: boolean;
  /** Video calls and live classes need LiveKit and the internet (ADR-010 D7). */
  video: boolean;
  /** Templates, rules and grading scales are designed in the cloud only (ADR-011). */
  templates: boolean;
  /**
   * On a school's server, the addresses the other workstations reach it at,
   * shown on the server's own screen (ADR-013 D5). Empty in the cloud.
   */
  addresses: string[];
};

/**
 * Network interfaces of virtual machines, containers and VPNs (Docker,
 * VirtualBox, VMware, Hyper-V, WireGuard…): other PCs of the school cannot
 * reach their addresses.
 */
const VIRTUAL_INTERFACE =
  /^(docker|br-|veth|virbr|vboxnet|vmnet|vEthernet|lxc|cni|flannel|tailscale|zt|tun|tap|wg|utun|ppp|outline)/i;

/** This machine's addresses on its local networks, as API origins. */
export function localNetworkAddresses(
  port: number,
  interfaces: ReturnType<typeof networkInterfaces> = networkInterfaces(),
): string[] {
  return Object.entries(interfaces)
    .filter(([name]) => !VIRTUAL_INTERFACE.test(name))
    .flatMap(([, nics]) => nics ?? [])
    .filter((nic) => nic.family === 'IPv4' && !nic.internal)
    .map((nic) => `http://${nic.address}:${port}`);
}

export function currentCapabilities(): Capabilities {
  const inCloud = env.DEPLOYMENT_MODE === 'cloud';
  return {
    service: 'ecolinga',
    mode: env.DEPLOYMENT_MODE,
    chat: inCloud,
    fees: inCloud,
    cards: inCloud,
    council: inCloud,
    photos: inCloud,
    video: inCloud && livekit !== null,
    templates: inCloud,
    addresses: inCloud ? [] : localNetworkAddresses(env.PORT_BACKEND),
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
