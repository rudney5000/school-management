import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { schoolServers, serverActivationCodes } from '@/db/schema';
import { bearer } from '../setup/auth';
import { createAdminIn, createTenant, type Tenant } from '../setup/factories';

const app = createApp();

async function adminOf(tenant: Tenant, role: 'admin' | 'teacher' = 'admin') {
  const { user } = await createAdminIn(tenant.subSchoolId);
  return bearer({ id: user.id, role, schoolId: tenant.schoolId, subSchoolId: tenant.subSchoolId });
}

async function newCode(auth: string): Promise<string> {
  const response = await request(app)
    .post('/api/school-servers/activation-codes')
    .set('Authorization', auth)
    .expect(201);
  return response.body.data.code;
}

const activate = (code: string) =>
  request(app)
    .post('/api/school-servers/activate')
    .send({ code, machineName: 'PC-SECRETARIAT', version: '0.2.0' });

const asServer = (token: string) =>
  request(app).get('/api/school-servers/me').set('Authorization', `Server ${token}`);

describe('school servers (ADR-013 D4)', () => {
  let tenant: Tenant;
  let admin: string;

  beforeEach(async () => {
    tenant = await createTenant();
    admin = await adminOf(tenant);
  });

  it('turns a PC into the campus server with a one-time code', async () => {
    const code = await newCode(admin);
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/);

    const pending = await request(app).get('/api/school-servers').set('Authorization', admin);
    expect(pending.body.data).toMatchObject({ status: 'none', pendingCode: {} });

    // Typed by hand: any case, with or without the dash.
    const activated = await activate(code.toLowerCase().replace('-', ' ')).expect(201);
    expect(activated.body.data).toMatchObject({ subSchoolId: tenant.subSchoolId });

    const me = await asServer(activated.body.data.token).expect(200);
    expect(me.body.data).toEqual({
      id: activated.body.data.serverId,
      subSchoolId: tenant.subSchoolId,
    });

    const status = await request(app).get('/api/school-servers').set('Authorization', admin);
    expect(status.body.data).toMatchObject({
      status: 'active',
      server: { machineName: 'PC-SECRETARIAT', version: '0.2.0' },
      pendingCode: null,
    });
  });

  it('keeps only hashes of codes and tokens', async () => {
    const code = await newCode(admin);
    const { token } = (await activate(code).expect(201)).body.data;

    const [codeRow] = await db.select().from(serverActivationCodes);
    const [serverRow] = await db.select().from(schoolServers);
    expect(JSON.stringify(codeRow)).not.toContain(code);
    expect(JSON.stringify(serverRow)).not.toContain(token);
  });

  it('refuses a code that was used, replaced by a newer one, or expired', async () => {
    const used = await newCode(admin);
    await activate(used).expect(201);
    expect((await activate(used).expect(400)).body.error.code).toBe('ACTIVATION_CODE_INVALID');

    const replaced = await newCode(admin);
    await newCode(admin);
    await activate(replaced).expect(400);

    const expired = await newCode(admin);
    await db
      .update(serverActivationCodes)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(serverActivationCodes.subSchoolId, tenant.subSchoolId));
    await activate(expired).expect(400);

    await activate('AAAAA-AAAAA').expect(400);
  });

  it('lets only one of two PCs use the same code at once', async () => {
    const code = await newCode(admin);

    const results = await Promise.all([activate(code), activate(code)]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
  });

  it('keeps one active server per campus: a new activation revokes the old one', async () => {
    const first = (await activate(await newCode(admin)).expect(201)).body.data.token;
    const second = (await activate(await newCode(admin)).expect(201)).body.data.token;

    await asServer(first).expect(401);
    await asServer(second).expect(200);
    const active = (await db.select().from(schoolServers)).filter((s) => !s.revokedAt);
    expect(active).toHaveLength(1);
  });

  it('cuts off a revoked server', async () => {
    const { token } = (await activate(await newCode(admin)).expect(201)).body.data;

    await request(app).post('/api/school-servers/revoke').set('Authorization', admin).expect(204);

    await asServer(token).expect(401);
    const status = await request(app).get('/api/school-servers').set('Authorization', admin);
    expect(status.body.data.status).toBe('revoked');
    await request(app).post('/api/school-servers/revoke').set('Authorization', admin).expect(404);
  });

  it("refuses another school's admin, a teacher, and a missing or person's token", async () => {
    const other = await createTenant();
    const otherAdmin = await adminOf(other);
    await newCode(admin);

    await request(app)
      .post('/api/school-servers/activation-codes')
      .query({ subSchoolId: tenant.subSchoolId })
      .set('Authorization', otherAdmin)
      .expect(201)
      .then((r) => expect(r.body.data.code).toBeDefined());
    // That code is for the other school's own campus, never for ours.
    const ours = await request(app).get('/api/school-servers').set('Authorization', admin);
    expect(ours.body.data.status).toBe('none');

    await request(app)
      .post('/api/school-servers/activation-codes')
      .set('Authorization', await adminOf(tenant, 'teacher'))
      .expect(403);

    await request(app).get('/api/school-servers/me').expect(401);
    await request(app).get('/api/school-servers/me').set('Authorization', admin).expect(401);
  });
});
