import request from 'supertest';
import { eq } from 'drizzle-orm';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import { passwordResetCodes, syncOutbox, syncSettings } from '@/db/schema';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import { bearer } from '../setup/auth';
import {
  createStudent,
  createTeacherIn,
  createTenant,
  createUser,
  createWorker,
  type Tenant,
} from '../setup/factories';

const app = createApp();
const servers = new SchoolServersService();
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function campus() {
  const tenant: Tenant = await createTenant();
  const staff = async (role: 'director' | 'admin' | 'secretary') => {
    const worker = await createWorker(tenant.subSchoolId);
    const user = await createUser(role, { workerId: worker.id });
    const token = bearer({
      id: user.id,
      role,
      schoolId: tenant.schoolId,
      subSchoolId: tenant.subSchoolId,
    });
    return { user, token };
  };
  const director = await staff('director');
  const admin = await staff('admin');
  const secretary = await staff('secretary');
  const { teacher, user: teacherUser } = await createTeacherIn(tenant.subSchoolId);
  const student = await createStudent(tenant.subSchoolId);
  const studentUser = await createUser('student', { studentId: student.id });
  return { tenant, director, admin, secretary, teacher, teacherUser, studentUser, staff };
}
type Campus = Awaited<ReturnType<typeof campus>>;

const login = (identifier: string, password: string) =>
  request(app).post('/api/auth/login').send({ identifier, password });
const codeFor = (token: string, identifier: string) =>
  request(app)
    .post('/api/auth/password-reset-codes')
    .set('Authorization', token)
    .send({ identifier });
const reset = (identifier: string, code: string, password = 'nouveau-mot-de-passe') =>
  request(app).post('/api/auth/reset-password').send({ identifier, code, password });

describe('a one-time code to choose a new password (ADR-010 D4)', () => {
  let c: Campus;
  let teacher: string;
  beforeEach(async () => {
    c = await campus();
    teacher = c.teacherUser.email!;
  });

  it('lets the director hand a code over, and the teacher choose their password', async () => {
    const res = await codeFor(c.director.token, teacher).expect(201);
    expect(res.body.data.code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);

    await reset(teacher, res.body.data.code).expect(204);

    await login(teacher, 'nouveau-mot-de-passe').expect(200);
    await login(teacher, 'password123').expect(401);
  });

  it('keeps only a hash of the code, and lets it be typed any way', async () => {
    const { code } = (await codeFor(c.director.token, teacher).expect(201)).body.data;

    const [stored] = await db.select().from(passwordResetCodes);
    expect(stored.codeHash).not.toContain(code.replace('-', ''));

    await reset(teacher, ` ${code.toLowerCase().replace('-', ' ')} `).expect(204);
  });

  it('works once', async () => {
    const { code } = (await codeFor(c.director.token, teacher).expect(201)).body.data;
    await reset(teacher, code).expect(204);

    await reset(teacher, code, 'encore-un-autre-mot').expect(400);

    await login(teacher, 'nouveau-mot-de-passe').expect(200);
  });

  it('dies after five wrong tries, even for the right code', async () => {
    const { code } = (await codeFor(c.director.token, teacher).expect(201)).body.data;
    for (let i = 0; i < 5; i += 1) await reset(teacher, 'AAAA-AAAA').expect(400);

    const res = await reset(teacher, code).expect(429);

    expect(res.body.error.code).toBe('TOO_MANY_ATTEMPTS');
    await login(teacher, 'password123').expect(200);
  });

  it('does not work after 15 minutes', async () => {
    const { code } = (await codeFor(c.director.token, teacher).expect(201)).body.data;
    await db.update(passwordResetCodes).set({ expiresAt: new Date(Date.now() - 1000) });

    await reset(teacher, code).expect(400);
  });

  it('is replaced by a newer code for the same account', async () => {
    const first = (await codeFor(c.director.token, teacher).expect(201)).body.data.code;
    const second = (await codeFor(c.director.token, teacher).expect(201)).body.data.code;

    await reset(teacher, first).expect(400);
    await reset(teacher, second).expect(204);
  });

  it('says the same for an unknown account and a wrong code', async () => {
    const unknown = await reset('personne@ecole.test', 'AAAA-AAAA').expect(400);
    await codeFor(c.director.token, teacher).expect(201);
    const wrong = await reset(teacher, 'AAAA-AAAA').expect(400);

    expect(unknown.body.error.message).toBe(wrong.body.error.message);
  });

  it('ends the sessions the person had, and not the new one', async () => {
    const before = (await login(teacher, 'password123').expect(200)).body.data;
    await wait(1100);
    const { code } = (await codeFor(c.director.token, teacher).expect(201)).body.data;
    await reset(teacher, code).expect(204);

    await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: before.refreshToken })
      .expect(401);
    const after = (await login(teacher, 'nouveau-mot-de-passe').expect(200)).body.data;
    await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: after.refreshToken })
      .expect(200);
  });
});

