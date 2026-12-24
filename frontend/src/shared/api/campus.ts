/**
 * The campus an administrator of a group is working in, told to the API with every request. The
 * account starts in its own campus; the one in the address is where it works now, so what a page
 * reads and writes is always the campus on screen.
 */
export const CAMPUS_HEADER = 'X-Sub-School-Id';

const CAMPUS_IN_PATH =
  /\/sub-schools\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i;

/** The campus an address is in, or null outside the pages of a campus. */
export function campusOfPath(pathname: string): string | null {
  return CAMPUS_IN_PATH.exec(pathname)?.[1]?.toLowerCase() ?? null;
}

/**
 * The header to send, if any. Only the administrator moves between campuses: the server ignores
 * it for every other role, so it is not sent for them.
 */
export function campusHeaderFor(role: string | null, pathname: string): Record<string, string> {
  if (role !== 'admin') return {};
  const campus = campusOfPath(pathname);
  return campus ? { [CAMPUS_HEADER]: campus } : {};
}
