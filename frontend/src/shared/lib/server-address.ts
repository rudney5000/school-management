/**
 * Pure helpers for the address of a school's server (ADR-013 D5), kept free of
 * browser and build globals so they can be checked on their own.
 */

/**
 * What a person types, turned into the server's origin (`http://host:port`),
 * or null if it cannot be one. `192.168.1.10:3000` becomes
 * `http://192.168.1.10:3000`; a path, query or trailing slash is dropped.
 */
export function normalizeServerAddress(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname || url.username || url.password) return null;

  return url.origin;
}

export type ServerProbe =
  | { ok: true; mode: 'cloud' | 'school'; addresses: string[] }
  | { ok: false; reason: 'unreachable' | 'not-ecolinga' };

/**
 * Whether an EcoLinga API answers at `origin`: its public capabilities route
 * must say so. Anything else (no answer, another site, an old version) fails.
 */
export async function probeServer(
  origin: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 5_000,
): Promise<ServerProbe> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(`${origin}/api/capabilities`, {
      signal: controller.signal,
    });
    if (!response.ok) return { ok: false, reason: 'not-ecolinga' };

    const body = (await response.json().catch(() => null)) as {
      data?: { service?: unknown; mode?: unknown; addresses?: unknown };
    } | null;
    const data = body?.data;
    if (data?.service !== 'ecolinga' || (data.mode !== 'cloud' && data.mode !== 'school')) {
      return { ok: false, reason: 'not-ecolinga' };
    }
    const addresses = Array.isArray(data.addresses)
      ? data.addresses.filter((a): a is string => typeof a === 'string')
      : [];
    return { ok: true, mode: data.mode, addresses };
  } catch {
    return { ok: false, reason: 'unreachable' };
  } finally {
    clearTimeout(timer);
  }
}
