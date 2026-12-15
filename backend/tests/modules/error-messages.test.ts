import { readFileSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

/** The quoted names of a `type X = | 'A' | 'B'` union. */
function unionOf(source: string, name: string): string[] {
  const start = source.indexOf(`type ${name}`);
  const end = source.indexOf(';', start);
  return [...source.slice(start, end).matchAll(/'([A-Z_]+)'/g)].map((m) => m[1]!);
}

const friendly = read('frontend/src/shared/lib/errors/friendlyError.ts');
const codeKeys = new Map(
  [...friendly.split('const KEY_OF_STATUS')[0]!.matchAll(/^\s*([A-Z_]+): '([a-zA-Z]+)',$/gm)].map(
    (m) => [m[1]!, m[2]!],
  ),
);
const statusKeys = [
  ...friendly
    .split('const KEY_OF_STATUS')[1]!
    .split('/**')[0]!
    .matchAll(/: '([a-zA-Z]+)',/g),
].map((m) => m[1]!);
const generalKeys = ['unknown', 'network', 'server'];

/**
 * What the person reads when the server refuses is written in the frontend, by
 * the code of the error. A code added to the backend without its sentence would
 * leave the screen with a vague one.
 */
describe('the plain-language messages of the errors', () => {
  const codes = [
    ...unionOf(read('backend/src/shared/errors/app-error.ts'), 'ErrorCode'),
    ...unionOf(read('packages/documents/src/errors.ts'), 'DocumentErrorCode'),
    // Sent by the error handler for a database refusal.
    'PERIOD_CLOSED',
    'AT_SCHOOL',
  ];

  it('knows every code the server can send', () => {
    const unknown = [...new Set(codes)].filter((code) => !codeKeys.has(code));
    expect(unknown).toEqual([]);
  });

  it.each(['fr', 'en', 'ru', 'ln'])('has a sentence for each of them in %s', (locale) => {
    const texts = JSON.parse(read(`frontend/src/shared/config/locales/${locale}.json`)).apiErrors;
    const needed = new Set([...codeKeys.values(), ...statusKeys, ...generalKeys]);
    const missing = [...needed].filter((key) => typeof texts[key] !== 'string' || !texts[key]);
    expect(missing).toEqual([]);
  });
});
