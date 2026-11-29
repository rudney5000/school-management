import { createHash, randomBytes, randomInt } from 'crypto';

/** No 0/O, 1/I/L, so a code read aloud or copied by hand stays right. */
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 10;

/** Only hashes are stored: a leaked database gives no usable code or token. */
export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

/** A one-time activation code, `K7QM4-XPA2N`: about 49 bits, short-lived and single-use. */
export function newActivationCode(): string {
  const chars = Array.from(
    { length: CODE_LENGTH },
    () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)],
  );
  return `${chars.slice(0, 5).join('')}-${chars.slice(5).join('')}`;
}

/** The code as typed (any case, spaces or dashes) reduced to what was generated. */
export function normalizeActivationCode(input: string): string {
  const clean = input.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return clean.length === CODE_LENGTH ? `${clean.slice(0, 5)}-${clean.slice(5)}` : clean;
}

/** A server's token: 256 random bits, given once, at activation. */
export const newServerToken = (): string => randomBytes(32).toString('base64url');
