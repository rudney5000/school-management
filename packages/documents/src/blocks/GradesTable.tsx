import { Text, View } from '@react-pdf/renderer';
import type { BulletinPayload } from '../document-types/bulletin';
import type { BlockOf } from '../engine/layout';
import { FORMATTERS } from '../engine/variables';
import { mm, type RenderContext } from './context';

const DEFAULT_LABELS = {
  course: 'Cours',
  score: 'Note',
  max: 'Max',
  coefficient: 'Coef.',
  points: 'Points',
  total: 'Total',
  percent: 'Pourcentage',
  rank: 'Rang',
  continuous: 'Moy. classe',
  composition: 'Composition',
  average: 'Moy.',
  classAverage: 'Moy. de la classe',
  weighted: 'Total',
  appreciation: 'Appréciation',
  totalsLabel: 'TOTAUX',
  periodAverage: 'MOY. PÉRIODE',
};

type Column = BlockOf<'gradesTable'>['columns'][number];
type Row = BulletinPayload['rows'][number];

const formatNumber = (n: number) => String(FORMATTERS.number!(n, undefined));

/** Two decimals, as an average is printed: `17,5` is `17,50`. */
const fixed = (n: number | null | undefined) =>
  n === null || n === undefined ? '—' : n.toFixed(2).replace('.', ',');

const ordinal = (n: number) => (n === 1 ? '1er' : `${n}e`);

const CELL: Record<Column, (row: Row) => string> = {
  course: (row) => row.course,
  score: (row) => (row.score === null ? '—' : formatNumber(row.score)),
  max: (row) => formatNumber(row.max),
  coefficient: (row) => formatNumber(row.coefficient),
  points: (row) => (row.score === null ? '—' : formatNumber(row.score * row.coefficient)),
  continuous: (row) => fixed(row.continuous),
  composition: (row) => fixed(row.composition),
  average: (row) => fixed(row.average),
  classAverage: (row) => fixed(row.classAverage),
  weighted: (row) => fixed(row.points),
  rank: (row) => (row.rank ? `${ordinal(row.rank.position)}/${row.rank.of}` : '—'),
  appreciation: (row) => row.appreciation ?? '—',
};

const CENTERED: Column[] = [
  'coefficient',
  'continuous',
  'composition',
  'average',
  'classAverage',
  'weighted',
  'rank',
];
const FLEX: Partial<Record<Column, number>> = { course: 3, appreciation: 2.2 };

const columnStyle = (column: Column) =>
  column === 'course' || column === 'appreciation'
    ? { flex: FLEX[column], textAlign: 'left' as const }
    : { flex: 1, textAlign: CENTERED.includes(column) ? ('center' as const) : ('right' as const) };

/** "Total : 216 / 290  Pourcentage : 74,5 %  Rang : 4 / 38", under the table. */
function TotalsSentence({ block, ctx }: { block: BlockOf<'gradesTable'>; ctx: RenderContext }) {
  const labels = { ...DEFAULT_LABELS, ...block.labels };
  const totals = ctx.value('totals') as BulletinPayload['totals'] | undefined;
  const rank = ctx.value('rank') as BulletinPayload['rank'] | undefined;
  if (!(block.showTotals || block.showRank) || !totals) return null;
  return (
    <Text style={{ marginTop: mm(3) }}>
      {block.showTotals && (
        <>
          <Text style={{ fontWeight: 'bold' }}>{labels.total} : </Text>
          {formatNumber(totals.obtained)} / {formatNumber(totals.max)}
          {'   '}
          <Text style={{ fontWeight: 'bold' }}>{labels.percent} : </Text>
          {formatNumber(totals.percent)} %
        </>
      )}
      {block.showRank && rank && (
        <>
          {'   '}
          <Text style={{ fontWeight: 'bold' }}>{labels.rank} : </Text>
          {rank.position} / {rank.of}
        </>
      )}
    </Text>
  );
}

/**
 * The ruled table of a printed card: a grey or coloured head, a cell per column with its borders,
 * the teacher under the course, and a last row with the term. Kept apart from the plain table so a
 * template made before these options prints exactly as it did.
 */
