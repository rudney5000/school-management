import { describe, expect, it } from 'vitest';
import {
  ALL_STARTERS,
  OFFERED_STARTERS,
  STARTERS,
  bulletin,
  bulletinDetailleCd,
  bulletinDetailleCg,
  getDocumentType,
  interpolate,
  renderDocument,
  validateLayout,
} from '../src';
import { usesSchoolLogo } from '../src/engine/layout';

const document = {
  number: 'SJG-BUL-2026-2027-000045',
  issuedAt: '2026-10-13',
  verifyUrl: 'https://app.example.org/verify/0b6a1c1e-0000-4000-8000-000000000000',
  signerName: 'Jean-Pierre Lukusa',
  signerTitle: 'Le Directeur',
};

describe('the detailed report cards a school can pick', () => {
  it('are offered apart from the starters installed in every school', () => {
    expect(OFFERED_STARTERS).toEqual([bulletinDetailleCg, bulletinDetailleCd]);
    expect(ALL_STARTERS).toHaveLength(STARTERS.length + OFFERED_STARTERS.length);
    // A school has one report card: installing a second one would be refused.
    expect(getDocumentType('bulletin').oneTemplatePerScope).toBe(true);
    expect(STARTERS.some((s) => OFFERED_STARTERS.includes(s))).toBe(false);
  });

  it.each(OFFERED_STARTERS)('$name is a valid layout of a bulletin', async (starter) => {
    expect(starter.documentType).toBe('bulletin');
    expect(validateLayout(starter.layout, bulletin).ok).toBe(true);
    const pdf = await renderDocument({
      type: bulletin,
      layout: starter.layout,
      payload: bulletin.sample,
      document,
    });
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
  });

  it('say the motto of their country, and nothing of the other', () => {
    const text = (starter: typeof bulletinDetailleCg) => JSON.stringify(starter.layout);
    expect(text(bulletinDetailleCg)).toContain('Unité • Travail • Progrès');
    expect(text(bulletinDetailleCg)).not.toContain('Justice • Paix • Travail');
    expect(text(bulletinDetailleCd)).toContain('Justice • Paix • Travail');
  });

  it('ask for the logo of the campus, which a box now carries', () => {
    expect(usesSchoolLogo(bulletinDetailleCg.layout)).toBe(true);
    expect(usesSchoolLogo(bulletinOfficielLike())).toBe(false);
  });

  it('still print when the card has no class statistics, no rank or no council record', async () => {
    const payload = {
      ...bulletin.sample,
      rank: null,
      classStats: null,
      mention: null,
      decision: null,
      councilRemark: null,
      student: {
        ...(bulletin.sample as { student: object }).student,
        birthPlace: null,
        address: null,
      },
    };
    const pdf = await renderDocument({
      type: bulletin,
      layout: bulletinDetailleCg.layout,
      payload,
      document,
    });
    expect(Buffer.from(pdf.subarray(0, 5)).toString()).toBe('%PDF-');
  });

  it('reads a value under a null as no value, so that |default can fill it', () => {
    expect(interpolate('{{classStats.max|default:—}}', { classStats: null })).toBe('—');
    expect(interpolate('{{rank.position}}', { rank: null })).toBe('');
    // A path the payload does not have is still a template that disagrees with it.
    expect(() => interpolate('{{nope.max}}', { classStats: null })).toThrow();
  });
});

function bulletinOfficielLike() {
  return { blocks: [{ type: 'panels', panels: [{ rows: [] }] }] };
}
