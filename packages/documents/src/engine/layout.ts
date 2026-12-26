import { z } from 'zod';

/**
 * A template layout: the page, the theme and a list of blocks, top to bottom.
 * Every object is strict, so a misspelled property is rejected instead of
 * being silently ignored. Lengths are in millimetres, font sizes in points.
 */

export const LAYOUT_FORMAT = 1;

const assetRef = z
  .string()
  .regex(
    /^asset:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    'expected asset:<uuid>',
  );

const align = z.enum(['left', 'center', 'right']);
const color = z.enum(['text', 'primary', 'accent', 'muted', 'white']);
const hexColor = z.string().regex(/^#[0-9a-f]{6}$/i, 'expected #rrggbb');
const mm = (max: number) => z.number().min(0).max(max);

/**
 * A field of a template: a yellow zone filled when a document is issued.
 * `source` says where the value comes from; v1 only knows manual entry, the
 * module data (student, class…) will come as other sources.
 */
export const fieldSchema = z
  .object({
    key: z.string().regex(/^[a-z][a-zA-Z0-9_]{0,39}$/, 'expected a short identifier'),
    label: z.string().trim().min(1).max(80),
    type: z.enum(['text', 'longText', 'date', 'number']).default('text'),
    required: z.boolean().default(true),
    source: z.enum(['manual']).default('manual'),
  })
  .strict();

export type FieldDefinition = z.output<typeof fieldSchema>;

const textAlign = z.enum(['left', 'center', 'right', 'justify']).nullable().optional();
const mark = z.object({ type: z.enum(['bold', 'italic', 'underline']) }).strict();
const marks = z.array(mark).max(3).optional();

/** Inline content of the rich text, in the shape TipTap produces. */
const inlineNode = z.discriminatedUnion('type', [
  z.object({ type: z.literal('text'), text: z.string().min(1), marks }).strict(),
  z
    .object({
      type: z.literal('field'),
      attrs: z.object({ key: z.string().min(1) }).strict(),
      marks,
    })
    .strict(),
  z
    .object({
      type: z.literal('variable'),
      /** A value of the payload, as in `{{student.fullName}}`. */
      attrs: z.object({ path: z.string().regex(/^[a-zA-Z][\w.]*$/) }).strict(),
      marks,
    })
    .strict(),
  z.object({ type: z.literal('hardBreak'), marks }).strict(),
]);

const richTextNode = z.discriminatedUnion('type', [
  z
    .object({
      type: z.literal('paragraph'),
      attrs: z.object({ textAlign }).strict().optional(),
      content: z.array(inlineNode).optional(),
    })
    .strict(),
  z
    .object({
      type: z.literal('heading'),
      attrs: z
        .object({ level: z.union([z.literal(1), z.literal(2), z.literal(3)]), textAlign })
        .strict(),
      content: z.array(inlineNode).optional(),
    })
    .strict(),
]);

export type RichTextNode = z.output<typeof richTextNode>;
export type InlineNode = z.output<typeof inlineNode>;

const headerLine = z
  .object({
    text: z.string().min(1),
    size: z.number().min(5).max(40).optional(),
    bold: z.boolean().optional(),
    color: color.optional(),
  })
  .strict();

const panelRow = z.discriminatedUnion('kind', [
  /** A shaded label and its value: "Absences | 2 jours". */
  z.object({ kind: z.literal('field'), label: z.string().min(1), value: z.string() }).strict(),
  z
    .object({
      kind: z.literal('text'),
      text: z.string(),
      size: z.number().min(5).max(30).optional(),
      bold: z.boolean().optional(),
      align: align.optional(),
    })
    .strict(),
  /** An empty square to tick by hand, and its text. */
  z.object({ kind: z.literal('check'), text: z.string().min(1) }).strict(),
  /** A word in an oval, such as the mention. */
  z.object({ kind: z.literal('pill'), text: z.string().min(1) }).strict(),
]);

export type PanelRow = z.output<typeof panelRow>;

const panelSchema = z
  .object({
    title: z.string().optional(),
    /** `dark` is a strip in the colour of the school with white text, `light` a grey one. */
    titleStyle: z.enum(['dark', 'light']).default('dark'),
    logo: assetRef.optional(),
    /** The logo of the campus issuing the document, wherever it is printed. */
    schoolLogo: z.boolean().optional(),
    /** Share of the line this box takes, next to the others. */
    width: z.number().min(1).max(10).default(1),
    rounded: z.boolean().default(false),
    rows: z.array(panelRow).max(20).default([]),
  })
  .strict();

const tableColumn = z
  .object({
    /** The heading of the column; it may use the variables of the document. */
    header: z.string(),
    /** A value of each row: `class`, or `enrolled.girls` for an object inside the row. */
    path: z.string().regex(/^[a-zA-Z0-9][\w.]*$/, 'expected a path inside a row'),
    /** Formatters after the value, as in a variable: `number`, `money:FC`, `number|default:—`. */
    format: z.string().max(80).optional(),
    align: align.default('left'),
    /** Share of the line this column takes next to the others. */
    width: z.number().min(0.3).max(10).default(1),
    bold: z.boolean().optional(),
  })
  .strict();

const tableGroup = z
  .object({
    label: z.string(),
    /** How many columns it covers, from the left, one group after the other. */
    span: z.number().int().min(1).max(40),
  })
  .strict();

export const blockSchemas = {
  header: z
    .object({
      type: z.literal('header'),
      logo: assetRef.optional(),
      /** The logo of the campus that issues the document, whichever campus it is. */
      schoolLogo: z.boolean().optional(),
      align: align.default('center'),
      /** Coloured band across the full page width, text in white. */
      band: z.boolean().default(false),
      lines: z.array(headerLine).min(1).max(8),
    })
    .strict(),
  title: z
    .object({
      type: z.literal('title'),
      text: z.string().min(1),
      subtitle: z.string().optional(),
      size: z.number().min(8).max(40).default(16),
      color: color.default('primary'),
      align: align.default('center'),
      /** `filled` is a box in the colour of the school with white text, `outlined` a ruled one. */
      box: z.enum(['none', 'filled', 'outlined']).default('none'),
      /** Text at the right of the box, on the same line as the title ("Année scolaire : 2026-2027"). */
      aside: z.string().optional(),
    })
    .strict(),
  text: z
    .object({
      type: z.literal('text'),
      /** Paragraphs are separated by a blank line; `**bold**` marks bold words. */
      text: z.string().min(1),
      align: z.enum(['left', 'center', 'right', 'justify']).default('left'),
      size: z.number().min(6).max(24).optional(),
    })
    .strict(),
  /** Free text written in the editor: paragraphs, headings, bold, italic, underline, fields and variables. */
  richText: z
    .object({
      type: z.literal('richText'),
      content: z.array(richTextNode).min(1).max(400),
    })
    .strict(),
  infoGrid: z
    .object({
      type: z.literal('infoGrid'),
      columns: z.number().int().min(1).max(4).default(2),
      /** Light grey background behind the grid. */
      band: z.boolean().default(false),
      /** `table` rules every row and shades the label cells, as in an identity box. */
      style: z.enum(['plain', 'table']).default('plain'),
      items: z
        .array(z.object({ label: z.string().min(1), value: z.string() }).strict())
        .min(1)
        .max(16),
    })
    .strict(),
  image: z
    .object({
      type: z.literal('image'),
      asset: assetRef,
      width: mm(190).default(40),
      align: align.default('center'),
    })
    .strict(),
  spacer: z.object({ type: z.literal('spacer'), height: mm(150) }).strict(),
  gradesTable: z
    .object({
      type: z.literal('gradesTable'),
      columns: z
        .array(
          z.enum([
            'course',
            'score',
            'max',
            'coefficient',
            'points',
            // The detail of a Congolese card, out of 20 (see the bulletin payload).
            'continuous',
            'composition',
            'average',
            'classAverage',
            'weighted',
            'rank',
            'appreciation',
          ]),
        )
        .min(1)
        .refine((cols) => new Set(cols).size === cols.length, 'duplicate column'),
      labels: z
        .object({
          course: z.string(),
          score: z.string(),
          max: z.string(),
          coefficient: z.string(),
          points: z.string(),
          total: z.string(),
          percent: z.string(),
          rank: z.string(),
          continuous: z.string(),
          composition: z.string(),
          average: z.string(),
          classAverage: z.string(),
          weighted: z.string(),
          appreciation: z.string(),
          /** The first cell of the totals row. */
          totalsLabel: z.string(),
          /** "MOY. PÉRIODE", before the average of the term in the totals row. */
          periodAverage: z.string(),
        })
        .partial()
        .strict()
        .optional(),
      showTotals: z.boolean().default(true),
      showRank: z.boolean().default(true),
      /** The name of the teacher under each course, in small type. */
      showTeacher: z.boolean().default(false),
      /** Ruled cells, as on a printed card. */
      bordered: z.boolean().default(false),
      /** `light` is a grey head with dark text, `primary` the colour of the school. */
      headerStyle: z.enum(['primary', 'light']).default('primary'),
      /** A last row: the sum of the coefficients and of the points, the average and the rank of the term. */
      totalsRow: z.boolean().default(false),
    })
    .strict(),
  signatures: z
    .object({
      type: z.literal('signatures'),
      /** Line printed above the slots, e.g. "Fait à {{school.city}}, le {{document.issuedAt|date}}". */
      place: z.string().optional(),
      /** Ruled boxes side by side instead of lines: the visa cells of a report card. */
      boxed: z.boolean().default(false),
      /** Height of a box, in millimetres, when `boxed`. */
      height: mm(80).default(28),
      slots: z
        .array(
          z
            .object({
              role: z.string().min(1),
              name: z.string().optional(),
              signature: assetRef.optional(),
              stamp: assetRef.optional(),
              /** The verification QR code of the document, in this box. */
              qr: z.boolean().optional(),
            })
            .strict(),
        )
        .min(1)
        .max(3),
    })
    .strict(),
  /** A table whose rows come from a list of the document (the classes of a summary, the lines of a pay). */
  table: z
    .object({
      type: z.literal('table'),
      /** The list of the document the rows are read from, as the type of document names it. */
      source: z.string().regex(/^[a-zA-Z][\w.]*$/, 'expected a path to a list'),
      columns: z.array(tableColumn).min(1).max(40),
      /** Headings that cover several columns, above the headings of the columns. */
      groups: z.array(tableGroup).max(20).optional(),
      /** An object of the document with the same fields as a row, printed as a last, bold row. */
      total: z
        .string()
        .regex(/^[a-zA-Z][\w.]*$/, 'expected a path to an object')
        .optional(),
      /** What is printed when the list is empty. */
      emptyText: z.string().optional(),
      bordered: z.boolean().default(true),
      headerStyle: z.enum(['primary', 'light']).default('light'),
      size: z.number().min(5).max(14).optional(),
    })
    .strict(),
  panels: z
    .object({
      type: z.literal('panels'),
      /** Space between two boxes, in millimetres. */
      gap: mm(20).default(3),
      panels: z.array(panelSchema).min(1).max(3),
    })
    .strict(),
  qrVerify: z
    .object({
      type: z.literal('qrVerify'),
      position: z.enum(['bottom-left', 'bottom-right', 'inline']).default('bottom-left'),
      size: mm(60).default(22),
      caption: z.string().optional(),
    })
    .strict(),
  watermark: z
    .object({
      type: z.literal('watermark'),
      text: z.string().min(1),
      opacity: z.number().min(0.02).max(0.5).default(0.08),
    })
    .strict(),
} as const;

export type BlockType = keyof typeof blockSchemas;
export const BLOCK_TYPES = Object.keys(blockSchemas) as BlockType[];

export const blockSchema = z.discriminatedUnion('type', [
  blockSchemas.header,
  blockSchemas.title,
  blockSchemas.text,
  blockSchemas.richText,
  blockSchemas.infoGrid,
  blockSchemas.image,
  blockSchemas.spacer,
  blockSchemas.gradesTable,
  blockSchemas.signatures,
  blockSchemas.panels,
  blockSchemas.table,
  blockSchemas.qrVerify,
  blockSchemas.watermark,
]);

export const layoutSchema = z
  .object({
    format: z.literal(LAYOUT_FORMAT),
    page: z
      .object({
        size: z.enum(['A4', 'A5']).default('A4'),
        orientation: z.enum(['portrait', 'landscape']).default('portrait'),
        margins: z
          .object({ top: mm(50), right: mm(50), bottom: mm(50), left: mm(50) })
          .strict()
          .default({ top: 12, right: 12, bottom: 14, left: 12 }),
        /** An image covering the whole page, drawn behind everything (a diploma's ornaments). */
        background: assetRef.optional(),
        /** A frame drawn on every page, `inset` millimetres from the edge of the paper. */
        border: z
          .object({
            color: color.default('primary'),
            width: z.number().min(0.2).max(3).default(0.8),
            inset: mm(40).default(6),
            style: z.enum(['single', 'double']).default('single'),
          })
          .strict()
          .optional(),
      })
      .strict(),
    theme: z
      .object({
        primary: hexColor.default('#1e3a5f'),
        accent: hexColor.default('#c9a227'),
        /** Takes the colour of the school issuing the document in place of `primary`. */
        schoolColor: z.boolean().default(false),
        font: z.enum(['NotoSans', 'NotoSerif']).default('NotoSans'),
        fontSize: z.number().min(6).max(16).default(10),
      })
      .strict(),
    /**
     * A line at the foot of every page. `{{page}}` and `{{pages}}` give the page number and the
     * count of pages, next to any variable of the document ("Imprimé le {{document.issuedAt|date}}").
     */
    footer: z
      .object({
        left: z.string().max(200).optional(),
        center: z.string().max(200).optional(),
        right: z.string().max(200).optional(),
        size: z.number().min(5).max(12).default(7.5),
        /** A thin line above the texts. */
        line: z.boolean().default(true),
      })
      .strict()
      .optional(),
    /** The fields the rich text refers to, filled at issue time. */
    fields: z.array(fieldSchema).max(50).default([]),
    blocks: z.array(blockSchema).min(1).max(60),
  })
  .strict();

/** A layout as stored (defaults may be missing). */
export type LayoutInput = z.input<typeof layoutSchema>;
/** A layout after validation, with every default filled in. */
export type Layout = z.output<typeof layoutSchema>;
export type Block = z.output<typeof blockSchema>;
export type BlockOf<T extends BlockType> = Extract<Block, { type: T }>;

/** Every text of a block that may contain `{{variables}}`, with its JSON path inside the block. */
export function blockTexts(block: Block): Array<{ path: string; text: string }> {
  switch (block.type) {
    case 'header':
      return block.lines.map((line, i) => ({ path: `lines.${i}.text`, text: line.text }));
    case 'title':
      return [
        { path: 'text', text: block.text },
        ...(block.subtitle ? [{ path: 'subtitle', text: block.subtitle }] : []),
        ...(block.aside ? [{ path: 'aside', text: block.aside }] : []),
      ];
    case 'text':
      return [{ path: 'text', text: block.text }];
    case 'infoGrid':
      return block.items.flatMap((item, i) => [
        { path: `items.${i}.label`, text: item.label },
        { path: `items.${i}.value`, text: item.value },
      ]);
    case 'signatures':
      return [
        ...(block.place ? [{ path: 'place', text: block.place }] : []),
        ...block.slots.flatMap((slot, i) => [
          { path: `slots.${i}.role`, text: slot.role },
          ...(slot.name ? [{ path: `slots.${i}.name`, text: slot.name }] : []),
        ]),
      ];
    case 'table':
      return [
        ...block.columns.map((column, i) => ({ path: `columns.${i}.header`, text: column.header })),
        ...(block.groups ?? []).map((group, i) => ({
          path: `groups.${i}.label`,
          text: group.label,
        })),
        ...(block.emptyText ? [{ path: 'emptyText', text: block.emptyText }] : []),
      ];
    case 'panels':
      return block.panels.flatMap((panel, p) => [
        ...(panel.title ? [{ path: `panels.${p}.title`, text: panel.title }] : []),
        ...panel.rows.flatMap((row, r) => {
          const at = `panels.${p}.rows.${r}`;
          return row.kind === 'field'
            ? [
                { path: `${at}.label`, text: row.label },
                { path: `${at}.value`, text: row.value },
              ]
            : [{ path: `${at}.text`, text: row.text }];
        }),
      ]);
    case 'qrVerify':
      return block.caption ? [{ path: 'caption', text: block.caption }] : [];
    case 'watermark':
      return [{ path: 'text', text: block.text }];
    // Rich text is printed as written; only its variable nodes read the payload.
    case 'richText':
      return block.content.flatMap((node, i) =>
        (node.content ?? []).flatMap((inline, j) =>
          inline.type === 'variable'
            ? [{ path: `content.${i}.content.${j}`, text: `{{${inline.attrs.path}}}` }]
            : [],
        ),
      );
    case 'image':
    case 'spacer':
    case 'gradesTable':
      return [];
  }
}

/** The texts of the foot of the page, with their JSON path inside the layout. */
export function footerTexts(layout: Layout): Array<{ path: string; text: string }> {
  const footer = layout.footer;
  if (!footer) return [];
  return (['left', 'center', 'right'] as const).flatMap((side) =>
    footer[side] ? [{ path: `footer.${side}`, text: footer[side]! }] : [],
  );
}

/** The page-number variables a footer may use, next to the variables of the document. */
export const FOOTER_VARIABLES: readonly string[] = ['page', 'pages'];

/** Every field key a rich text block points to, with its JSON path inside the block. */
export function blockFieldRefs(block: Block): Array<{ path: string; key: string }> {
  if (block.type !== 'richText') return [];
  return block.content.flatMap((node, i) =>
    (node.content ?? []).flatMap((inline, j) =>
      inline.type === 'field' ? [{ path: `content.${i}.content.${j}`, key: inline.attrs.key }] : [],
    ),
  );
}

/** Every `asset:<uuid>` a block points to, with its JSON path inside the block. */
export function blockAssets(block: Block): Array<{ path: string; ref: string }> {
  switch (block.type) {
    case 'header':
      return block.logo ? [{ path: 'logo', ref: block.logo }] : [];
    case 'image':
      return [{ path: 'asset', ref: block.asset }];
    case 'signatures':
      return block.slots.flatMap((slot, i) => [
        ...(slot.signature ? [{ path: `slots.${i}.signature`, ref: slot.signature }] : []),
        ...(slot.stamp ? [{ path: `slots.${i}.stamp`, ref: slot.stamp }] : []),
      ]);
    case 'panels':
      return block.panels.flatMap((panel, i) =>
        panel.logo ? [{ path: `panels.${i}.logo`, ref: panel.logo }] : [],
      );
    default:
      return [];
  }
}

/** The images of the page itself (its background), with their JSON path inside the layout. */
export function pageAssets(layout: {
  page?: { background?: string };
}): Array<{ path: string; ref: string }> {
  const background = layout.page?.background;
  return typeof background === 'string' ? [{ path: 'page.background', ref: background }] : [];
}

export const assetIdOf = (ref: string) => ref.slice('asset:'.length);

/** The key under which the logo of the issuing campus is handed to the renderer. */
export const SCHOOL_LOGO = 'school-logo';

/** Whether a header of this layout asks for the logo of the issuing campus. */
export function usesSchoolLogo(layout: unknown): boolean {
  const blocks = (layout as { blocks?: unknown })?.blocks;
  return (
    Array.isArray(blocks) &&
    blocks.some((block) => {
      const type = (block as { type?: unknown })?.type;
      if (type === 'header') return (block as { schoolLogo?: unknown }).schoolLogo === true;
      if (type !== 'panels') return false;
      const panels = (block as { panels?: unknown }).panels;
      return (
        Array.isArray(panels) &&
        panels.some((panel) => (panel as { schoolLogo?: unknown })?.schoolLogo === true)
      );
    })
  );
}
