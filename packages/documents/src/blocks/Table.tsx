import { Text, View } from '@react-pdf/renderer';
import type { BlockOf } from '../engine/layout';
import { interpolate } from '../engine/variables';
import { mm, type RenderContext } from './context';

type Column = BlockOf<'table'>['columns'][number];
type Row = Record<string, unknown>;

/** The text of a cell: the value of the row, through the formatters of its column. */
function cellText(row: Row, column: Column): string {
  try {
    return interpolate(`{{${column.path}${column.format ? `|${column.format}` : ''}}}`, row);
  } catch {
    // A row without the value, or a formatter the value cannot take: an empty cell, not a lost page.
    return '';
  }
}

const ALIGN = { left: 'left', center: 'center', right: 'right' } as const;

/**
 * A table of the rows of a list of the document, with headings that may cover several columns and a
 * last, bold row. The columns and their values are the template's; the rows are the data's.
 */
export function TableBlock({ block, ctx }: { block: BlockOf<'table'>; ctx: RenderContext }) {
  const listed = ctx.value(block.source);
  const rows = (Array.isArray(listed) ? listed : []) as Row[];
  const total = block.total ? (ctx.value(block.total) as Row | null | undefined) : undefined;
  const rule = `0.5pt solid ${block.bordered ? ctx.colors.text : ctx.colors.border}`;
  const size = block.size ?? Math.max(ctx.layout.theme.fontSize - 1, 6);
  const light = block.headerStyle === 'light';
  const head = {
    backgroundColor: light ? ctx.colors.border : ctx.colors.primary,
    color: light ? ctx.colors.text : ctx.colors.onPrimary,
    fontWeight: 'bold' as const,
  };

  const cell = (column: Column, i: number, last = false) => ({
    flex: column.width,
    paddingVertical: 2.5,
    paddingHorizontal: 3,
    textAlign: ALIGN[column.align],
    ...(block.bordered && i > 0 ? { borderLeft: rule } : {}),
    ...(last ? {} : {}),
  });

  // The groups cover columns from the left; what they leave is an empty cell.
  const groups: Array<{ label: string; flex: number }> = [];
  let from = 0;
  for (const group of block.groups ?? []) {
    const covered = block.columns.slice(from, from + group.span);
    groups.push({ label: group.label, flex: covered.reduce((s, c) => s + c.width, 0) });
    from += group.span;
  }
  const rest = block.columns.slice(from).reduce((s, c) => s + c.width, 0);
  if (groups.length > 0 && rest > 0) groups.push({ label: '', flex: rest });

  return (
    <View style={{ marginBottom: mm(4), border: rule, fontSize: size }}>
      {groups.length > 0 && (
        <View fixed style={{ flexDirection: 'row', ...head }}>
          {groups.map((group, i) => (
            <Text
              key={i}
              style={{
                flex: group.flex,
                textAlign: 'center',
                paddingVertical: 2.5,
                paddingHorizontal: 3,
                ...(block.bordered && i > 0 ? { borderLeft: rule } : {}),
              }}
            >
              {ctx.t(group.label)}
            </Text>
          ))}
        </View>
      )}
      <View
        fixed
        style={{
          flexDirection: 'row',
          ...head,
          ...(groups.length > 0 ? { borderTop: rule } : {}),
        }}
      >
        {block.columns.map((column, i) => (
          <Text key={i} style={{ ...cell(column, i), textAlign: 'center' }}>
            {ctx.t(column.header)}
          </Text>
        ))}
      </View>
      {rows.length === 0 && block.emptyText && (
        <Text style={{ padding: 6, color: ctx.colors.muted, borderTop: rule }}>
          {ctx.t(block.emptyText)}
        </Text>
      )}
      {rows.map((row, r) => (
        <View key={r} wrap={false} style={{ flexDirection: 'row', borderTop: rule }}>
          {block.columns.map((column, i) => (
            <Text
              key={i}
              style={{ ...cell(column, i), ...(column.bold ? { fontWeight: 'bold' } : {}) }}
            >
              {cellText(row, column)}
            </Text>
          ))}
        </View>
      ))}
      {total && (
        <View
          wrap={false}
          style={{ flexDirection: 'row', borderTop: rule, backgroundColor: ctx.colors.rowAlt }}
        >
          {block.columns.map((column, i) => (
            <Text key={i} style={{ ...cell(column, i), fontWeight: 'bold' }}>
              {cellText(total, column)}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}
