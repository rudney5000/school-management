import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const frontend = path.resolve(__dirname, '../../../frontend/src');

function sourcesOf(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    if (statSync(file).isDirectory()) return name === 'locales' ? [] : sourcesOf(file);
    return /\.(ts|tsx)$/.test(name) ? [file] : [];
  });
}

const messages: Record<string, unknown> = JSON.parse(
  readFileSync(path.join(frontend, 'shared/config/locales/fr.json'), 'utf8'),
);

const valueOf = (key: string): unknown =>
  key
    .split('.')
    .reduce<unknown>(
      (node, part) =>
        node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined,
      messages,
    );

const PLURALS = ['_zero', '_one', '_few', '_many', '_other'];

/**
 * `t('some.key')` shows "some.key" itself when the key is missing: a person then
 * reads a technical word on a button. French is the language every other falls back
 * to, so a key used in the code must exist there. A call that gives its own default
 * text (`t('key', 'Text')`) is allowed.
 */
describe('the translation keys used by the frontend', () => {
  it('all exist in the French messages', () => {
    const call =
      /(?<![A-Za-z0-9_.])(?:t|i18n\.t)\(\s*['"]([A-Za-z0-9_.-]+)['"]\s*(,\s*[^)]{0,120})?/g;
    const missing = new Set<string>();

    for (const file of sourcesOf(frontend)) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(call)) {
        const [, key, rest = ''] = match;
        const hasDefault = /^,\s*['"`]/.test(rest) || rest.includes('defaultValue');
        const known =
          valueOf(key!) !== undefined ||
          PLURALS.some((suffix) => valueOf(key + suffix) !== undefined);
        if (!known && !hasDefault) missing.add(`${key}  (${path.relative(frontend, file)})`);
      }
    }

    expect([...missing].sort()).toEqual([]);
  });
});
