import { describe, expect, it } from 'vitest';
import {
  bulletin,
  bulletinOfficielRdc,
  renderDocument,
  validateLayout,
  type LayoutInput,
} from '../src';
import { createContext } from '../src/blocks/context';
import { contrastOf, inkOf, readableOn } from '../src/engine/colors';
import { layoutSchema, SCHOOL_LOGO, usesSchoolLogo } from '../src/engine/layout';
import { loadLayoutAssets } from '../src/templates/template-service';
import { MemoryAssetStore } from '../src/testing';

const document = { number: 'SJG-BUL-1', issuedAt: '2026-12-22', verifyUrl: 'https://app.test/v/1' };

// A 1x1 transparent PNG.
const PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
);
const logo = { data: PNG, mime: 'image/png' };

/** The starter report card, as a school that follows neither its colour nor its logo would have it. */
const withHeader = (extra: object, theme: object = {}): LayoutInput => ({
  ...bulletinOfficielRdc.layout,
  theme: { ...bulletinOfficielRdc.layout.theme, schoolColor: false, ...theme },
  blocks: bulletinOfficielRdc.layout.blocks.map((block) =>
    block.type === 'header' ? { ...block, schoolLogo: false, ...extra } : block,
  ),
});

const contextOf = (layout: LayoutInput, school: object = {}, assets = new Map()) =>
  createContext({
    layout: layoutSchema.parse(layout),
    variables: { school },
    assets,
    qrDataUrl: '',
  });

describe('colours that people choose', () => {
  it('prints white on a dark fill and dark on a light one', () => {
    expect(readableOn('#1e3a5f')).toBe('#ffffff');
    expect(readableOn('#ffd60a')).toBe('#1a1a1a');
  });

  it('darkens a light colour until it reads as text, and leaves a dark one alone', () => {
    expect(contrastOf(inkOf('#ffd60a'), '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(inkOf('#1e3a5f')).toBe('#1e3a5f');
  });
});

describe('a band in the school colour', () => {
  const render = (color: string) =>
    renderDocument({
      type: bulletin,
      layout: withHeader({ band: true }, { schoolColor: true }),
      payload: { ...bulletin.sample, school: { ...bulletin.sample.school, color } },
      document,
    });

  it('renders on a light colour as well as on a dark one', async () => {
    for (const color of ['#ffd60a', '#2e7d32', '#ffffff', '#000000']) {
      expect(Buffer.from((await render(color)).subarray(0, 5)).toString(), color).toBe('%PDF-');
    }
  });
});

describe('the school colour', () => {
  it('replaces the template colour when the theme asks for it', () => {
    const ctx = contextOf(withHeader({}, { schoolColor: true }), { color: '#2e7d32' });

    expect(ctx.colors.primary).toBe('#2e7d32');
    expect(ctx.colors.onPrimary).toBe('#ffffff');
  });

  it('is followed by the starter report card', () => {
    const ctx = contextOf(bulletinOfficielRdc.layout, { color: '#2e7d32' });

    expect(ctx.colors.primary).toBe('#2e7d32');
  });

  it('keeps the template colour otherwise, or when the school has none or a malformed one', () => {
    expect(contextOf(withHeader({}), { color: '#2e7d32' }).colors.primary).toBe('#1e3a5f');
    const follows = withHeader({}, { schoolColor: true });
    expect(contextOf(follows, {}).colors.primary).toBe('#1e3a5f');
    expect(contextOf(follows, { color: 'green; x' }).colors.primary).toBe('#1e3a5f');
  });

  it('is accepted in a template, and refused when it is not a flag', () => {
    expect(validateLayout(withHeader({}, { schoolColor: true }), bulletin).ok).toBe(true);
    expect(validateLayout(withHeader({}, { schoolColor: 'yes' }), bulletin).ok).toBe(false);
  });
});

describe('the school logo', () => {
  const layout = withHeader({ schoolLogo: true });

  it('is asked for by a header, and only by a header', () => {
    expect(usesSchoolLogo(layout)).toBe(true);
    expect(usesSchoolLogo(withHeader({}))).toBe(false);
    // The starter report card prints it: a new school has its logo on its documents at once.
    expect(usesSchoolLogo(bulletinOfficielRdc.layout)).toBe(true);
    expect(validateLayout(layout, bulletin).ok).toBe(true);
  });

  it('is loaded for the campus issuing the document, and for no other', async () => {
    const assets = new MemoryAssetStore();
    assets.logos.set('campus-a', logo);

    expect((await loadLayoutAssets(assets, 'school', layout, 'campus-a')).get(SCHOOL_LOGO)).toEqual(
      logo,
    );
    expect((await loadLayoutAssets(assets, 'school', layout, 'campus-b')).has(SCHOOL_LOGO)).toBe(
      false,
    );
    expect((await loadLayoutAssets(assets, 'school', layout, null)).has(SCHOOL_LOGO)).toBe(false);
    // A template that does not print it costs no lookup.
    expect((await loadLayoutAssets(assets, 'school', withHeader({}), 'campus-a')).size).toBe(0);
  });

  it('is drawn when the campus has one, and the document still renders when it has none', async () => {
    const images = (pdf: Uint8Array) =>
      (
        Buffer.from(pdf)
          .toString('latin1')
          .match(/\/Subtype \/Image/g) ?? []
      ).length;
    const render = (assets: Map<string, typeof logo>) =>
      renderDocument({ type: bulletin, layout, payload: bulletin.sample, document, assets });

    const withLogo = await render(new Map([[SCHOOL_LOGO, logo]]));
    const without = await render(new Map());

    expect(images(withLogo)).toBeGreaterThan(images(without));
    expect(Buffer.from(without.subarray(0, 5)).toString()).toBe('%PDF-');
  });
});
