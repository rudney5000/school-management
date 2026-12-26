import { Image, Text, View } from '@react-pdf/renderer';
import type { BlockOf, PanelRow } from '../engine/layout';
import { FLEX_ALIGN } from './basic';
import { mm, type RenderContext } from './context';

type Panel = BlockOf<'panels'>['panels'][number];

/** One line of a box: a labelled value, a text, a square to tick or a word in an oval. */
function Row({ row, ctx, last }: { row: PanelRow; ctx: RenderContext; last: boolean }) {
  const rule = last ? {} : { borderBottom: `0.5pt solid ${ctx.colors.border}` };
  switch (row.kind) {
    case 'field':
      return (
        <View style={{ flexDirection: 'row', ...rule }}>
          <Text
            style={{
              flex: 1,
              fontWeight: 'bold',
              backgroundColor: ctx.colors.rowAlt,
              paddingVertical: 1.5,
              paddingHorizontal: 5,
              borderRight: `0.5pt solid ${ctx.colors.border}`,
            }}
          >
            {ctx.t(row.label)}
          </Text>
          <Text style={{ flex: 1, paddingVertical: 1.5, paddingHorizontal: 5 }}>
            {ctx.t(row.value)}
          </Text>
        </View>
      );
    case 'text':
      return (
        <Text
          style={{
            textAlign: row.align ?? 'left',
            fontSize: row.size ?? ctx.layout.theme.fontSize,
            fontWeight: row.bold ? 'bold' : 'normal',
            paddingVertical: 1.5,
            paddingHorizontal: 5,
          }}
        >
          {ctx.t(row.text)}
        </Text>
      );
    case 'check':
      return (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            paddingVertical: 2,
            paddingHorizontal: 5,
          }}
        >
          <View
            style={{
              width: 7,
              height: 7,
              border: `0.75pt solid ${ctx.colors.text}`,
              marginRight: 5,
            }}
          />
          <Text>{ctx.t(row.text)}</Text>
        </View>
      );
    case 'pill':
      return (
        <View style={{ alignItems: 'center', paddingVertical: 5 }}>
          <Text
            style={{
              fontWeight: 'bold',
              color: ctx.colors.primaryText,
              border: `1.2pt solid ${ctx.colors.primary}`,
              borderRadius: 12,
              paddingVertical: 3,
              paddingHorizontal: 16,
            }}
          >
            {ctx.t(row.text)}
          </Text>
        </View>
      );
  }
}

function PanelBox({ panel, ctx }: { panel: Panel; ctx: RenderContext }) {
  const logo = panel.logo ? ctx.asset(panel.logo) : panel.schoolLogo ? ctx.schoolLogo() : undefined;
  const dark = panel.titleStyle === 'dark';
  return (
    <View
      style={{
        // Grows to the height of the tallest box next to it; a `flex` shorthand would collapse it.
        flexGrow: 1,
        border: `0.75pt solid ${ctx.colors.text}`,
        borderRadius: panel.rounded ? 6 : 0,
        overflow: 'hidden',
      }}
    >
      {panel.title && (
        <Text
          style={{
            textAlign: 'center',
            fontWeight: 'bold',
            paddingVertical: 3,
            paddingHorizontal: 5,
            backgroundColor: dark ? ctx.colors.primary : ctx.colors.rowAlt,
            color: dark ? ctx.colors.onPrimary : ctx.colors.text,
            borderBottom: `0.5pt solid ${ctx.colors.border}`,
          }}
        >
          {ctx.t(panel.title)}
        </Text>
      )}
      {logo && (
        <View style={{ alignItems: FLEX_ALIGN.center, paddingTop: 4 }}>
          <Image src={logo} style={{ height: mm(16) }} />
        </View>
      )}
      <View style={{ paddingVertical: panel.rows.some((r) => r.kind === 'field') ? 0 : 3 }}>
        {panel.rows.map((row, i) => (
          <Row key={i} row={row} ctx={ctx} last={i === panel.rows.length - 1} />
        ))}
      </View>
    </View>
  );
}

/** Boxes side by side: the heads of a report card, the council's decisions, the statistics. */
export function Panels({ block, ctx }: { block: BlockOf<'panels'>; ctx: RenderContext }) {
  return (
    <View wrap={false} style={{ flexDirection: 'row', marginBottom: mm(4) }}>
      {block.panels.map((panel, i) => (
        <View key={i} style={{ flex: panel.width, marginLeft: i === 0 ? 0 : mm(block.gap) }}>
          <PanelBox panel={panel} ctx={ctx} />
        </View>
      ))}
    </View>
  );
}
