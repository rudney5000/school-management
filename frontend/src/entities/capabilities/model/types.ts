/** What the API this app talks to offers (backend: GET /api/capabilities). */
export interface Capabilities {
  service: 'ecolinga';
  mode: 'cloud' | 'school';
  /** The chat is cloud-only (ADR-011). */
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
  /** On a school's server, where the other workstations reach it (ADR-013 D5). */
  addresses?: string[];
}

/**
 * Assumed until the API answers, or if it cannot: everything on, as before
 * capabilities existed, so the cloud never loses a feature over a slow request.
 */
export const CLOUD_CAPABILITIES: Capabilities = {
  service: 'ecolinga',
  mode: 'cloud',
  chat: true,
  fees: true,
  cards: true,
  council: true,
  photos: true,
  video: true,
  templates: true,
  addresses: [],
};
