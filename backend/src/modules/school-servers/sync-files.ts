import { eq } from 'drizzle-orm';
import { db } from '@/db';
import { subSchools } from '@/db/schema';
import { documentKeyPattern, fileExists, syncFiles } from '@/lib/sync/files';
import { AppError } from '@/shared/errors/app-error';

type Server = { id: string; subSchoolId: string };

/** The key must be one of this campus's document PDFs: never another school's file. */
async function assertOwnKey(server: Server, key: string): Promise<void> {
  const [campus] = await db
    .select({ schoolId: subSchools.schoolId })
    .from(subSchools)
    .where(eq(subSchools.id, server.subSchoolId));
  if (!campus || !documentKeyPattern(campus.schoolId, server.subSchoolId).test(key)) {
    throw new AppError('FORBIDDEN', "Ce fichier n'est pas un document de ce campus", 403);
  }
}

const isPdf = (bytes: Uint8Array) =>
  bytes.length > 4 && Buffer.from(bytes.subarray(0, 5)).toString('latin1') === '%PDF-';

/** Keeps a PDF a campus's server sent. Writing it again replaces it with the same bytes. */
export async function writeCampusFile(server: Server, key: string, body: unknown): Promise<void> {
  await assertOwnKey(server, key);
  if (!Buffer.isBuffer(body) || !isPdf(body)) {
    throw new AppError('VALIDATION_ERROR', "Le fichier envoyé n'est pas un PDF", 400);
  }
  await syncFiles().put(key, new Uint8Array(body), 'application/pdf');
}

export async function readCampusFile(server: Server, key: string): Promise<Uint8Array> {
  await assertOwnKey(server, key);
  try {
    return await syncFiles().get(key);
  } catch {
    throw new AppError('NOT_FOUND', 'Fichier introuvable', 404);
  }
}

/**
 * A document's row only arrives after its PDF (ADR-012 point 1), and must name a
 * PDF of its own campus: otherwise a server could make the cloud serve another
 * school's file as one of its documents.
 */
export async function assertDocumentFiles(
  server: Server,
  entries: { table: string; op: string; row: Record<string, unknown> }[],
): Promise<void> {
  const keys = entries
    .filter((entry) => entry.table === 'issued_documents' && entry.op === 'upsert')
    .map((entry) => entry.row.pdf_key);
  if (keys.length === 0) return;

  for (const key of keys) {
    if (typeof key !== 'string') {
      throw new AppError('FORBIDDEN', "Changement refusé : un document n'a pas de PDF", 403);
    }
    await assertOwnKey(server, key);
    if (!(await fileExists(syncFiles(), key))) {
      throw new AppError('CONFLICT', `Changement refusé par la base : le PDF ${key} manque`, 409);
    }
  }
}
