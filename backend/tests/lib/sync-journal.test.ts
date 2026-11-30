import request from 'supertest';
import { asc, eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import {
  cities,
  countries,
  districts,
  schools,
  subSchools,
  syncJournal,
  syncOutbox,
  syncSettings,
} from '@/db/schema';
import { applyCloudChanges } from '@/lib/school-server/apply-cloud-changes';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { createAdminIn, createTenant } from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();

async function campusWithServer() {
  const tenant = await createTenant();
  const { user: admin } = await createAdminIn(tenant.subSchoolId);
  const activate = async () => {
    const { code } = await servers.generateCode(tenant.subSchoolId, admin.id);
    return servers.activate({ code });
  };
  const server = await activate();
  return { ...tenant, admin, activate, ...server };
}

const journal = () => db.select().from(syncJournal).orderBy(asc(syncJournal.seq));

const fetchChanges = (token: string) =>
  request(app).get('/api/school-servers/changes').set('Authorization', `Server ${token}`);

const confirm = (token: string, seqs: number[]) =>
  request(app)
    .post('/api/school-servers/changes/ack')
    .set('Authorization', `Server ${token}`)
    .send({ seqs });

const renameSchool = (id: string, name: string) =>
  db.update(schools).set({ name }).where(eq(schools.id, id));

const CHAIN = ['countries', 'departments', 'cities', 'districts', 'schools'];

describe("the cloud's journal for a school's server (ADR-012 point 2)", () => {
  let c: Awaited<ReturnType<typeof campusWithServer>>;

  beforeEach(async () => {
    c = await campusWithServer();
  });

  it('queues a changed school, after the places it points to', async () => {
    await renameSchool(c.schoolId, 'Institut Mwanga');

    const entries = await journal();
    expect(entries.map((e) => e.tableName)).toEqual(CHAIN);
    expect(entries.at(-1)?.row).toMatchObject({ id: c.schoolId, name: 'Institut Mwanga' });
    expect(new Set(entries.map((e) => e.serverId))).toEqual(new Set([c.serverId]));
  });

  it('queues nothing for a campus without a server, nor for an unchanged row', async () => {
    const other = await createTenant();
    await renameSchool(other.schoolId, 'Sans serveur');
    const [school] = await db.select().from(schools).where(eq(schools.id, c.schoolId));
    await renameSchool(c.schoolId, school.name);

    expect(await journal()).toEqual([]);
  });

  it('queues the new district of a school that moved, before the school', async () => {
    const [city] = await db.select().from(cities).limit(1);
    const [district] = await db
      .insert(districts)
      .values({ name: 'Nouveau quartier', cityId: city.id })
      .returning();

    await db.update(schools).set({ districtId: district.id }).where(eq(schools.id, c.schoolId));

    const entries = await journal();
    expect(entries.map((e) => e.tableName)).toEqual(CHAIN);
    expect(entries.find((e) => e.tableName === 'districts')?.row.id).toBe(district.id);
  });

  it('gives a server its entries until it confirms exactly them', async () => {
    await renameSchool(c.schoolId, 'Un');

    const first = await fetchChanges(c.token).expect(200);
    expect(first.headers['cache-control']).toBe('no-store');
    const seqs = first.body.data.changes.map((e: { seq: number }) => e.seq);
    expect(seqs).toHaveLength(CHAIN.length);

    // All but the first: that one comes again.
    await confirm(c.token, seqs.slice(1)).expect(200);
    const again = await fetchChanges(c.token).expect(200);
    expect(again.body.data.changes.map((e: { seq: number }) => e.seq)).toEqual([seqs[0]]);
  });

  it("neither shows nor confirms another server's entries", async () => {
    const other = await campusWithServer();
    await renameSchool(c.schoolId, 'Le mien');
    const mine = (await journal()).map((e) => e.seq);

    expect((await fetchChanges(other.token).expect(200)).body.data.changes).toEqual([]);
    await confirm(other.token, mine).expect(200);

    expect((await fetchChanges(c.token)).body.data.changes).toHaveLength(mine.length);
  });

  it('refuses a revoked server', async () => {
    await servers.revoke(c.subSchoolId, c.admin.id);

    await fetchChanges(c.token).expect(401);
    await confirm(c.token, [1]).expect(401);
  });
});

describe("applying the cloud's changes on the school's server", () => {
  /** The cloud's entries for a change, then this database made a school's again. */
  async function fromCloud(change: (c: { schoolId: string; subSchoolId: string }) => unknown) {
    const c = await campusWithServer();
    await change(c);
    const changes = (await fetchChanges(c.token)).body.data.changes;
    await db.delete(syncJournal);
    return { ...c, changes };
  }

  it('writes the reference data as the cloud has it, and keeps it out of the outbox', async () => {
    const c = await fromCloud(({ schoolId }) => renameSchool(schoolId, 'Nom du cloud'));
    await renameSchool(c.schoolId, 'Ancien nom');
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });

    await applyCloudChanges(c.subSchoolId, c.changes);
    await applyCloudChanges(c.subSchoolId, c.changes);

    const [school] = await db.select().from(schools).where(eq(schools.id, c.schoolId));
    expect(school.name).toBe('Nom du cloud');
    expect(await db.select().from(syncOutbox)).toEqual([]);
  });

  it('refuses a table the cloud may not write, and applies nothing of the batch', async () => {
    const c = await fromCloud(({ schoolId }) => renameSchool(schoolId, 'Nom du cloud'));
    await renameSchool(c.schoolId, 'Ancien nom');

    await expect(
      applyCloudChanges(c.subSchoolId, [
        ...c.changes,
        { seq: 999, table: 'grades', op: 'upsert' as const, row: { id: crypto.randomUUID() } },
      ]),
    ).rejects.toThrow('may not write');

    const [school] = await db.select().from(schools).where(eq(schools.id, c.schoolId));
    expect(school.name).toBe('Ancien nom');
  });

  it('refuses another campus', async () => {
    const c = await fromCloud(({ subSchoolId }) =>
      db.update(subSchools).set({ name: 'Autre' }).where(eq(subSchools.id, subSchoolId)),
    );
    const other = await createTenant();

    await expect(applyCloudChanges(other.subSchoolId, c.changes)).rejects.toThrow('another campus');
  });

  it('creates a place the server did not have yet', async () => {
    const c = await campusWithServer();
    const [country] = await db.select().from(countries).limit(1);
    const row = { ...country, id: crypto.randomUUID(), code: 'NEW' };

    await applyCloudChanges(c.subSchoolId, [
      {
        seq: 1,
        table: 'countries',
        op: 'upsert' as const,
        row: {
          id: row.id,
          name: 'Nouveau pays',
          code: 'NEW',
          created_at: '2026-11-30T10:00:00',
          updated_at: '2026-11-30T10:00:00',
        },
      },
    ]);

    const [created] = await db.select().from(countries).where(eq(countries.id, row.id));
    expect(created.name).toBe('Nouveau pays');
  });
});
