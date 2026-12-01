import request from 'supertest';
import type { Application } from 'express';

/** Plays the cloud for a sender: each call goes through the real routes. */
export function cloudFetch(app: Application): typeof fetch {
  return (async (url: string, init: RequestInit = {}) => {
    const { pathname, search } = new URL(url);
    // Nothing for the school to take in: this one database is both sides here.
    if (pathname.endsWith('/changes')) return Response.json({ data: { changes: [] } });
    const method = (init.method ?? 'GET').toLowerCase() as 'get' | 'put' | 'post';
    let call = request(app)[method](`${pathname}${search}`);
    for (const [name, value] of Object.entries((init.headers ?? {}) as Record<string, string>)) {
      call = call.set(name, value);
    }
    const res = await call
      .send(init.body as string | Buffer | undefined)
      .buffer(true)
      .parse((r, done) => {
        const chunks: Buffer[] = [];
        r.on('data', (chunk: Buffer) => chunks.push(chunk));
        r.on('end', () => done(null, Buffer.concat(chunks)));
      });
    const body = res.status === 204 ? null : new Uint8Array(res.body as Buffer);
    return new Response(body, {
      status: res.status,
      headers: { 'content-type': res.headers['content-type'] ?? 'application/json' },
    });
  }) as typeof fetch;
}
