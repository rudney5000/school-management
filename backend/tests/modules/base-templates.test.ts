import { checkFieldValues, STARTERS } from '@school-hub/documents';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { users } from '@/db/schema';
import { configureDocuments, getDocuments } from '@/modules/documents/documents.module';
import baseTemplates from '@/modules/documents/starters/base-templates.json';
import { installBaseTemplates } from '@/modules/documents/starters/install-base-templates';
import { createTenant, createWorker, type Tenant } from '../setup/factories';
import { MemoryFiles } from '../setup/documents';

const EXPECTED = baseTemplates.length + STARTERS.length;

beforeAll(() => {
  configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'http://localhost:5173' });
});
afterAll(() => configureDocuments({}));

async function schoolWithDirector() {
  const tenant = await createTenant();
  const worker = await createWorker(tenant.subSchoolId);
  const [director] = await db
    .insert(users)
    .values({
      email: `director-${worker.id}@test.local`,
      password: 'not-used',
      role: 'director',
      workerId: worker.id,
    })
    .returning();
  return { tenant, actor: { userId: director!.id, schoolId: tenant.schoolId } };
}

const templatesOf = async (tenant: Tenant, userId: string) =>
  getDocuments().templates.list({ userId, schoolId: tenant.schoolId }, tenant.schoolId);

describe('installBaseTemplates', () => {
  it('gives every school all the base templates, published and filed in folders', async () => {
    const first = await schoolWithDirector();
    const second = await schoolWithDirector();

    await expect(installBaseTemplates()).resolves.toEqual({
      installed: EXPECTED * 2,
      upgraded: 0,
    });

    for (const { tenant, actor } of [first, second]) {
      const templates = await templatesOf(tenant, actor.userId);
      expect(templates).toHaveLength(EXPECTED);
      expect(templates.every((t) => t.activeVersion === 1)).toBe(true);

      const library = await getDocuments().templates.library(actor, tenant.schoolId);
      expect(library.folders.map((f) => f.name).sort()).toEqual(
        [...new Set(baseTemplates.map((t) => t.folder))].sort(),
      );
    }
  });

  it('renders every base template and accepts a value for each of its fields', async () => {
    const { tenant, actor } = await schoolWithDirector();
    await installBaseTemplates();

    for (const template of await templatesOf(tenant, actor.userId)) {
      const pdf = await getDocuments().templates.preview(actor, template.id);
      expect(Buffer.from(pdf).subarray(0, 4).toString(), template.name).toBe('%PDF');
    }

    for (const { name, layout } of baseTemplates) {
      const values = Object.fromEntries(
        layout.fields.map((f) => [
          f.key,
          f.type === 'date' ? '2026-09-01' : f.type === 'number' ? '10' : 'Exemple',
        ]),
      );
      expect(() => checkFieldValues(layout, values), name).not.toThrow();
    }
  });

  it('adds nothing when run again, even after a template was renamed or archived', async () => {
    const { tenant, actor } = await schoolWithDirector();
    await installBaseTemplates();
    const [renamed, archived] = (await templatesOf(tenant, actor.userId)).filter(
      (t) => t.documentType === 'free',
    );
    await getDocuments().templates.renameTemplate(actor, renamed!.id, 'Notre version');
    await getDocuments().templates.archive(actor, archived!.id);

    await expect(installBaseTemplates()).resolves.toEqual({ installed: 0, upgraded: 0 });
    expect(await templatesOf(tenant, actor.userId)).toHaveLength(EXPECTED);
  });

  it('reserves the report card, the diploma and the contract to the head of the school', async () => {
    const { tenant, actor } = await schoolWithDirector();
    await installBaseTemplates();

    const reserved = (await templatesOf(tenant, actor.userId))
      .filter((t) => !t.delegable)
      .map((t) => t.name)
      .sort();

    expect(reserved).toEqual([
      "Contrat d'enseignant",
      "Contrat d'enseignant (fiche de l'enseignant)",
      "Diplôme de fin d'études",
      'Officiel RDC',
    ]);
  });

  it('updates a template still as installed, never one the school changed', async () => {
    const { tenant, actor } = await schoolWithDirector();
    const service = getDocuments().templates;
    const scope = { schoolId: tenant.schoolId, subSchoolId: null };
    // As installed by the previous version of the application.
    const asBefore = async (key: string) => {
      const base = baseTemplates.find((t) => t.key === key)!;
      const layout = { ...base.layout, blocks: base.layout.blocks.slice(0, -2) };
      const created = await service.create(actor, {
        scope,
        documentType: 'free',
        name: base.name,
        layout: layout as never,
      });
      await service.publish(actor, created.id, `Modèle de base : ${key}`);
      return { id: created.id, layout };
    };
    const untouched = await asBefore('attestation-scolarite');
    const changed = await asBefore('certificat-transfert');
    await service.publish(actor, changed.id, 'Notre texte');

    await expect(installBaseTemplates()).resolves.toMatchObject({ upgraded: 1 });

    const after = async (id: string) => service.find(actor, id);
    expect(await after(untouched.id)).toMatchObject({ activeVersion: 2, delegable: true });
    expect(await after(changed.id)).toMatchObject({ activeVersion: 2, delegable: false });
    await expect(installBaseTemplates()).resolves.toEqual({ installed: 0, upgraded: 0 });
  });

  it('skips a school that has nobody to sign the templates', async () => {
    const orphan = await createTenant();

    await expect(installBaseTemplates()).resolves.toEqual({ installed: 0, upgraded: 0 });
    expect(await db.select().from(users).where(eq(users.role, 'director'))).toEqual([]);
    expect(await templatesOf(orphan, '00000000-0000-4000-8000-000000000000')).toEqual([]);
  });
});
