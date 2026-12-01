import { getIo } from '@/socket/socket';

/**
 * Live messages to whoever has the reports open. A bonus: when the report is
 * already saved these go out, and a socket that is not running (a test, a
 * school's server) must not turn a saved report into an error for the person who
 * made it, who would then send it twice.
 */
function emit(room: string, event: string, payload: unknown): void {
  try {
    getIo().to(room).emit(event, payload);
  } catch (error) {
    console.warn(`Live message ${event} not sent:`, error instanceof Error ? error.message : error);
  }
}

export function emitToReportRoom(subSchoolId: string, event: string, payload: unknown): void {
  emit(`reports:admins:${subSchoolId}`, event, payload);
}

export function emitToUserRoom(userId: string, event: string, payload: unknown): void {
  emit(`user:${userId}`, event, payload);
}
