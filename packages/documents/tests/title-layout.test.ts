import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bulletin, renderDocument, type LayoutInput } from '../src';

const document = {
  number: 'SJG-BUL-2025-2026-000045',
  issuedAt: '2025-12-19',
  verifyUrl: 'https://app.example.org/verify/0b6a1c1e-0000-4000-8000-000000000000',
};

// poppler reads where a word sits on the page; without it the check cannot be made.
const hasPdftotext = spawnSync('pdftotext', ['-v']).error === undefined;

/** Where each word of the page sits: top and bottom, in points. */
function wordBoxes(pdf: Uint8Array): Map<string, { top: number; bottom: number }> {
  const dir = mkdtempSync(join(tmpdir(), 'title-layout-'));
  const file = join(dir, 'page.pdf');
  writeFileSync(file, pdf);
  const html = spawnSync('pdftotext', ['-bbox', file, '-'], { encoding: 'utf8' }).stdout;
  return new Map(
    [...html.matchAll(/yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)">([^<]+)</g)].map((m) => [
      m[3]!,
      { top: Number(m[1]), bottom: Number(m[2]) },
    ]),
  );
}

describe('a title and what follows it', () => {
  it.skipIf(!hasPdftotext)(
    'a plain title takes its own height: the text after it does not print over it',
    async () => {
      const layout: LayoutInput = {
        format: 1,
        page: {},
        theme: {},
        blocks: [
          { type: 'title', text: 'TITRE', size: 34 },
          { type: 'text', text: 'Paragraphe' },
          {
            type: 'gradesTable',
            columns: ['course', 'score'],
          },
        ] as LayoutInput['blocks'],
      };
      const boxes = wordBoxes(
        await renderDocument({ type: bulletin, layout, payload: bulletin.sample, document }),
      );
      expect(boxes.get('TITRE')!.bottom).toBeLessThanOrEqual(boxes.get('Paragraphe')!.top);
    },
  );
});
