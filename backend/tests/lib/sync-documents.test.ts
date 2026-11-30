import { asc, eq, sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import {
  documentFolders,
  documentPolicies,
  documentPolicyVersions,
  documentRequestableTemplates,
  documentTemplates,
  documentTemplateVersions,
  gradingScales,
  syncJournal,
} from '@/db/schema';
import { applyCloudChanges } from '@/lib/school-server/apply-cloud-changes';
import { importCampusSnapshot } from '@/lib/school-server/import-snapshot';
import { exportCampusSnapshot } from '@/modules/school-servers/campus-snapshot';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { pendingChanges } from '@/modules/school-servers/sync-journal';
import { createAdminIn, createSubSchool, createTenant } from '../setup/factories';

const servers = new SchoolServersService();
/** The cloud's super-admin: an account that never exists on a school's server. */
const SUPER_ADMIN = crypto.randomUUID();

async function server(subSchoolId: string) {
  const { user } = await createAdminIn(subSchoolId);
  const { code } = await servers.generateCode(subSchoolId, user.id);
  return { ...(await servers.activate({ code })), adminId: user.id };
}

/** A group of two campuses with a server each, and another group with one. */
async function world() {
  const group = await createTenant();
  const siblingId = await createSubSchool(group.schoolId);
  const other = await createTenant();
  return {
    group,
    a: await server(group.subSchoolId),
    b: await server(siblingId),
    other: { ...other, ...(await server(other.subSchoolId)) },
  };
}
type World = Awaited<ReturnType<typeof world>>;

const template = (schoolId: string, subSchoolId: string | null, name = 'Bulletin') =>
  db
    .insert(documentTemplates)
    .values({
      schoolId,
      subSchoolId,
      documentType: 'bulletin',
      name,
      draftLayout: { blocks: [] },
      createdBy: SUPER_ADMIN,
    })
    .returning()
    .then(([row]) => row);

const tablesFor = async (serverId: string) =>
  (await pendingChanges(serverId)).changes.map((change) => `${change.op}:${change.table}`);

describe("what the cloud writes about documents goes to the school's server (ADR-011)", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
    await db.delete(syncJournal);
  });

  it('sends a group template and its version to every campus of the group, and no other', async () => {
    const created = await template(w.group.schoolId, null);
    await db.insert(documentTemplateVersions).values({
      templateId: created.id,
      version: 1,
      layout: { blocks: [] },
      publishedBy: SUPER_ADMIN,
    });

    for (const campus of [w.a, w.b]) {
      expect(await tablesFor(campus.serverId)).toEqual([
        'upsert:document_templates',
        'upsert:document_template_versions',
      ]);
    }
    expect(await tablesFor(w.other.serverId)).toEqual([]);
  });

  it("sends a campus's own template to that campus only", async () => {
    await template(w.group.schoolId, w.a.subSchoolId, 'Pour A');

    expect(await tablesFor(w.a.serverId)).toEqual(['upsert:document_templates']);
    expect(await tablesFor(w.b.serverId)).toEqual([]);
  });

  it('sends changes again, and a removal with its last state', async () => {
    const [folder] = await db
      .insert(documentFolders)
      .values({ schoolId: w.group.schoolId, name: 'Bulletins' })
      .returning();
    await db
      .update(documentFolders)
      .set({ name: 'Bulletins 2026' })
      .where(eq(documentFolders.id, folder.id));
    await db.delete(documentFolders).where(eq(documentFolders.id, folder.id));

    const { changes } = await pendingChanges(w.a.serverId);
    expect(changes.map((c) => c.op)).toEqual(['upsert', 'upsert', 'delete']);
    expect(changes[2].row).toMatchObject({ id: folder.id, name: 'Bulletins 2026' });
  });

  it('sends rules with their versions, grading scales, and what a campus lets families ask for', async () => {
    const [policy] = await db
      .insert(documentPolicies)
      .values({ schoolId: w.group.schoolId, documentType: 'bulletin', createdBy: SUPER_ADMIN })
      .returning();
    await db.insert(documentPolicyVersions).values({
      policyId: policy.id,
      version: 1,
      steps: [],
      publishedBy: SUPER_ADMIN,
    });
    await db.insert(gradingScales).values({
      schoolId: w.group.schoolId,
      settings: null,
      createdBy: SUPER_ADMIN,
    });
    const asked = await template(w.group.schoolId, null, 'Demandable');
    await db.delete(syncJournal);
    await db
      .insert(documentRequestableTemplates)
      .values({ subSchoolId: w.a.subSchoolId, templateId: asked.id });

    // Only the campus that allowed it hears of it.
    expect(await tablesFor(w.a.serverId)).toEqual(['upsert:document_requestable_templates']);
    expect(await tablesFor(w.b.serverId)).toEqual([]);
    await db
      .delete(documentRequestableTemplates)
      .where(eq(documentRequestableTemplates.templateId, asked.id));
    expect((await tablesFor(w.a.serverId)).at(-1)).toBe('delete:document_requestable_templates');
  });

  it('queues nothing for a revoked server', async () => {
    await servers.revoke(w.b.subSchoolId, w.b.adminId);

    await template(w.group.schoolId, null);

    expect(await tablesFor(w.b.serverId)).toEqual([]);
    expect(await tablesFor(w.a.serverId)).toEqual(['upsert:document_templates']);
  });
});

