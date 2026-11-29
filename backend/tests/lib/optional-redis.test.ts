import { createServer } from 'http';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * A school's local server runs without Redis (ADR-010 D7). The modules read
 * the environment when imported, so each test imports them afresh.
 */
async function withoutRedis() {
  vi.resetModules();
  vi.stubEnv('REDIS_HOST', '');
  delete process.env.REDIS_HOST;
  return {
    redis: await import('@/lib/redis'),
    socket: await import('@/socket/socket'),
  };
}

describe('running without Redis', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('creates no Redis client when REDIS_HOST is not set', async () => {
    const { redis } = await withoutRedis();

    expect(redis.redisClient).toBeNull();
  });

  it('fails clearly for a feature that needs Redis', async () => {
    const { redis } = await withoutRedis();

    expect(() => redis.requireRedis('One-time codes')).toThrow(
      'One-time codes needs Redis: set REDIS_HOST',
    );
  });

  it('keeps the chat on the in-memory Socket.IO adapter', async () => {
    const { socket } = await withoutRedis();
    const httpServer = createServer();

    const io = socket.initSocketServer(httpServer);
    try {
      expect(io.of('/').adapter.constructor.name).toBe('Adapter');
    } finally {
      await io.close();
    }
  });

  it('still uses Redis, and its adapter, when REDIS_HOST is set', async () => {
    vi.resetModules();
    const redis = await import('@/lib/redis');
    const socket = await import('@/socket/socket');

    expect(redis.redisClient).not.toBeNull();
    const io = socket.initSocketServer(createServer());
    try {
      expect(io.of('/').adapter.constructor.name).not.toBe('Adapter');
    } finally {
      await io.close();
      redis.redisClient!.disconnect();
    }
  });
});
