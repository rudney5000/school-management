import { createHmac, timingSafeEqual } from 'crypto';

/**
 * What a storage URL lets its holder do, for how long. It plays the part of an
 * S3 presigned URL for the disk storage: the API signs it, and checks it when
 * the browser comes back with it, without any session.
 */
export type StorageGrant =
  | { op: 'put'; key: string; mimeType: string; size?: number; expiresAt: number }
  | { op: 'get'; key: string; filename?: string; expiresAt: number };

export class InvalidStorageToken extends Error {}

const b64url = (bytes: Buffer | string) => Buffer.from(bytes).toString('base64url');

/**
 * Signs and checks storage grants. The key is derived from the JWT secret (so
 * a school's server has no extra secret to set up), with its own label so a
 * grant can never pass for a session token or the reverse.
 */
export class StorageTokenSigner {
  private readonly key: Buffer;

  constructor(secret: string) {
    this.key = createHmac('sha256', secret).update('ecolinga:storage-url:v1').digest();
  }

  sign(grant: StorageGrant): string {
    const payload = b64url(JSON.stringify(grant));
    return `${payload}.${this.mac(payload)}`;
  }

  /** The grant a token carries, or InvalidStorageToken if forged, altered, expired or not for `op`. */
  verify<Op extends StorageGrant['op']>(
    token: string,
    op: Op,
    now = Date.now(),
  ): Extract<StorageGrant, { op: Op }> {
    const [payload, mac, ...rest] = token.split('.');
    if (!payload || !mac || rest.length > 0) throw new InvalidStorageToken('malformed');

    const expected = Buffer.from(this.mac(payload));
    const given = Buffer.from(mac);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
      throw new InvalidStorageToken('bad signature');
    }

    let grant: StorageGrant;
    try {
      grant = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as StorageGrant;
    } catch {
      throw new InvalidStorageToken('malformed');
    }
    if (grant.op !== op) throw new InvalidStorageToken('wrong operation');
    if (!(grant.expiresAt > now)) throw new InvalidStorageToken('expired');

    return grant as Extract<StorageGrant, { op: Op }>;
  }

  private mac(payload: string): string {
    return createHmac('sha256', this.key).update(payload).digest('base64url');
  }
}
