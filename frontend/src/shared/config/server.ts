import { isTauri } from '@tauri-apps/api/core';
import { normalizeServerAddress } from '@shared/lib/server-address';

/**
 * Which API this app talks to (ADR-013 D5): the cloud, built in at compile
 * time, or a school's server chosen on this workstation. Only the desktop app
 * can choose; the web version always uses the cloud (ADR-010 D6).
 *
 * Read once when the app starts: changing server signs out and reloads, so the
 * API client, the session renewal and the chat never mix two servers.
 */
const SERVER_KEY = 'ecolinga.server';

const CLOUD_API_URL: string = import.meta.env.VITE_API_URL || '/api';
const CLOUD_WS_URL: string = import.meta.env.VITE_WS_URL ?? 'http://localhost:3000';

/** Session keys, which belong to one server: never carried to another. */
const SESSION_KEYS = [
  'accessToken',
  'refreshToken',
  'role',
  'email',
  'phone',
  'username',
  'userId',
  'schoolId',
  'subSchoolId',
];

export const canChooseServer = (): boolean => isTauri();

/** The school server's origin saved on this workstation, or null for the cloud. */
export function chosenSchoolServer(): string | null {
  if (!canChooseServer()) return null;
  try {
    const saved = localStorage.getItem(SERVER_KEY);
    return saved ? normalizeServerAddress(saved) : null;
  } catch {
    return null;
  }
}

export const apiBaseUrl = (): string => {
  const school = chosenSchoolServer();
  return school ? `${school}/api` : CLOUD_API_URL;
};

export const chatServerUrl = (): string => chosenSchoolServer() ?? CLOUD_WS_URL;

/**
 * Switches this workstation to a school's server (`origin`) or back to the
 * cloud (null), signs out and restarts the app on it.
 */
export function switchServer(origin: string | null): void {
  if (origin) localStorage.setItem(SERVER_KEY, origin);
  else localStorage.removeItem(SERVER_KEY);
  SESSION_KEYS.forEach((key) => localStorage.removeItem(key));
  window.location.reload();
}
