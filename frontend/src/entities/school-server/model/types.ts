/** A campus's own server, as the cloud sees it (backend: GET /api/school-servers). */
export interface SchoolServerStatus {
  status: 'none' | 'active' | 'revoked';
  server: {
    id: string;
    machineName: string | null;
    version: string | null;
    activatedAt: string;
    lastSeenAt: string | null;
    revokedAt: string | null;
  } | null;
  /** A code generated and not yet used: it is never shown again. */
  pendingCode: { expiresAt: string } | null;
}

/** A fresh activation code: the only time it is visible. */
export interface ActivationCode {
  code: string;
  expiresAt: string;
}
