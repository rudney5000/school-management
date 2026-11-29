import path from 'path';
import { env } from '@/config/env';
import { readIdentity } from './identity';
import { setCurrentSyncSender, SyncSender } from './sync-sender';

/**
 * Starts sending this school server's changes to the cloud (ADR-012), when it
 * is one: DEPLOYMENT_MODE=school and set up with server:activate. Does nothing
 * in the cloud. Never stops the API from starting.
 */
export async function startSchoolSync(): Promise<SyncSender | null> {
  if (env.DEPLOYMENT_MODE !== 'school') return null;

  const identityPath = path.resolve(env.SERVER_IDENTITY_FILE);
  try {
    const identity = await readIdentity(identityPath);
    if (!identity) {
      console.warn(`Sync not started: no server identity at ${identityPath} (run server:activate)`);
      return null;
    }
    const sender = new SyncSender(identity);
    setCurrentSyncSender(sender);
    sender.start();
    console.log(`✓ Sync with ${identity.cloudUrl} started`);
    return sender;
  } catch (error) {
    console.error('✗ Sync not started:', error instanceof Error ? error.message : error);
    return null;
  }
}
