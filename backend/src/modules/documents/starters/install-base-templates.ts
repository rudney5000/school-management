import { STARTERS, type DocumentTypeKey, type LayoutInput } from '@school-hub/documents';
import { and, eq, ne } from 'drizzle-orm';
import { db } from '@/db';
import { subSchools, users, workers } from '@/db/schema';
import { getDocuments } from '../documents.module';
import baseTemplates from './base-templates.json';

interface BaseTemplate {
  key: string;
  name: string;
  documentType: DocumentTypeKey;
  folder: string | null;
  layout: LayoutInput;
}

/** The engine's own starters (the bulletin), then the free documents of the JSON file. */
const BASE_TEMPLATES: BaseTemplate[] = [
  ...STARTERS.map((starter) => ({ ...starter, folder: null })),
  ...baseTemplates.map((template) => ({
    ...template,
    documentType: 'free' as const,
    layout: template.layout as LayoutInput,
  })),
];

/** Written on version 1, so a renamed or archived template is still recognised. */
const noteOf = (key: string): string => `Modèle de base : ${key}`;

/** Templates need an author: a director of the school, else a platform administrator. */
async function authorsBySchool(): Promise<Map<string, string>> {
  const [admin] = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'super_admin'), ne(users.isActive, 'false')))
    .limit(1);

  const directors = await db
    .select({ id: users.id, schoolId: subSchools.schoolId })
    .from(users)
    .innerJoin(workers, eq(workers.id, users.workerId))
    .innerJoin(subSchools, eq(subSchools.id, workers.subSchoolId))
    .where(and(eq(users.role, 'director'), ne(users.isActive, 'false')));

  const authors = new Map<string, string>();
  if (admin) {
    const schools = await db.selectDistinct({ schoolId: subSchools.schoolId }).from(subSchools);
    for (const { schoolId } of schools) authors.set(schoolId, admin.id);
  }
  for (const director of directors) authors.set(director.schoolId, director.id);
  return authors;
}

async function installForSchool(schoolId: string, userId: string): Promise<number> {
  const service = getDocuments().templates;
  const actor = { userId, schoolId };

  // Archived templates are included: what a school removed must not come back.
  const existing = await service.list(actor, schoolId);
  const notes = new Set(
    (await Promise.all(existing.map((t) => service.versions(actor, t.id))))
      .flat()
      .map((version) => version.note),
  );

  const missing = BASE_TEMPLATES.filter(
    (base) =>
      !notes.has(noteOf(base.key)) &&
      !existing.some(
        (t) =>
          t.documentType === base.documentType &&
          // A school has a single bulletin, whatever its name.
          (base.documentType === 'bulletin' || t.name === base.name),
      ),
  );
  if (missing.length === 0) return 0;

  const folders = new Map(
    (await service.library(actor, schoolId)).folders
      .filter((folder) => folder.parentId === null)
      .map((folder) => [folder.name, folder.id]),
  );

  for (const base of missing) {
    let folderId: string | null = null;
    if (base.folder) {
      folderId =
        folders.get(base.folder) ??
        (await service.createFolder(actor, { schoolId, parentId: null, name: base.folder })).id;
      folders.set(base.folder, folderId);
    }

    const template = await service.create(actor, {
      scope: { schoolId, subSchoolId: null },
      documentType: base.documentType,
      name: base.name,
      layout: base.layout,
      folderId,
    });
    await service.publish(actor, template.id, noteOf(base.key));
  }

  return missing.length;
}

/**
 * Gives every school the base templates it does not have yet, published and
 * ready to issue. Safe to run at every start.
 */
export async function installBaseTemplates(): Promise<{ installed: number }> {
  let installed = 0;
  for (const [schoolId, userId] of await authorsBySchool()) {
    installed += await installForSchool(schoolId, userId);
  }
  return { installed };
}
