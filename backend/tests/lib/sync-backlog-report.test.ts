import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { schoolServers } from '@/db/schema';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { bearer } from '../setup/auth';
import { createAdminIn, createTenant } from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();

async function campus() {
  const tenant = await createTenant();
  const { user: admin } = await createAdminIn(tenant.subSchoolId);
  const { code } = await servers.generateCode(tenant.subSchoolId, admin.id);
  const server = await servers.activate({ code });
  const token = bearer({
    id: admin.id,
    role: 'admin',
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  return { ...tenant, server, admin: token, adminId: admin.id };
}

describe("what the cloud knows of a server's backlog (ADR-012)", () => {
  let c: Awaited<ReturnType<typeof campus>>;
  beforeEach(async () => {
    c = await campus();
  });

  const report = (token: string, body: object) =>
    request(app)
      .post('/api/school-servers/report')
      .set('Authorization', `Server ${token}`)
      .send(body);
  const status = async () =>
    (await request(app).get('/api/school-servers').set('Authorization', c.admin).expect(200)).body
      .data;

  it('knows nothing until the server first reports', async () => {
    expect((await status()).server.backlog).toBeNull();
  });

  it('keeps the last report, and when it came', async () => {
    const oldestAt = '2026-11-28T08:00:00.000Z';

    await report(c.server.token, {
      pending: 214,
      oldestAt,
      byTable: { grades: 180, student_attendances: 34 },
    }).expect(200);

    const { backlog } = (await status()).server;
    expect(backlog).toMatchObject({
      pending: 214,
      oldestAt,
      byTable: { grades: 180, student_attendances: 34 },
    });
    expect(new Date(backlog.reportedAt).getTime()).toBeGreaterThan(Date.now() - 60_000);
  });

  it('replaces the last report, and an empty one clears the backlog', async () => {
    await report(c.server.token, { pending: 5, oldestAt: null, byTable: { grades: 5 } }).expect(
      200,
    );
    await report(c.server.token, { pending: 0, oldestAt: null, byTable: {} }).expect(200);

    expect((await status()).server.backlog).toMatchObject({ pending: 0, byTable: {} });
  });

  it('refuses what is not a report, and keeps the previous one', async () => {
    await report(c.server.token, { pending: 1, oldestAt: null, byTable: { grades: 1 } }).expect(
      200,
    );

    for (const bad of [
      { pending: -1, oldestAt: null, byTable: {} },
      { pending: 1, oldestAt: 'yesterday', byTable: {} },
      { pending: 1, oldestAt: null, byTable: { passwords: 1 } },
      { pending: 1, oldestAt: null, byTable: {}, extra: true },
      { oldestAt: null, byTable: {} },
    ]) {
      await report(c.server.token, bad).expect(400);
    }
    expect((await status()).server.backlog.pending).toBe(1);
  });

  it('is only taken from the campus’s own active server', async () => {
    await request(app)
      .post('/api/school-servers/report')
      .send({ pending: 1, oldestAt: null, byTable: {} })
      .expect(401);
    await request(app)
      .post('/api/school-servers/report')
      .set('Authorization', c.admin)
      .send({ pending: 1, oldestAt: null, byTable: {} })
      .expect(401);

    await servers.revoke(c.subSchoolId, c.adminId);
    await report(c.server.token, { pending: 9, oldestAt: null, byTable: {} }).expect(401);
    const [stored] = await db
      .select()
      .from(schoolServers)
      .where(eq(schoolServers.id, c.server.serverId));
    expect(stored!.pendingChanges).toBeNull();
  });
});
