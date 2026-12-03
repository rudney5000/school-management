/**
 * Changes made at the school that the cloud has not received, as the server
 * said it at `reportedAt`: a report, as old as that date, not a live count.
 */
export interface SchoolServerBacklog {
  pending: number;
  oldestAt: string | null;
  byTable: Record<string, number>;
  reportedAt: string;
}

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
    /** What the server last said of its backlog; null until it first reports. */
    backlog: SchoolServerBacklog | null;
  } | null;
  /** A code generated and not yet used: it is never shown again. */
  pendingCode: { expiresAt: string } | null;
}

/** A fresh activation code: the only time it is visible. */
export interface ActivationCode {
  code: string;
  expiresAt: string;
}
