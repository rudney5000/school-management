import { readFileSync } from 'fs';
import path from 'path';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '@/app';
import { db } from '@/db';
import {
  districts,
  gradingScales,
  schoolSignupRequests,
  schools,
  subSchools,
  users,
  workers,
} from '@/db/schema';
import { configureDocuments, getDocuments } from '@/modules/documents/documents.module';
import { COUNTRY_CODES } from '@/modules/school-signups/countries';
import { MAX_PENDING_REQUESTS } from '@/modules/school-signups/school-signups.service';
import { createIdentifiers } from '@/modules/auth/user-identifiers.service';
import { bearer } from '../setup/auth';
import { MemoryFiles } from '../setup/documents';
import { createTenant, createUser } from '../setup/factories';

const app = createApp();

const form = (overrides: Record<string, unknown> = {}) => ({
  establishmentType: 'school',
  schoolName: 'Lycée Saint-Joseph',
  countryCode: 'COG',
  city: 'Brazzaville',
  district: 'Bacongo',
  phone: '+242 06 111 22 33',
  email: 'contact@stjoseph.example',
  studentCount: 420,
  levels: ['primary', 'secondary'],
  gradingChoice: 'french',
  requesterFirstName: 'Aline',
  requesterLastName: 'Mabiala',
  requesterRole: 'director',
  requesterPhone: '+242 06 444 55 66',
  requesterEmail: 'Aline.Mabiala@example.org',
  consent: true,
  locale: 'fr',
  ...overrides,
});

const submit = (body: object) => request(app).post('/api/school-signups').send(body);
const stored = () => db.select().from(schoolSignupRequests);
const only = async () => (await stored())[0]!;

describe('asking to open a school', () => {
  it('records the request and gives a reference, creating no school', async () => {
    const res = await submit(form()).expect(201);

    expect(res.body.data.reference).toMatch(/^EC-[A-Z2-9]{6}$/);
    expect(await only()).toMatchObject({
      reference: res.body.data.reference,
      status: 'pending',
      requesterPhone: '+242064445566',
      requesterEmail: 'aline.mabiala@example.org',
      levels: ['primary', 'secondary'],
    });
    expect(await db.select().from(schools)).toEqual([]);
    expect(await db.select().from(users)).toEqual([]);
  });

  it('keeps the commune with the school’s address once accepted', async () => {
    await submit(
      form({ commune: 'Bacongo (arrondissement 2)', address: '12 avenue Matsoua' }),
    ).expect(201);
    const admin = await createUser('super_admin');

    await request(app)
      .post(`/api/school-signups/${(await only()).id}/accept`)
      .set('Authorization', bearer({ id: admin.id, role: 'super_admin', schoolId: '' }))
      .send({})
      .expect(201);

    const [school] = await db.select().from(schools);
    expect(school!.address).toBe('12 avenue Matsoua, Bacongo (arrondissement 2)');
  });

  it('offers the places a school added once it is accepted, names only', async () => {
    const places = async () =>
      (await request(app).get('/api/school-signups/places?country=COG').expect(200)).body.data;
    await submit(form({ commune: 'Bacongo', district: 'Quartier Neuf' })).expect(201);
    expect(await places()).toEqual([]);

    const admin = await createUser('super_admin');
    await request(app)
      .post(`/api/school-signups/${(await only()).id}/accept`)
      .set('Authorization', bearer({ id: admin.id, role: 'super_admin', schoolId: '' }))
      .send({ district: 'Quartier neuf' })
      .expect(201);

    // As the platform spelled it.
    expect(await places()).toEqual([
      { name: 'Brazzaville', communes: ['Bacongo'], quarters: ['Quartier neuf'] },
    ]);
    await request(app).get('/api/school-signups/places?country=XXX').expect(400);
  });

  it('knows every African country the form offers', () => {
    const file = path.resolve(__dirname, '../../../scripts/geo/african-countries.json');
    const african = Object.keys(JSON.parse(readFileSync(file, 'utf8')) as object);

    expect(african).toHaveLength(54);
    expect(COUNTRY_CODES).toEqual(expect.arrayContaining(african));
  });

  it('refuses an incomplete request', async () => {
    for (const bad of [
      form({ levels: [] }),
      form({ gradingChoice: undefined }),
      form({ gradingChoice: 'other' }),
      form({ consent: false }),
      form({ requesterEmail: '' }),
      form({ requesterPhone: 'call me' }),
      form({ countryCode: 'XXX' }),
      form({ password: 'secret-password' }),
    ]) {
      await submit(bad).expect(400);
    }
    expect(await stored()).toEqual([]);
  });

  it('takes higher education without levels or a grading scale', async () => {
    await submit(
      form({ establishmentType: 'higher', levels: [], gradingChoice: undefined }),
    ).expect(201);

    expect(await only()).toMatchObject({ establishmentType: 'higher', gradingChoice: null });
  });

  it('answers a program that fills the hidden field, and keeps nothing', async () => {
    const res = await submit(form({ website: 'https://spam.example' })).expect(201);

    expect(res.body.data.reference).toMatch(/^EC-/);
    expect(await stored()).toEqual([]);
  });

  it('keeps one waiting request per phone and per email', async () => {
    await submit(form()).expect(201);

    await submit(form({ requesterEmail: 'other@example.org' })).expect(409);
    await submit(form({ requesterPhone: '+242 05 000 00 00' })).expect(409);
    expect(await stored()).toHaveLength(1);
  });

  it('stops taking requests when too many are waiting', async () => {
    await submit(form()).expect(201);
    const { id: _id, ...row } = await only();
    await db.insert(schoolSignupRequests).values(
      Array.from({ length: MAX_PENDING_REQUESTS - 1 }, (_, i) => ({
        ...row,
        reference: `T-${i}`,
        requesterPhone: `+100${i}`,
        requesterEmail: `p${i}@example.org`,
      })),
    );

    await submit(
      form({ requesterPhone: '+242 05 999 99 99', requesterEmail: 'late@example.org' }),
    ).expect(429);
  });
});

