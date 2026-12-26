import { Image, Text, View } from '@react-pdf/renderer';
import { mm, pageDimensions, type RenderContext } from './context';

// Stands in for {{page}} and {{pages}} while the other variables are filled in.
const PAGE = '\uE000P\uE000';
const PAGES = '\uE000N\uE000';

/** The image behind the page and the frame around it: drawn on every page, under the blocks. */
export function PageBackdrop({ ctx }: { ctx: RenderContext }) {
  const { page } = ctx.layout;
  const { width, height } = pageDimensions(page);
  const border = page.border;
  const stroke = border ? ctx.colors[border.color] : '';
  const frame = (inset: number, size: number) => (
    <View
      fixed
      style={{
        position: 'absolute',
        top: mm(inset),
        left: mm(inset),
        right: mm(inset),
        bottom: mm(inset),
        border: `${mm(size)}pt solid ${stroke}`,
      }}
    />
  );
  return (
    <>
      {page.background && (
        <Image
          fixed
          src={ctx.asset(page.background)}
          style={{ position: 'absolute', top: 0, left: 0, width, height }}
        />
      )}
      {border && frame(border.inset, border.width)}
      {border?.style === 'double' && frame(border.inset + border.width * 3, border.width / 2)}
    </>
  );
}

/** The line at the foot of every page, with the number of the page. */
export function PageFooter({ ctx }: { ctx: RenderContext }) {
  const { footer, page } = ctx.layout;
  if (!footer) return null;
  const sides = (['left', 'center', 'right'] as const).filter((side) => footer[side]);
  if (sides.length === 0) return null;
  const resolve = (side: 'left' | 'center' | 'right') =>
    ctx.t(
      footer[side]!.replace(/\{\{\s*page\s*\}\}/g, PAGE).replace(/\{\{\s*pages\s*\}\}/g, PAGES),
    );
  const align = { left: 'left', center: 'center', right: 'right' } as const;

  return (
    <View
      fixed
      style={{
        position: 'absolute',
        left: mm(page.margins.left),
        right: mm(page.margins.right),
        bottom: mm(Math.max(3, page.margins.bottom / 2 - 2)),
      }}
    >
      {footer.line && (
        <View style={{ borderTop: `0.5pt solid ${ctx.colors.border}`, marginBottom: 2 }} />
      )}
      <View style={{ flexDirection: 'row' }}>
        {(['left', 'center', 'right'] as const).map((side) => (
          <Text
            key={side}
            style={{
              flex: 1,
              fontSize: footer.size,
              color: ctx.colors.muted,
              textAlign: align[side],
            }}
            render={({ pageNumber, totalPages }) =>
              footer[side]
                ? resolve(side)
                    .split(PAGE)
                    .join(String(pageNumber))
                    .split(PAGES)
                    .join(String(totalPages))
                : ''
            }
          />
        ))}
      </View>
    </View>
  );
}
