import path from 'path';
import { env } from '@/config/env';
import { readIdentity } from './identity';

/**
 * A campus's PDF this server does not have, fetched from the cloud: a document
 * issued before the server existed. Never an error to hide: when the cloud
 * cannot be reached the document simply is not available offline yet.
 */
export async function downloadFromCloud(
  key: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Uint8Array> {
  const identity = await readIdentity(path.resolve(env.SERVER_IDENTITY_FILE));
  if (!identity) throw new Error('This server is not set up: no identity to fetch a file with');

  const response = await fetchImpl(
    `${identity.cloudUrl}/api/school-servers/files?key=${encodeURIComponent(key)}`,
    { headers: { Authorization: `Server ${identity.token}` } },
  );
  if (!response.ok) throw new Error(`The cloud answered ${response.status} for ${key}`);
  return new Uint8Array(await response.arrayBuffer());
}
