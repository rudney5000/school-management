import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { subSchools } from '@/db/schema';
import { campusKeyPattern, fileExists, mimeOfKey, syncFiles } from '@/lib/sync/files';
import { AppError } from '@/shared/errors/app-error';

type Server = { id: string; subSchoolId: string };

/** The key must be one of this campus's document PDFs: never another school's file. */
async function assertOwnKey(server: Server, key: string): Promise<void> {
  const [campus] = await db
    .select({ schoolId: subSchools.schoolId })
    .from(subSchools)
    .where(eq(subSchools.id, server.subSchoolId));
  if (!campus || !campusKeyPattern(campus.schoolId, server.subSchoolId).test(key)) {
    throw new AppError('FORBIDDEN', "Ce fichier n'est pas un fichier de ce campus", 403);
  }
}

const isPdf = (bytes: Uint8Array) =>
  bytes.length > 4 && Buffer.from(bytes.subarray(0, 5)).toString('latin1') === '%PDF-';

/**
 * Keeps a file a campus's server sent: a document's PDF, or an attachment. A PDF
 * must be one; nothing else is read into the file's type, which comes from its
 * name, never from the sender. Writing it again replaces it with the same bytes.
 */
export async function writeCampusFile(server: Server, key: string, body: unknown): Promise<void> {
  await assertOwnKey(server, key);
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw new AppError('VALIDATION_ERROR', 'Le fichier envoyé est vide', 400);
  }
  if (key.endsWith('.pdf') && !isPdf(body)) {
    throw new AppError('VALIDATION_ERROR', "Le fichier envoyé n'est pas un PDF", 400);
  }
  await syncFiles().put(key, new Uint8Array(body), mimeOfKey(key));
}

export async function readCampusFile(server: Server, key: string): Promise<Uint8Array> {
  await assertOwnKey(server, key);
  try {
    return await syncFiles().get(key);
  } catch {
    throw new AppError('NOT_FOUND', 'Fichier introuvable', 404);
  }
}

/** The file a row names, if it names one: a document's PDF, an attachment's file. */
const fileOf = (entry: { table: string; op: string; row: Record<string, unknown> }) =>
  entry.op !== 'upsert'
    ? undefined
    : entry.table === 'issued_documents'
      ? { named: entry.row.pdf_key }
      : entry.table === 'attachments'
        ? { named: entry.row.key }
        : undefined;

/**
 * A row only arrives after its file (ADR-012 point 1), and must name a file of
 * its own campus: otherwise a server could make the cloud serve another school's
 * file as one of its documents.
 */
export async function assertRowFiles(
  server: Server,
  entries: { table: string; op: string; row: Record<string, unknown> }[],
): Promise<void> {
  for (const entry of entries) {
    const file = fileOf(entry);
    if (!file) continue;
    const key = file.named;
    if (typeof key !== 'string') {
      throw new AppError('FORBIDDEN', "Changement refusé : une ligne n'a pas de fichier", 403);
    }
    await assertOwnKey(server, key);
    if (!(await fileExists(syncFiles(), key))) {
      throw new AppError(
        'CONFLICT',
        `Changement refusé par la base : le fichier ${key} manque`,
        409,
      );
    }
  }
}