function RuledGradesTable({ block, ctx }: { block: BlockOf<'gradesTable'>; ctx: RenderContext }) {
  const labels = { ...DEFAULT_LABELS, ...block.labels };
  const rows = (ctx.value('rows') ?? []) as Row[];
  const summary = ctx.value('summary') as BulletinPayload['summary'] | undefined;
  const rank = ctx.value('rank') as BulletinPayload['rank'] | undefined;
  const rule = `0.5pt solid ${ctx.colors.text}`;
  const light = block.headerStyle === 'light';
  const cell = (column: Column, i: number) => ({
    ...columnStyle(column),
    paddingVertical: 3,
    paddingHorizontal: 4,
    ...(i > 0 ? { borderLeft: rule } : {}),
  });
  const columns = block.columns;
  // The totals row: label, coefficient and points under their columns, the term in one cell for the rest.
  const lastFigure = Math.max(columns.indexOf('coefficient'), columns.indexOf('weighted'));
  const split = lastFigure >= 0 ? lastFigure + 1 : columns.length;
  const restFlex = columns.slice(split).reduce((total, c) => total + (FLEX[c] ?? 1), 0);

  return (
    <View style={{ marginBottom: mm(4) }}>
      <View style={{ border: rule }}>
        <View
          fixed
          style={{
            flexDirection: 'row',
            backgroundColor: light ? ctx.colors.border : ctx.colors.primary,
          }}
        >
          {columns.map((column, i) => (
            <Text
              key={column}
              style={{
                ...cell(column, i),
                textAlign: column === 'course' ? 'left' : 'center',
                fontWeight: 'bold',
                // Heads such as "Composition" must fit a column of a table with eight or nine.
                fontSize: Math.min(ctx.layout.theme.fontSize, 8.5),
                color: light ? ctx.colors.text : ctx.colors.onPrimary,
              }}
            >
              {labels[column as keyof typeof labels]}
            </Text>
          ))}
        </View>
        {rows.map((row, r) => (
          <View key={r} wrap={false} style={{ flexDirection: 'row', borderTop: rule }}>
            {columns.map((column, i) => (
              <View key={column} style={cell(column, i)}>
                <Text style={{ fontWeight: column === 'course' ? 'bold' : 'normal' }}>
                  {CELL[column](row)}
                </Text>
                {column === 'course' && block.showTeacher && row.teacher && (
                  <Text style={{ fontSize: 7, color: ctx.colors.muted, textAlign: 'right' }}>
                    {row.teacher}
                  </Text>
                )}
              </View>
            ))}
          </View>
        ))}
        {block.totalsRow && summary && (
          <View
            wrap={false}
            style={{ flexDirection: 'row', borderTop: rule, backgroundColor: ctx.colors.rowAlt }}
          >
            {columns.slice(0, split).map((column, i) => (
              <Text key={column} style={{ ...cell(column, i), fontWeight: 'bold' }}>
                {column === 'course'
                  ? labels.totalsLabel
                  : column === 'coefficient'
                    ? formatNumber(summary.coefficient)
                    : column === 'weighted'
                      ? fixed(summary.points)
                      : ''}
              </Text>
            ))}
            {restFlex > 0 && (
              <View
                style={{
                  flex: restFlex,
                  paddingVertical: 3,
                  paddingHorizontal: 4,
                  borderLeft: rule,
                }}
              >
                <Text style={{ fontWeight: 'bold' }}>
                  {labels.periodAverage} : {summary.average === null ? '—' : fixed(summary.average)}
                </Text>
                {rank && (
                  <Text style={{ fontWeight: 'bold' }}>
                    {labels.rank.toUpperCase()} : {ordinal(rank.position)}/{rank.of}
                  </Text>
                )}
              </View>
            )}
          </View>
        )}
      </View>
      <TotalsSentence block={block} ctx={ctx} />
    </View>
  );
}

export function GradesTable({ block, ctx }: { block: BlockOf<'gradesTable'>; ctx: RenderContext }) {
  if (block.bordered || block.showTeacher || block.totalsRow || block.headerStyle === 'light') {
    return <RuledGradesTable block={block} ctx={ctx} />;
  }
  const labels = { ...DEFAULT_LABELS, ...block.labels };
  const rows = (ctx.value('rows') ?? []) as Row[];
  const cellPadding = { paddingVertical: 5, paddingHorizontal: 6 };

  return (
    <View style={{ marginBottom: mm(4) }}>
      <View style={{ border: `0.75pt solid ${ctx.colors.border}` }}>
        <View
          style={{ flexDirection: 'row', backgroundColor: ctx.colors.primary, ...cellPadding }}
          fixed
        >
          {block.columns.map((column) => (
            <Text
              key={column}
              style={{ ...columnStyle(column), color: ctx.colors.onPrimary, fontWeight: 'bold' }}
            >
              {labels[column]}
            </Text>
          ))}
        </View>
        {rows.map((row, i) => (
          <View
            key={i}
            wrap={false}
            style={{
              flexDirection: 'row',
              ...cellPadding,
              backgroundColor: i % 2 === 1 ? ctx.colors.rowAlt : ctx.colors.white,
              borderTop: `0.5pt solid ${ctx.colors.border}`,
            }}
          >
            {block.columns.map((column) => (
              <Text key={column} style={columnStyle(column)}>
                {CELL[column](row)}
              </Text>
            ))}
          </View>
        ))}
      </View>

      <TotalsSentence block={block} ctx={ctx} />
    </View>
  );
}