describe('who may give a code, and to whom', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });

  it('is the director or the admin of the school, for its own people', async () => {
    await codeFor(c.admin.token, c.teacherUser.email!).expect(201);
    await codeFor(c.director.token, c.studentUser.email!).expect(201);
  });

  it("refuses another school's director, whoever the person, with the same answer as for nobody", async () => {
    const other = await campus();

    const theirs = await codeFor(other.director.token, c.teacherUser.email!).expect(404);
    const nobody = await codeFor(other.director.token, 'personne@ecole.test').expect(404);

    expect(theirs.body.error.message).toBe(nobody.body.error.message);
  });

  it('never opens an account with as many rights as the director’s, or more', async () => {
    await codeFor(c.director.token, c.admin.user.email!).expect(403);
    await codeFor(c.admin.token, c.director.user.email!).expect(403);
  });

  it('is not for a teacher, a student or anyone signed out', async () => {
    const teacherToken = bearer({
      id: c.teacherUser.id,
      role: 'teacher',
      schoolId: c.tenant.schoolId,
      subSchoolId: c.tenant.subSchoolId,
    });
    await codeFor(teacherToken, c.studentUser.email!).expect(403);
    await request(app)
      .post('/api/auth/password-reset-codes')
      .send({ identifier: c.teacherUser.email })
      .expect(401);
  });
});

describe('changing one’s own password', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });
  const change = (token: string, body: Record<string, unknown>) =>
    request(app).post('/api/auth/change-password').set('Authorization', token).send(body);
  const asTeacher = async () => {
    const tokens = (await login(c.teacherUser.email!, 'password123').expect(200)).body.data;
    return `Bearer ${tokens.accessToken as string}`;
  };

  it('needs the current password, and keeps this session going', async () => {
    const token = await asTeacher();

    await change(token, { currentPassword: 'faux', password: 'nouveau-mot-de-passe' }).expect(401);
    const res = await change(token, {
      currentPassword: 'password123',
      password: 'nouveau-mot-de-passe',
    }).expect(200);

    await login(c.teacherUser.email!, 'nouveau-mot-de-passe').expect(200);
    await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: res.body.data.refreshToken })
      .expect(200);
  });

  it('refuses a password that is too short', async () => {
    await change(await asTeacher(), { currentPassword: 'password123', password: 'court' }).expect(
      400,
    );
  });

  it('ends the other sessions', async () => {
    const other = (await login(c.teacherUser.email!, 'password123').expect(200)).body.data;
    await wait(1100);

    await change(await asTeacher(), {
      currentPassword: 'password123',
      password: 'nouveau-mot-de-passe',
    }).expect(200);

    await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: other.refreshToken })
      .expect(401);
  });
});

describe('where the school has its own server (ADR-010 D4)', () => {
  let c: Campus;
  beforeEach(async () => {
    c = await campus();
  });
  const activate = async () => {
    const { code } = await servers.generateCode(c.tenant.subSchoolId, c.admin.user.id);
    await servers.activate({ code });
  };

  it('is done at the school: the cloud refuses to give a code, or to change a password', async () => {
    const teacherToken = await request(app)
      .post('/api/auth/login')
      .send({ identifier: c.teacherUser.email, password: 'password123' });
    await activate();

    const res = await codeFor(c.director.token, c.teacherUser.email!).expect(409);
    expect(res.body.error.code).toBe('AT_SCHOOL');
    await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${teacherToken.body.data.accessToken as string}`)
      .send({ currentPassword: 'password123', password: 'nouveau-mot-de-passe' })
      .expect(409);
    await login(c.teacherUser.email!, 'password123').expect(200);
  });

  it('does not let a code made before the server be used in the cloud', async () => {
    const { code } = (await codeFor(c.director.token, c.teacherUser.email!).expect(201)).body.data;
    await activate();

    await reset(c.teacherUser.email!, code).expect(409);

    await login(c.teacherUser.email!, 'password123').expect(200);
  });

  it('is allowed at the school itself, and the new password goes up to the cloud', async () => {
    await activate();
    await db.insert(syncSettings).values({ key: 'outbox', value: 'on' });
    const { code } = (await codeFor(c.director.token, c.teacherUser.email!).expect(201)).body.data;
    await db.delete(syncOutbox);

    await reset(c.teacherUser.email!, code).expect(204);

    const sent = (await db.select().from(syncOutbox)).filter((e) => e.tableName === 'users');
    expect(sent).toHaveLength(1);
    expect(sent[0].row).toMatchObject({
      id: c.teacherUser.id,
      password_changed_at: expect.any(String),
    });
    const [account] = await db
      .select()
      .from((await import('@/db/schema')).users)
      .where(eq((await import('@/db/schema')).users.id, c.teacherUser.id));
    expect(sent[0].row).toMatchObject({ password: account.password });
  });
});
