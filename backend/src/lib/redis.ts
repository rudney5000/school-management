import Redis from 'ioredis';
import { env } from '@/config/env';

export const redisClient = new Redis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  password: env.REDIS_PASSWORD,
  tls: env.REDIS_TLS ? {} : undefined,
  // Importing the app under test must not open a socket to a Redis that the
  // test environment does not run.
  lazyConnect: env.NODE_ENV === 'test',
  // Redis only serves the chat (Socket.IO adapter, presence, typing). If it is
  // unreachable, commands wait for it to come back instead of failing after a
  // few retries: those failures land in promises the Socket.IO adapter never
  // handles, and an unhandled rejection stops the whole API.
  maxRetriesPerRequest: null,
});

/** Logs Redis errors once per kind of failure, so an outage does not flood the logs. */
export function logRedisErrors(client: Redis, name: string): void {
  let lastCode: string | undefined;
  client.on('connect', () => {
    lastCode = undefined;
    console.log(`✓ Redis connected (${name})`);
  });
  client.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === lastCode) return;
    lastCode = err.code;
    console.error(`✗ Redis error (${name}): ${err.code ?? ''} ${err.message}`);
  });
}

logRedisErrors(redisClient, 'main');
