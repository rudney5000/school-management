import { Image, Text, View } from '@react-pdf/renderer';
import type { BlockOf } from '../engine/layout';
import { mm, type RenderContext } from './context';

/** Ruled boxes side by side: a strip with the place and date, then a cell per visa. */
function BoxedSignatures({ block, ctx }: { block: BlockOf<'signatures'>; ctx: RenderContext }) {
  return (
    <View
      wrap={false}
      style={{
        marginVertical: mm(4),
        border: `0.75pt solid ${ctx.colors.text}`,
        borderRadius: 5,
        overflow: 'hidden',
      }}
    >
      {block.place && (
        <Text
          style={{
            textAlign: 'right',
            backgroundColor: ctx.colors.rowAlt,
            paddingVertical: 3,
            paddingHorizontal: 8,
            borderBottom: `0.75pt solid ${ctx.colors.text}`,
          }}
        >
          {ctx.t(block.place)}
        </Text>
      )}
      <View style={{ flexDirection: 'row' }}>
        {block.slots.map((slot, i) => (
          <View
            key={i}
            style={{
              flex: 1,
              height: mm(block.height),
              alignItems: 'center',
              paddingTop: 4,
              ...(i > 0 ? { borderLeft: `0.5pt solid ${ctx.colors.border}` } : {}),
            }}
          >
            <Text style={{ fontWeight: 'bold', fontSize: 9, textAlign: 'center' }}>
              {ctx.t(slot.role)}
            </Text>
            <View
              style={{ flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' }}
            >
              {slot.qr && (
                <Image
                  src={ctx.qrDataUrl}
                  style={{ height: mm(Math.max(block.height - 10, 10)), objectFit: 'contain' }}
                />
              )}
              {slot.signature && (
                <Image
                  src={ctx.asset(slot.signature)}
                  style={{ maxHeight: mm(Math.max(block.height - 10, 10)), maxWidth: '80%' }}
                />
              )}
              {slot.stamp && (
                <Image
                  src={ctx.asset(slot.stamp)}
                  style={{
                    position: 'absolute',
                    height: mm(Math.max(block.height - 8, 10)),
                    opacity: 0.85,
                    right: 4,
                  }}
                />
              )}
            </View>
            {slot.name && (
              <Text style={{ fontWeight: 'bold', paddingBottom: 3 }}>{ctx.t(slot.name)}</Text>
            )}
          </View>
        ))}
      </View>
    </View>
  );
}

/** Signature slots side by side; a single slot sits on the right, as on paper. */
export function Signatures({ block, ctx }: { block: BlockOf<'signatures'>; ctx: RenderContext }) {
  if (block.boxed) return <BoxedSignatures block={block} ctx={ctx} />;
  const single = block.slots.length === 1;
  return (
    <View wrap={false} style={{ marginTop: mm(4), marginBottom: mm(4) }}>
      {block.place && (
        <Text style={{ textAlign: single ? 'right' : 'left', marginBottom: mm(2) }}>
          {ctx.t(block.place)}
        </Text>
      )}
      <View style={{ flexDirection: 'row', justifyContent: single ? 'flex-end' : 'space-between' }}>
        {block.slots.map((slot, i) => (
          <View
            key={i}
            style={{ width: single ? '42%' : `${90 / block.slots.length}%`, alignItems: 'center' }}
          >
            <Text style={{ color: ctx.colors.muted, fontSize: 9 }}>{ctx.t(slot.role)}</Text>
            <View
              style={{
                height: mm(20),
                width: '100%',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {slot.signature && (
                <Image
                  src={ctx.asset(slot.signature)}
                  style={{ maxHeight: mm(18), maxWidth: '80%' }}
                />
              )}
              {slot.stamp && (
                <Image
                  src={ctx.asset(slot.stamp)}
                  style={{ position: 'absolute', height: mm(20), opacity: 0.85, right: 0 }}
                />
              )}
            </View>
            <View
              style={{
                width: '100%',
                borderTop: `0.75pt solid ${ctx.colors.text}`,
                marginBottom: 3,
              }}
            />
            {slot.name && <Text style={{ fontWeight: 'bold' }}>{ctx.t(slot.name)}</Text>}
          </View>
        ))}
      </View>
    </View>
  );
}
