import { inflateRawSync } from 'node:zlib';

/** The parts of an .xlsx (a zip) by name, as text: enough to read what a workbook says. */
export function xlsxParts(bytes: Buffer): Record<string, string> {
  const parts: Record<string, string> = {};
  // The central directory lists each entry with where its data starts.
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = bytes.readUInt16LE(end + 10);
  let at = bytes.readUInt32LE(end + 16);
  for (let i = 0; i < count; i += 1) {
    const method = bytes.readUInt16LE(at + 10);
    const size = bytes.readUInt32LE(at + 20);
    const nameLength = bytes.readUInt16LE(at + 28);
    const extraLength = bytes.readUInt16LE(at + 30);
    const commentLength = bytes.readUInt16LE(at + 32);
    const local = bytes.readUInt32LE(at + 42);
    const name = bytes.subarray(at + 46, at + 46 + nameLength).toString();
    const dataAt = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const data = bytes.subarray(dataAt, dataAt + size);
    parts[name] = (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    at += 46 + nameLength + extraLength + commentLength;
  }
  return parts;
}

/** Every text of a workbook (shared or inline strings), and every number of its sheets. */
export function xlsxContent(bytes: Buffer) {
  const parts = xlsxParts(bytes);
  const texts = Object.entries(parts)
    .filter(([name]) => name === 'xl/sharedStrings.xml' || name.startsWith('xl/worksheets/'))
    .flatMap(([, xml]) => [...xml.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]!));
  const numbers = Object.entries(parts)
    .filter(([name]) => name.startsWith('xl/worksheets/'))
    .flatMap(([, xml]) => [...xml.matchAll(/<v>([^<]*)<\/v>/g)].map((m) => Number(m[1])));
  const sheets = [...(parts['xl/workbook.xml'] ?? '').matchAll(/<sheet [^>]*name="([^"]*)"/g)].map(
    (m) => m[1]!,
  );
  return { texts, numbers, sheets };
}