describe('deciding on a request', () => {
  let platform: string;
  let id: string;

  beforeAll(() => {
    configureDocuments({ files: new MemoryFiles(), verifyBaseUrl: 'http://localhost:5173' });
  });
  afterAll(() => configureDocuments({}));

  beforeEach(async () => {
    const admin = await createUser('super_admin');
    platform = bearer({ id: admin.id, role: 'super_admin', schoolId: '' });
    await submit(form()).expect(201);
    id = (await only()).id;
  });

  const api = (method: 'get' | 'post', path: string, token = platform) =>
    request(app)[method](`/api/school-signups${path}`).set('Authorization', token);
  const accept = (body: object = {}, requestId = id) =>
    api('post', `/${requestId}/accept`).send(body);
  const another = async (overrides: Record<string, unknown>) => {
    await submit(
      form({
        requesterPhone: '+242 05 123 45 67',
        requesterEmail: 'second@example.org',
        schoolName: 'École Les Palmiers',
        email: undefined,
        ...overrides,
      }),
    ).expect(201);
    return (await stored()).find((r) => r.requesterEmail === 'second@example.org')!.id;
  };
  const choosePassword = (identifier: string, code: string) =>
    request(app)
      .post('/api/auth/reset-password')
      .send({ identifier, code, password: 'Un-mot-de-passe-2026' });

  it('is for the platform only: not for the public, nor for any school account', async () => {
    const tenant = await createTenant();
    for (const role of ['admin', 'director'] as const) {
      const account = await createUser(role);
      const token = bearer({
        id: account.id,
        role,
        schoolId: tenant.schoolId,
        subSchoolId: tenant.subSchoolId,
      });
      await api('get', '', token).expect(403);
      await api('get', `/${id}`, token).expect(403);
      await api('post', `/${id}/accept`, token).send({}).expect(403);
      await api('post', `/${id}/reject`, token).send({ reason: 'no reason' }).expect(403);
      await api('post', `/${id}/access-code`, token).expect(403);
    }
    await request(app).get('/api/school-signups').expect(401);
    await request(app).post(`/api/school-signups/${id}/accept`).send({}).expect(401);
    expect((await only()).status).toBe('pending');
  });

  it('lists the waiting requests and counts them', async () => {
    expect((await api('get', '/count').expect(200)).body.data).toEqual({ pending: 1 });
    const list = (await api('get', '?status=pending').expect(200)).body.data;
    expect(list.map((r: { id: string }) => r.id)).toEqual([id]);
    const one = (await api('get', `/${id}`).expect(200)).body.data;
    expect(one.checks).toEqual({
      similarSchools: [],
      similarRequests: [],
      emailInUse: false,
      phoneInUse: false,
    });
  });

  it('accepting creates the school, its campus and a director who can then sign in', async () => {
    const { data } = (await accept().expect(201)).body;

    const [school] = await db.select().from(schools);
    const [campus] = await db.select().from(subSchools);
    const [district] = await db.select().from(districts);
    const [scale] = await db.select().from(gradingScales);
    expect(school).toMatchObject({ name: 'Lycée Saint-Joseph', districtId: district!.id });
    expect(district!.name).toBe('Bacongo');
    expect(campus!.schoolId).toBe(school!.id);
    expect(scale).toMatchObject({ schoolId: school!.id, settings: { display: 'out_of_20' } });
    expect(data).toMatchObject({
      schoolId: school!.id,
      subSchoolId: campus!.id,
      identifier: 'aline.mabiala@example.org',
    });
    expect(new Date(data.expiresAt).getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);
    expect(await only()).toMatchObject({ status: 'accepted', subSchoolId: campus!.id });

    await choosePassword(data.identifier, data.code).expect(204);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ identifier: '+242064445566', password: 'Un-mot-de-passe-2026' })
      .expect(200);
    expect(jwt.decode(login.body.data.accessToken)).toMatchObject({
      role: 'director',
      schoolId: school!.id,
      subSchoolId: campus!.id,
    });
  });

  it('does not make two schools of one request', async () => {
    const results = await Promise.all([accept(), accept()]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await db.select().from(schools)).toHaveLength(1);
  });

  it('puts two schools of one district in the same place, however it is typed', async () => {
    await accept().expect(201);
    const second = await another({ city: 'BRAZZAVILLE', district: 'bacongo' });
    await accept({}, second).expect(201);

    expect(await db.select().from(districts)).toHaveLength(1);
  });

  it('asks for the country and the scale the request left open', async () => {
    const second = await another({
      countryCode: 'OTHER',
      gradingChoice: 'other',
      gradingOther: 'Letters A to F',
    });

    await accept({}, second).expect(400);
    await accept({ countryName: 'Ghana', countryCode: 'gha' }, second).expect(400);
    await accept({ countryName: 'Ghana', countryCode: 'gha', grading: 'percent' }, second).expect(
      201,
    );
  });

  it('does not accept higher education', async () => {
    const second = await another({
      establishmentType: 'higher',
      levels: [],
      gradingChoice: undefined,
    });

    await accept({}, second).expect(409);
    expect(await db.select().from(schools)).toEqual([]);
  });

  it('creates nothing when the email already has an account', async () => {
    const account = await createUser('parent');
    await createIdentifiers(account.id, { email: 'aline.mabiala@example.org' });

    const one = (await api('get', `/${id}`).expect(200)).body.data;
    expect(one.checks.emailInUse).toBe(true);
    await accept().expect(409);

    expect(await db.select().from(schools)).toEqual([]);
    expect(await db.select().from(workers)).toEqual([]);
    expect((await only()).status).toBe('pending');
  });

  it('gives the new school its base templates, so it can issue documents at once', async () => {
    const { schoolId } = (await accept().expect(201)).body.data;
    const [accepted] = await db
      .select({ director: schoolSignupRequests.directorUserId })
      .from(schoolSignupRequests)
      .where(eq(schoolSignupRequests.id, id));

    const templates = await getDocuments().templates.list(
      { userId: accepted!.director!, schoolId },
      schoolId,
    );
    const published = (type: string) =>
      templates.find((t) => t.documentType === type && t.activeVersion !== null);

    expect(published('enrollment')).toBeDefined();
    expect(published('teacher_contract')).toBeDefined();
    // The report card is opened to the secretary and the admin from the start.
    expect(published('bulletin')).toMatchObject({ delegable: true });
  });

  it('leaves out a school email another school holds, rather than blocking the request', async () => {
    await accept().expect(201);
    const second = await another({ email: 'contact@stjoseph.example' });

    await accept({}, second).expect(201);

    const emails = (await db.select().from(schools)).map((s) => s.email);
    expect(emails.sort()).toEqual(['contact@stjoseph.example', null]);
  });

  it('keeps the reason of a refusal, and lets the person ask again', async () => {
    await api('post', `/${id}/reject`).send({ reason: 'x' }).expect(400);
    await api('post', `/${id}/reject`).send({ reason: 'School unknown' }).expect(200);

    expect(await only()).toMatchObject({ status: 'rejected', rejectionReason: 'School unknown' });
    await accept().expect(409);
    await submit(form()).expect(201);
  });

  it('gives another code until the director has chosen a password, not after', async () => {
    await api('post', `/${id}/access-code`).expect(409);
    const first = (await accept().expect(201)).body.data;

    const second = (await api('post', `/${id}/access-code`).expect(201)).body.data;
    await choosePassword(first.identifier, first.code).expect(400);
    await choosePassword(second.identifier, second.code).expect(204);

    await api('post', `/${id}/access-code`).expect(409);
    const [director] = await db.select().from(users).where(eq(users.role, 'director'));
    expect(director!.passwordChangedAt).not.toBeNull();
  });
});
