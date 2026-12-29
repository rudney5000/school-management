import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { bearer } from '../setup/auth';
import { createTenant, createUser, createWorker, type Tenant } from '../setup/factories';

const app = createApp();

type Role = 'director' | 'admin' | 'secretary' | 'treasurer' | 'teacher' | 'worker';

/** An account tied to a staff record of the campus, with the token the API would give it. */
async function signedIn(tenant: Tenant, role: Role) {
  const worker = await createWorker(tenant.subSchoolId);
  const user = await createUser(role, { workerId: worker.id });
  const token = bearer({
    id: user.id,
    email: user.email ?? undefined,
    role,
    schoolId: tenant.schoolId,
    subSchoolId: tenant.subSchoolId,
  });
  return { worker, user, token };
}

describe('the accounts of the staff of a campus', () => {
  let tenant: Tenant;
  let director: Awaited<ReturnType<typeof signedIn>>;

  const api = (token: string) => ({
    list: () => request(app).get('/api/staff-accounts').set('Authorization', token),
    create: (body: object) =>
      request(app).post('/api/staff-accounts').set('Authorization', token).send(body),
    code: (userId: string) =>
      request(app).post(`/api/staff-accounts/${userId}/code`).set('Authorization', token),
    role: (userId: string, role: string) =>
      request(app)
        .patch(`/api/staff-accounts/${userId}`)
        .set('Authorization', token)
        .send({ role }),
    off: (userId: string) =>
      request(app).post(`/api/staff-accounts/${userId}/deactivate`).set('Authorization', token),
    on: (userId: string) =>
      request(app).post(`/api/staff-accounts/${userId}/activate`).set('Authorization', token),
  });
  const spend = (identifier: string, code: string, password = 'mot-de-passe-choisi') =>
    request(app).post('/api/auth/reset-password').send({ identifier, code, password });
  const login = (identifier: string, password: string) =>
    request(app).post('/api/auth/login').send({ identifier, password });

  beforeEach(async () => {
    tenant = await createTenant();
    director = await signedIn(tenant, 'director');
  });

  it('lists the staff with their account, and no salary', async () => {
    const colleague = await signedIn(tenant, 'secretary');
    const bare = await createWorker(tenant.subSchoolId);

    const res = await api(director.token).list().expect(200);
    const byWorker = new Map(
      res.body.data.map((m: { workerId: string }) => [m.workerId, m]),
    ) as Map<string, { account: Record<string, unknown> | null }>;

    expect(byWorker.get(bare.id)!.account).toBeNull();
    expect(byWorker.get(colleague.worker.id)!.account).toMatchObject({
      role: 'secretary',
      managed: true,
      isActive: true,
    });
    // The head's own account is shown, and cannot be changed from here.
    expect(byWorker.get(director.worker.id)!.account).toMatchObject({
      role: 'director',
      managed: false,
    });
    expect(JSON.stringify(res.body)).not.toContain('salary');
    expect(JSON.stringify(res.body)).not.toContain('password');
  });

  it('opens an account with a code, and the person chooses their own password', async () => {
    const worker = await createWorker(tenant.subSchoolId);

    const res = await api(director.token)
      .create({ workerId: worker.id, role: 'treasurer' })
      .expect(201);

    expect(res.body.data.code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(new Date(res.body.data.expiresAt).getTime()).toBeGreaterThan(Date.now() + 60 * 3600e3);
    expect(res.body.data.member.account).toMatchObject({ role: 'treasurer', email: worker.email });
    expect(JSON.stringify(res.body)).not.toMatch(/"password"/);

    // Nobody knows a password yet; the code gives access to choose one.
    await login(worker.email, 'password123').expect(401);
    await spend(worker.email, res.body.data.code).expect(204);
    const signedUp = await login(worker.email, 'mot-de-passe-choisi').expect(200);
    const claims = JSON.parse(
      Buffer.from(signedUp.body.data.accessToken.split('.')[1], 'base64url').toString(),
    );
    expect(claims.role).toBe('treasurer');
    expect(claims.subSchoolId).toBe(tenant.subSchoolId);
    // The code works once.
    await spend(worker.email, res.body.data.code).expect(400);
  });

  it('signs in by the phone or the username chosen instead of the email', async () => {
    const worker = await createWorker(tenant.subSchoolId);
    const res = await api(director.token)
      .create({
        workerId: worker.id,
        role: 'worker',
        identifier: { type: 'phone', value: '+243 81 234 5678' },
      })
      .expect(201);
    await spend('+243812345678', res.body.data.code).expect(204);
    await login('+243812345678', 'mot-de-passe-choisi').expect(200);
  });

  it('refuses a second account for the same person, an identifier taken, and another campus', async () => {
    const worker = await createWorker(tenant.subSchoolId);
    await api(director.token).create({ workerId: worker.id, role: 'worker' }).expect(201);
    await api(director.token).create({ workerId: worker.id, role: 'worker' }).expect(409);

    const other = await createWorker(tenant.subSchoolId);
    await api(director.token)
      .create({
        workerId: other.id,
        role: 'worker',
        identifier: { type: 'email', value: worker.email },
      })
      .expect(409);

    const elsewhere = await createWorker((await createTenant()).subSchoolId);
    await api(director.token).create({ workerId: elsewhere.id, role: 'worker' }).expect(404);
    await api(director.token).create({ workerId: other.id, role: 'admin' }).expect(400);
    await api(director.token).create({ workerId: other.id, role: 'director' }).expect(400);
  });

  it('keeps the secretary account to the director, and lets an admin open the others', async () => {
    const admin = await signedIn(tenant, 'admin');
    const worker = await createWorker(tenant.subSchoolId);
    await api(admin.token).create({ workerId: worker.id, role: 'secretary' }).expect(403);
    await api(admin.token).create({ workerId: worker.id, role: 'treasurer' }).expect(201);
  });

  it('is the direction’s: not the secretary, the treasurer or a teacher', async () => {
    const worker = await createWorker(tenant.subSchoolId);
    for (const role of ['secretary', 'treasurer', 'teacher'] as const) {
      const someone = await signedIn(tenant, role);
      await api(someone.token).list().expect(403);
      await api(someone.token).create({ workerId: worker.id, role: 'worker' }).expect(403);
    }
  });

  it('changes a role, never the head’s own or one’s own', async () => {
    const colleague = await signedIn(tenant, 'worker');
    await api(director.token).role(colleague.user.id, 'treasurer').expect(204);
    const after = (await api(director.token).list().expect(200)).body.data.find(
      (m: { workerId: string }) => m.workerId === colleague.worker.id,
    );
    expect(after.account.role).toBe('treasurer');

    await api(director.token).role(director.user.id, 'worker').expect(403);
    const admin = await signedIn(tenant, 'admin');
    await api(director.token).role(admin.user.id, 'worker').expect(403);
    await api(admin.token).role(colleague.user.id, 'secretary').expect(403);
  });

  it('turns an account off, which ends its sessions, and back on', async () => {
    const colleague = await signedIn(tenant, 'worker');
    const first = await api(director.token).create({
      workerId: (await createWorker(tenant.subSchoolId)).id,
      role: 'worker',
    });
    const handed = first.body.data;
    await spend(handed.member.email, handed.code).expect(204);
    const session = await login(handed.member.email, 'mot-de-passe-choisi').expect(200);
    const userId = handed.member.account.userId;

    await api(director.token).off(userId).expect(204);
    await login(handed.member.email, 'mot-de-passe-choisi').expect(401);
    await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: session.body.data.refreshToken })
      .expect(401);
    const listed = (await api(director.token).list().expect(200)).body.data.find(
      (m: { workerId: string }) => m.workerId === handed.member.workerId,
    );
    expect(listed.account.isActive).toBe(false);

    await api(director.token).on(userId).expect(204);
    await login(handed.member.email, 'mot-de-passe-choisi').expect(200);

    // Neither one's own account, nor the head's.
    await api(director.token).off(director.user.id).expect(403);
    const admin = await signedIn(tenant, 'admin');
    await api(director.token).off(admin.user.id).expect(403);
    await api(admin.token).off(colleague.user.id).expect(204);
  });

  it('gives a new code, which cancels the one that was waiting', async () => {
    const worker = await createWorker(tenant.subSchoolId);
    const created = await api(director.token)
      .create({ workerId: worker.id, role: 'worker' })
      .expect(201);
    const again = await api(director.token)
      .code(created.body.data.member.account.userId)
      .expect(200);
    expect(again.body.data.code).not.toBe(created.body.data.code);

    await spend(worker.email, created.body.data.code).expect(400);
    await spend(worker.email, again.body.data.code).expect(204);
  });

  it('never reaches the accounts of another school', async () => {
    const theirs = await createTenant();
    const stranger = await signedIn(theirs, 'worker');
    const outsider = await signedIn(await createTenant(), 'director');

    const listed = (await api(outsider.token).list().expect(200)).body.data;
    expect(listed.map((m: { workerId: string }) => m.workerId)).not.toContain(stranger.worker.id);
    await api(outsider.token).code(stranger.user.id).expect(404);
    await api(outsider.token).off(stranger.user.id).expect(404);
    await api(outsider.token).role(stranger.user.id, 'treasurer').expect(404);
    await api(outsider.token).create({ workerId: stranger.worker.id, role: 'worker' }).expect(404);
  });
});