/** The document tables emptied the way a school's server starts: nothing of the cloud's. */
const clearDocuments = () =>
  db.execute(sql`
    DELETE FROM document_requestable_templates; DELETE FROM document_template_versions;
    DELETE FROM document_policy_versions; DELETE FROM document_policies;
    DELETE FROM document_templates; DELETE FROM document_folders; DELETE FROM grading_scales`);

describe("a school's server applies them (ADR-012 point 2)", () => {
  let w: World;
  beforeEach(async () => {
    w = await world();
    await db.delete(syncJournal);
  });

  async function cloudWrites() {
    const [folder] = await db
      .insert(documentFolders)
      .values({ schoolId: w.group.schoolId, name: 'Bulletins' })
      .returning();
    const [sub] = await db
      .insert(documentFolders)
      .values({ schoolId: w.group.schoolId, name: 'Primaire', parentId: folder.id })
      .returning();
    const created = await template(w.group.schoolId, null);
    await db
      .update(documentTemplates)
      .set({ folderId: sub.id })
      .where(eq(documentTemplates.id, created.id));
    await db.insert(documentTemplateVersions).values({
      templateId: created.id,
      version: 1,
      layout: { blocks: [{ type: 'text' }] },
      note: 'Première',
      publishedBy: SUPER_ADMIN,
    });
    await db.insert(gradingScales).values({
      schoolId: w.group.schoolId,
      settings: { preset: 'rdc' },
      createdBy: SUPER_ADMIN,
    });
    return { created, folder, sub, changes: (await pendingChanges(w.a.serverId)).changes };
  }

  it('writes folders, templates, versions and scales as the cloud has them, twice over', async () => {
    const { created, changes } = await cloudWrites();
    await clearDocuments();

    await applyCloudChanges(w.a.subSchoolId, changes);
    await applyCloudChanges(w.a.subSchoolId, changes);

    const [now] = await db
      .select()
      .from(documentTemplates)
      .where(eq(documentTemplates.id, created.id));
    // The author is an account that does not exist here, and that is fine.
    expect(now).toMatchObject({ name: 'Bulletin', createdBy: SUPER_ADMIN, subSchoolId: null });
    expect(await db.select().from(documentFolders)).toHaveLength(2);
    const [version] = await db.select().from(documentTemplateVersions);
    expect(version).toMatchObject({
      version: 1,
      note: 'Première',
      layout: { blocks: [{ type: 'text' }] },
    });
    expect((await db.select().from(gradingScales))[0].settings).toEqual({ preset: 'rdc' });
  });

  it('removes what the cloud removed, and keeps versions', async () => {
    const { folder, sub, changes } = await cloudWrites();
    await db.update(documentTemplates).set({ folderId: null });
    await db.delete(documentFolders).where(eq(documentFolders.id, sub.id));
    await db.delete(documentFolders).where(eq(documentFolders.id, folder.id));
    const all = (await pendingChanges(w.a.serverId)).changes;
    await clearDocuments();

    await applyCloudChanges(w.a.subSchoolId, all);

    expect(changes.length).toBeLessThan(all.length);
    expect(await db.select().from(documentFolders)).toEqual([]);
    expect(await db.select().from(documentTemplateVersions)).toHaveLength(1);
  });

  it("refuses another group's rows and another campus's template, and applies nothing", async () => {
    const mine = await template(w.group.schoolId, null);
    const theirs = await template(w.other.schoolId, null, 'Autre groupe');
    const sibling = await template(w.group.schoolId, w.b.subSchoolId, 'Pour B');
    const rowOf = async (id: string) =>
      (
        await db.execute<{ row: Record<string, unknown> }>(
          sql`SELECT to_jsonb(t) AS row FROM document_templates t WHERE id = ${id}`,
        )
      )[0].row;
    const rows = {
      mine: await rowOf(mine.id),
      theirs: await rowOf(theirs.id),
      sibling: await rowOf(sibling.id),
    };
    const entry = (row: Record<string, unknown>, seq: number) => ({
      seq,
      table: 'document_templates',
      op: 'upsert' as const,
      row,
    });
    await db.delete(documentTemplates);

    await expect(
      applyCloudChanges(w.a.subSchoolId, [entry(rows.mine, 1), entry(rows.theirs, 2)]),
    ).rejects.toThrow('another school');
    await expect(applyCloudChanges(w.a.subSchoolId, [entry(rows.sibling, 3)])).rejects.toThrow(
      'another campus',
    );
    expect(await db.select().from(documentTemplates)).toEqual([]);
  });

  it("starts with the group's and the campus's own, from the snapshot, and never a sibling's", async () => {
    await template(w.group.schoolId, null, 'Du groupe');
    await template(w.group.schoolId, w.a.subSchoolId, 'Pour A');
    await template(w.group.schoolId, w.b.subSchoolId, 'Pour B');
    await db
      .insert(gradingScales)
      .values({ schoolId: w.group.schoolId, settings: null, createdBy: SUPER_ADMIN });

    const snapshot = JSON.parse(
      JSON.stringify(
        await exportCampusSnapshot({ id: w.a.serverId, subSchoolId: w.a.subSchoolId }),
      ),
    );
    expect(
      snapshot.tables.document_templates.map((row: { name: string }) => row.name).sort(),
    ).toEqual(['Du groupe', 'Pour A']);

    // A server's database holds nothing yet.
    await db.execute(sql`SET session_replication_role = replica`);
    await db.execute(sql`DELETE FROM document_templates; DELETE FROM grading_scales`);
    await db.execute(sql`DELETE FROM school_servers; DELETE FROM sync_journal`);
    await db.execute(
      sql`DELETE FROM sub_schools; DELETE FROM schools; DELETE FROM districts; DELETE FROM cities; DELETE FROM departments; DELETE FROM countries`,
    );
    await db.execute(sql`SET session_replication_role = origin`);
    await db.execute(sql`DELETE FROM users; DELETE FROM workers`);

    await importCampusSnapshot(snapshot);

    expect(
      (await db.select().from(documentTemplates).orderBy(asc(documentTemplates.name))).map(
        (t) => t.name,
      ),
    ).toEqual(['Du groupe', 'Pour A']);
    expect(await db.select().from(gradingScales)).toHaveLength(1);
  });
});
