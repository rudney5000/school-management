import { mkdtemp, rm, stat } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { eq, sql } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/db';
import { grades, students, subSchoolLogos, syncOutbox, syncSettings, users } from '@/db/schema';
import { importCampusSnapshot, SnapshotImportError } from '@/lib/school-server/import-snapshot';
import { readIdentity } from '@/lib/school-server/identity';
import { activate, importFromCloud, ServerSetupError } from '@/lib/school-server/setup';
import {
  exportCampusSnapshot,
  type CampusSnapshot,
} from '@/modules/school-servers/campus-snapshot';
import { SchoolServersService } from '@/modules/school-servers/school-servers.service';
import {
  createAcademicPeriod,
  createAdminIn,
  createClass,
  createCourse,
  createEnrollment,
  createParent,
  createStudent,
  createSubSchool,
  createTeacherIn,
  createTenant,
  createUser,
  linkParentToStudent,
} from '../setup/factories';

/** Empties every table, as a freshly installed school server's database is. */
async function emptyDatabase() {
  const tables = await db.execute<{ tablename: string }>(
    sql`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  const deletes = tables.map((row) => `DELETE FROM "public"."${row.tablename}";`).join(' ');
  await db.execute(
    sql.raw(
      `SET session_replication_role = replica; ${deletes} SET session_replication_role = origin;`,
    ),
  );
}

/**
 * A campus as the cloud exports it, sent through JSON as over the network,
 * and the database then emptied. Includes a grade entered by a super-admin,
 * who never leaves the cloud.
 */
async function exportedCampus() {
  const tenant = await createTenant();
  const subSchoolId = tenant.subSchoolId;
  const { user: admin } = await createAdminIn(subSchoolId);
  const { teacher, user: teacherUser } = await createTeacherIn(subSchoolId);
  const student = await createStudent(subSchoolId);
  const parent = await createParent(subSchoolId);
  await linkParentToStudent(parent.id, student.id);
  const klass = await createClass(subSchoolId);
  await createEnrollment(student.id, klass.id);
  const course = await createCourse(subSchoolId);
  const period = await createAcademicPeriod(subSchoolId);
  const superAdmin = await createUser('super_admin');
  const base = { subSchoolId, studentId: student.id, courseId: course.id, classId: klass.id };
  await db.insert(grades).values([
    {
      ...base,
      academicPeriodId: period.id,
      gradeType: 'homework',
      score: '15',
      gradedBy: teacherUser.id,
      teacherId: teacher.id,
    },
    {
      ...base,
      academicPeriodId: period.id,
      gradeType: 'oral',
      score: '12',
      gradedBy: superAdmin.id,
    },
  ]);
  // Another campus, which must not come along.
  await createStudent(await createSubSchool(tenant.schoolId));
  // Its logo: bytes, which JSON carries as base64.
  const logo = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 255, 128, 7]);
  await db.insert(subSchoolLogos).values({ subSchoolId, mime: 'image/png', data: logo });

  const servers = new SchoolServersService();
  const { code } = await servers.generateCode(subSchoolId, admin.id);
  const server = await servers.activate({ code });
  const snapshot = JSON.parse(
    JSON.stringify(await exportCampusSnapshot({ id: server.serverId, subSchoolId })),
  ) as CampusSnapshot;

  const [teacherRow] = await db.select().from(users).where(eq(users.id, teacherUser.id));
  const [studentRow] = await db.select().from(students).where(eq(students.id, student.id));
  await emptyDatabase();
  return { snapshot, server, subSchoolId, teacherRow, studentRow, logo };
}

describe("importing a campus into its server's database (ADR-013 D4)", () => {
  it('loads every row the cloud exported, as it was', async () => {
    const { snapshot, teacherRow, studentRow, logo } = await exportedCampus();

    const report = await importCampusSnapshot(snapshot);

    for (const [name, rows] of Object.entries(snapshot.tables)) {
      expect(report.imported[name], name).toBe(rows.length);
    }
    // The teacher keeps their password, and dates come back as dates.
    const [teacher] = await db.select().from(users).where(eq(users.id, teacherRow.id));
    expect(teacher.password).toBe(teacherRow.password);
    const [student] = await db.select().from(students).where(eq(students.id, studentRow.id));
    expect(student.createdAt).toEqual(studentRow.createdAt);
    expect(await db.select().from(students)).toHaveLength(1);
    // The logo comes back as the same bytes.
    const [imported] = await db.select().from(subSchoolLogos);
    expect(imported.data.equals(logo)).toBe(true);
  });

  it('keeps a grade entered from outside the campus, without its author', async () => {
    const { snapshot } = await exportedCampus();

    const report = await importCampusSnapshot(snapshot);

    const imported = await db.select().from(grades);
    expect(imported).toHaveLength(2);
    expect(imported.find((g) => g.gradeType === 'oral')?.gradedBy).toBeNull();
    expect(imported.find((g) => g.gradeType === 'homework')?.gradedBy).not.toBeNull();
    expect(report.emptied['grades.graded_by']).toBe(1);
    expect(report.dropped).toEqual({});
  });

  it('turns the outbox on, without the imported rows in it (ADR-012)', async () => {
    const { snapshot } = await exportedCampus();

    await importCampusSnapshot(snapshot);

    expect(await db.select().from(syncSettings)).toEqual([{ key: 'outbox', value: 'on' }]);
    expect(await db.select().from(syncOutbox)).toEqual([]);
    // A change made on the school's server from now on is recorded.
    await db.update(grades).set({ score: '19' }).where(eq(grades.gradeType, 'homework'));
    expect(
      (await db.select().from(syncOutbox)).filter((entry) => entry.tableName === 'grades'),
    ).toHaveLength(1);
  });

  it('refuses a database that already holds a campus, and changes nothing', async () => {
    const { snapshot } = await exportedCampus();
    await importCampusSnapshot(snapshot);
    const before = await db.select().from(grades);

    await expect(importCampusSnapshot(snapshot)).rejects.toThrow(SnapshotImportError);

    expect(await db.select().from(grades)).toEqual(before);
  });
});

describe('setting up a school server from the command line', () => {
  let dir: string;
  let identityPath: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'ecolinga-identity-'));
    identityPath = path.join(dir, 'server-identity.json');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  /** The cloud's two routes, answered the way the real ones do. */
  function fakeCloud(snapshot: CampusSnapshot, server: { serverId: string; token: string }) {
    const calls: string[] = [];
    const fetchImpl = (async (url: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.endsWith('/activate')) {
        const { code } = JSON.parse(String(init?.body));
        return code === 'GOOD1-CODE2'
          ? Response.json(
              { success: true, data: { ...server, subSchoolId: snapshot.subSchoolId } },
              { status: 201 },
            )
          : Response.json(
              { success: false, error: { message: "Code d'activation invalide ou expiré" } },
              { status: 400 },
            );
      }
      const auth = new Headers(init?.headers).get('Authorization');
      return auth === `Server ${server.token}`
        ? Response.json({ success: true, data: snapshot })
        : Response.json(
            { success: false, error: { message: 'Invalid or revoked server token' } },
            { status: 401 },
          );
    }) as typeof fetch;
    return { fetchImpl, calls };
  }

  const options = { cloudUrl: 'https://cloud.test/', machineName: 'PC-ECOLE', version: '0.2.0' };

  it('activates, keeps the token in a file only its owner reads, and imports', async () => {
    const { snapshot, server } = await exportedCampus();
    const { fetchImpl, calls } = fakeCloud(snapshot, { serverId: server.serverId, token: 'tok' });

    const identity = await activate({ ...options, code: 'GOOD1-CODE2', identityPath, fetchImpl });
    const report = await importFromCloud({ identityPath, fetchImpl });

    expect(identity).toMatchObject({ cloudUrl: 'https://cloud.test', token: 'tok' });
    expect(await readIdentity(identityPath)).toEqual(identity);
    expect((await stat(identityPath)).mode & 0o777).toBe(0o600);
    expect(report.imported.students).toBe(1);
    expect(calls).toEqual([
      'POST https://cloud.test/api/school-servers/activate',
      'GET https://cloud.test/api/school-servers/snapshot',
    ]);
  });

  it('writes nothing for a bad code, and refuses to activate twice', async () => {
    const { snapshot, server } = await exportedCampus();
    const { fetchImpl } = fakeCloud(snapshot, { serverId: server.serverId, token: 'tok' });

    await expect(
      activate({ ...options, code: 'WRONG-CODE0', identityPath, fetchImpl }),
    ).rejects.toThrow("Code d'activation invalide ou expiré");
    expect(await readIdentity(identityPath)).toBeNull();

    await activate({ ...options, code: 'GOOD1-CODE2', identityPath, fetchImpl });
    await expect(
      activate({ ...options, code: 'GOOD1-CODE2', identityPath, fetchImpl }),
    ).rejects.toThrow(ServerSetupError);
  });
});
