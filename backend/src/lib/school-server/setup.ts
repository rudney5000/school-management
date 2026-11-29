import type { CampusSnapshot } from '@/modules/school-servers/campus-snapshot';
import { importCampusSnapshot, type ImportReport } from './import-snapshot';
import { readIdentity, writeIdentity, type ServerIdentity } from './identity';

export class ServerSetupError extends Error {}

type Fetch = typeof fetch;

/** The cloud's answer, or why it refused, in the API's own words. */
async function call<T>(fetchImpl: Fetch, url: string, init: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(url, init);
  } catch (error) {
    throw new ServerSetupError(`Cannot reach the cloud at ${url}: ${(error as Error).message}`);
  }
  const body = (await response.json().catch(() => null)) as {
    data?: T;
    error?: { message?: string };
  } | null;
  if (!response.ok || body?.data === undefined) {
    throw new ServerSetupError(body?.error?.message ?? `The cloud answered ${response.status}`);
  }
  return body.data;
}

/**
 * Turns this PC into its campus's server with a one-time code (ADR-013 D4),
 * and keeps who it is in the identity file. Refuses to run twice: a server
 * already set up is replaced from the cloud's settings, not from here.
 */
export async function activate(options: {
  cloudUrl: string;
  code: string;
  identityPath: string;
  machineName: string;
  version: string;
  fetchImpl?: Fetch;
}): Promise<ServerIdentity> {
  if (await readIdentity(options.identityPath)) {
    throw new ServerSetupError(
      `This PC is already a school server (${options.identityPath}). Import with --import-only, or remove the file to set it up again.`,
    );
  }

  const cloudUrl = options.cloudUrl.replace(/\/+$/, '');
  const activated = await call<{ serverId: string; subSchoolId: string; token: string }>(
    options.fetchImpl ?? fetch,
    `${cloudUrl}/api/school-servers/activate`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: options.code,
        machineName: options.machineName,
        version: options.version,
      }),
    },
  );

  const identity: ServerIdentity = {
    cloudUrl,
    serverId: activated.serverId,
    subSchoolId: activated.subSchoolId,
    token: activated.token,
    activatedAt: new Date().toISOString(),
  };
  // Saved before the import: if the import fails, it can run again with the
  // same token, without a new code.
  await writeIdentity(options.identityPath, identity);
  return identity;
}

/** Fetches the campus's data with the saved identity and loads it locally. */
export async function importFromCloud(options: {
  identityPath: string;
  fetchImpl?: Fetch;
}): Promise<ImportReport> {
  const identity = await readIdentity(options.identityPath);
  if (!identity) {
    throw new ServerSetupError(`No server identity at ${options.identityPath}: activate first`);
  }

  const snapshot = await call<CampusSnapshot>(
    options.fetchImpl ?? fetch,
    `${identity.cloudUrl}/api/school-servers/snapshot`,
    { headers: { Authorization: `Server ${identity.token}` } },
  );
  if (snapshot.subSchoolId !== identity.subSchoolId) {
    throw new ServerSetupError('The cloud sent another campus than this server belongs to');
  }
  return importCampusSnapshot(snapshot);
}
