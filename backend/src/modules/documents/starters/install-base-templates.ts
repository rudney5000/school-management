import {
  getDocumentType,
  STARTERS,
  type DocumentTemplate,
  type DocumentTypeKey,
  type LayoutInput,
  type TemplateVersion,
} from '@school-hub/documents';
import { and, eq, ne } from 'drizzle-orm';
import { isDeepStrictEqual } from 'node:util';
import { db } from '@/db';
import { subSchools, users, workers } from '@/db/schema';
import { getDocuments } from '../documents.module';
import baseTemplates from './base-templates.json';

interface BaseTemplate {
  key: string;
  name: string;
  documentType: DocumentTypeKey;
  folder: string | null;
  /** Whether the secretary and the admin may issue it. */
  delegable: boolean;
  /** Raised when the layout changes, so untouched copies follow. */
  revision: number;
  layout: LayoutInput;
}

/**
 * The engine's own starters (the bulletin and the fiche d'inscription), then
 * the free documents of the JSON file. A report card is signed by the head of
 * the school only; the fiche d'inscription is open to delegation, as it was.
 */
const BASE_TEMPLATES: BaseTemplate[] = [
  ...STARTERS.map((starter) => ({
    ...starter,
    folder: null,
    delegable: starter.delegable ?? false,
    revision: 4,
  })),
  ...baseTemplates.map((template) => ({
    ...template,
    documentType: 'free' as const,
    layout: template.layout as LayoutInput,
  })),
];

/**
 * Free templates this file used to install, now replaced by an engine type of
 * the same name (the fiche d'inscription and the teacher contract). Schools
 * that still have them untouched get them archived, so the library shows each
 * document once.
 */
const RETIRED: ReadonlyArray<{ key: string; name: string }> = [
  { key: 'fiche-inscription', name: "Fiche d'inscription" },
  { key: 'contrat-enseignant', name: "Contrat d'enseignant" },
];

/** The note of the bulletin published by `db:seed`. */
const SEED_NOTE = 'Modèle de départ';

/** Written on a version, so a renamed or archived template is still recognised. */
const noteOf = (key: string, revision = 1): string =>
  `Modèle de base : ${key}${revision > 1 ? `, révision ${revision}` : ''}`;

const comesFrom = (note: string | null, key: string): boolean =>
  note === noteOf(key) || !!note?.startsWith(`${noteOf(key)}, `);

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

/** Names a base template was installed under, before it was renamed. */
const FORMER_NAMES: Record<string, string> = { 'bulletin-officiel-rdc': 'Officiel RDC' };

/**
 * The newer base template an installed one should follow: only a template the
 * school never changed, so every version is one the application published and no
 * change is waiting in the draft.
 */
function upgradeOf(
  template: DocumentTemplate,
  versions: TemplateVersion[],
): BaseTemplate | undefined {
  const latest = versions.at(-1);
  if (!latest || template.archivedAt) return undefined;
  if (template.draftLayout && !isDeepStrictEqual(template.draftLayout, latest.layout)) {
    return undefined;
  }

  return BASE_TEMPLATES.find(
    (base) =>
      base.documentType === template.documentType &&
      versions.every(
        ({ note }) =>
          comesFrom(note, base.key) || (base.documentType === 'bulletin' && note === SEED_NOTE),
      ) &&
      !isDeepStrictEqual(latest.layout, base.layout),
  );
}

/**
 * A retired template still exactly as it was installed: one version, never
 * renamed, no pending change. A school that adapted it keeps its own copy.
 */
function isUntouchedRetired(template: DocumentTemplate, versions: TemplateVersion[]): boolean {
  const [first, ...later] = versions;
  if (!first || later.length > 0 || template.archivedAt) return false;
  if (template.draftLayout && !isDeepStrictEqual(template.draftLayout, first.layout)) {
    return false;
  }
  return RETIRED.some(
    ({ key, name }) =>
      template.documentType === 'free' && template.name === name && comesFrom(first.note, key),
  );
}

async function installForSchool(schoolId: string, userId: string) {
  const service = getDocuments().templates;
  const actor = { userId, schoolId };

  // Archived templates are included: what a school removed must not come back.
  const existing = await service.list(actor, schoolId);
  const history = await Promise.all(
    existing.map(async (template) => ({
      template,
      versions: await service.versions(actor, template.id),
    })),
  );

  let retired = 0;
  for (const { template, versions } of history) {
    if (!isUntouchedRetired(template, versions)) continue;
    await service.archive(actor, template.id);
    retired += 1;
  }

  let upgraded = 0;
  for (const { template, versions } of history) {
    const base = upgradeOf(template, versions);
    if (!base) continue;
    await service.saveDraft(actor, template.id, base.layout);
    await service.publish(actor, template.id, noteOf(base.key, base.revision));
    await service.setDelegable(actor, template.id, base.delegable);
    if (template.name === FORMER_NAMES[base.key]) {
      await service.renameTemplate(actor, template.id, base.name);
    }
    upgraded += 1;
  }

  const notes = history.flatMap(({ versions }) => versions.map((version) => version.note));
  const missing = BASE_TEMPLATES.filter(
    (base) =>
      !notes.some((note) => comesFrom(note, base.key)) &&
      !existing.some(
        (t) =>
          t.documentType === base.documentType &&
          // A school has a single bulletin or fiche d'inscription, whatever its name.
          (getDocumentType(base.documentType).oneTemplatePerScope || t.name === base.name),
      ),
  );
  if (missing.length === 0) return { installed: 0, upgraded, retired };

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
    await service.publish(actor, template.id, noteOf(base.key, base.revision));
    if (base.delegable) await service.setDelegable(actor, template.id, true);
  }

  return { installed: missing.length, upgraded, retired };
}

/**
 * The base templates of one school, as at start: a school opened after the
 * server started would otherwise have none until the next restart.
 */
export const installBaseTemplatesFor = installForSchool;

/**
 * Gives every school the base templates it does not have yet, published and
 * ready to issue, and brings untouched ones to their latest revision. Safe to
 * run at every start.
 */
export async function installBaseTemplates(): Promise<{
  installed: number;
  upgraded: number;
  retired: number;
}> {
  const total = { installed: 0, upgraded: 0, retired: 0 };
  for (const [schoolId, userId] of await authorsBySchool()) {
    const { installed, upgraded, retired } = await installForSchool(schoolId, userId);
    total.installed += installed;
    total.upgraded += upgraded;
    total.retired += retired;
  }
  return total;
}
