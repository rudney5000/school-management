import { randomBytes, randomInt } from 'crypto';
import bcrypt from 'bcryptjs';
import { and, count, desc, eq, ilike, ne, sql } from 'drizzle-orm';
import { db } from '@/db';
import {
  cities,
  countries,
  departments,
  districts,
  gradingScales,
  schoolSignupRequests,
  schools,
  subSchools,
  userIdentifiers,
  users,
  workers,
} from '@/db/schema';
import { createIdentifiers, normalizeIdentifier } from '@/modules/auth/user-identifiers.service';
import { issueResetCode } from '@/modules/auth/password.service';
import { DEFAULT_SCALE, FRENCH_SCALE } from '@/modules/grading/grading';
import { AppError } from '@/shared/errors/app-error';
import { isUniqueViolation } from '@/shared/utils/pg-errors';
import { env } from '@/config/env';
import { installBaseTemplatesFor } from '@/modules/documents/starters/install-base-templates';
import { COUNTRY_NAMES, OTHER_COUNTRY } from './countries';
import type { AcceptInput, SignupInput } from './school-signups.schema';

export type SignupRequest = typeof schoolSignupRequests.$inferSelect;

/** Beyond this many waiting, the form refuses: a flood must not fill the database. */
export const MAX_PENDING_REQUESTS = 200;
/** How long a new director has to choose their password: time to reach them by phone. */
export const ACCESS_CODE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const randomCode = (length: number) =>
  Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
const newReference = () => `EC-${randomCode(6)}`;

type Tx = Parameters<Parameters<(typeof db)['transaction']>[0]>[0];

const notFound = () => new AppError('NOT_FOUND', 'Request not found', 404);
const conflict = (message: string) => new AppError('CONFLICT', message, 409);

/** Matches a name whatever its case, without reading `%` or `_` in it as wildcards. */
const literal = (value: string) => value.replace(/[\\%_]/g, '\\$&');

/** The short code a department carries, from the letters of its name. */
const shortCode = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toUpperCase()
    .slice(0, 10) || 'DEPT';

async function findOrCreateLocation(
  tx: Tx,
  place: {
    countryCode: string;
    countryName: string;
    department: string;
    city: string;
    district: string;
  },
): Promise<string> {
  const [country] = await tx
    .select({ id: countries.id })
    .from(countries)
    .where(
      sql`${countries.code} = ${place.countryCode} OR lower(${countries.name}) = lower(${place.countryName})`,
    )
    .limit(1);
  const countryId =
    country?.id ??
    (
      await tx
        .insert(countries)
        .values({ name: place.countryName, code: place.countryCode })
        .returning({ id: countries.id })
    )[0]!.id;

  const [department] = await tx
    .select({ id: departments.id })
    .from(departments)
    .where(
      and(eq(departments.countryId, countryId), ilike(departments.name, literal(place.department))),
    )
    .limit(1);
  const departmentId =
    department?.id ??
    (
      await tx
        .insert(departments)
        .values({ name: place.department, code: shortCode(place.department), countryId })
        .returning({ id: departments.id })
    )[0]!.id;

  const [city] = await tx
    .select({ id: cities.id })
    .from(cities)
    .where(and(eq(cities.departmentId, departmentId), ilike(cities.name, literal(place.city))))
    .limit(1);
  const cityId =
    city?.id ??
    (
      await tx
        .insert(cities)
        .values({ name: place.city, departmentId })
        .returning({ id: cities.id })
    )[0]!.id;

  const [district] = await tx
    .select({ id: districts.id })
    .from(districts)
    .where(and(eq(districts.cityId, cityId), ilike(districts.name, literal(place.district))))
    .limit(1);
  return (
    district?.id ??
    (
      await tx
        .insert(districts)
        .values({ name: place.district, cityId })
        .returning({ id: districts.id })
    )[0]!.id
  );
}

/** A readable code nobody else holds: the name's letters and a random end. */
function schoolCode(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toUpperCase()
    .slice(0, 12);
  return `${slug || 'SCHOOL'}-${randomCode(4)}`;
}

/**
 * Requests to open a school. Anyone may send one; only the platform's
 * super-admin turns it into a school, a campus and a director's account.
 */
export class SchoolSignupsService {
  async submit(input: SignupInput, now = new Date()): Promise<{ reference: string }> {
    // Answered as a success, so the program learns nothing; nothing is kept.
    if (input.website) return { reference: newReference() };

    const [{ pending }] = await db
      .select({ pending: count() })
      .from(schoolSignupRequests)
      .where(eq(schoolSignupRequests.status, 'pending'));
    if (pending >= MAX_PENDING_REQUESTS) {
      throw new AppError('RATE_LIMITED', 'Too many requests are waiting, try again later', 429);
    }

    const isSchool = input.establishmentType === 'school';
    const reference = newReference();
    try {
      await db.insert(schoolSignupRequests).values({
        reference,
        establishmentType: input.establishmentType,
        schoolName: input.schoolName,
        countryCode: input.countryCode,
        city: input.city,
        commune: input.commune,
        district: input.district,
        address: input.address,
        phone: input.phone,
        email: input.email,
        studentCount: input.studentCount,
        levels: isSchool ? [...new Set(input.levels)] : [],
        gradingChoice: isSchool ? input.gradingChoice : null,
        gradingOther: isSchool && input.gradingChoice === 'other' ? input.gradingOther : null,
        requesterFirstName: input.requesterFirstName,
        requesterLastName: input.requesterLastName,
        requesterRole: input.requesterRole,
        requesterPhone: normalizeIdentifier('phone', input.requesterPhone),
        requesterEmail: input.requesterEmail,
        locale: input.locale,
        consentAt: now,
        createdAt: now,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('A request from this phone or email is already waiting');
      }
      throw error;
    }
    return { reference };
  }

  /**
   * The places of the accepted requests of a country, offered to the next school
   * that signs up: what a school added is shared only once the platform let it
   * in. Names only, nothing about who asked.
   */
  async addedPlaces(countryCode: string) {
    const rows = await db
      .selectDistinct({
        city: schoolSignupRequests.city,
        commune: schoolSignupRequests.commune,
        district: schoolSignupRequests.district,
      })
      .from(schoolSignupRequests)
      .where(
        and(
          eq(schoolSignupRequests.status, 'accepted'),
          eq(schoolSignupRequests.countryCode, countryCode),
        ),
      );
    const cities = new Map<string, { communes: Set<string>; quarters: Set<string> }>();
    for (const row of rows) {
      const city = cities.get(row.city) ?? { communes: new Set(), quarters: new Set() };
      if (row.commune) city.communes.add(row.commune);
      city.quarters.add(row.district);
      cities.set(row.city, city);
    }
    return [...cities].map(([name, { communes, quarters }]) => ({
      name,
      communes: [...communes],
      quarters: [...quarters],
    }));
  }

  list(status?: string): Promise<SignupRequest[]> {
    return db
      .select()
      .from(schoolSignupRequests)
      .where(status ? eq(schoolSignupRequests.status, status) : undefined)
      .orderBy(desc(schoolSignupRequests.createdAt))
      .limit(500);
  }

  async pendingCount(): Promise<{ pending: number }> {
    const [row] = await db
      .select({ pending: count() })
      .from(schoolSignupRequests)
      .where(eq(schoolSignupRequests.status, 'pending'));
    return { pending: row!.pending };
  }

  /** One request, with what to check before accepting it. */
  async get(id: string) {
    const request = await this.find(id);
    const similarSchools = await db
      .select({ id: schools.id, name: schools.name, code: schools.code })
      .from(schools)
      .where(ilike(schools.name, `%${literal(request.schoolName)}%`))
      .limit(10);
    const similarRequests = await db
      .select({
        id: schoolSignupRequests.id,
        reference: schoolSignupRequests.reference,
        status: schoolSignupRequests.status,
      })
      .from(schoolSignupRequests)
      .where(
        and(
          ne(schoolSignupRequests.id, id),
          ilike(schoolSignupRequests.schoolName, literal(request.schoolName)),
        ),
      )
      .limit(10);
    return {
      ...request,
      checks: {
        similarSchools,
        similarRequests,
        emailInUse: await this.emailInUse(request.requesterEmail),
        phoneInUse: await this.identifierInUse(request.requesterPhone),
      },
    };
  }

  /**
   * Creates the school, its first campus and its director's account, all or
   * nothing. The director has no password until they choose one with the code
   * returned here, which the super-admin hands over.
   */
  async accept(id: string, input: AcceptInput, actorId: string, now = new Date()) {
    // Hashed outside the transaction: nobody knows it, it only fills the column.
    const password = await bcrypt.hash(randomBytes(32).toString('hex'), 10);
    let directorId = '';
    try {
      const accepted = await db.transaction(async (tx) => {
        const request = await this.lockPending(tx, id);
        if (request.establishmentType !== 'school') {
          throw conflict('Higher education is not supported yet');
        }

        const countryCode =
          request.countryCode === OTHER_COUNTRY ? input.countryCode : request.countryCode;
        const countryName =
          request.countryCode === OTHER_COUNTRY
            ? input.countryName
            : COUNTRY_NAMES[request.countryCode];
        if (!countryCode || !countryName) {
          throw new AppError('BAD_REQUEST', 'Give the country name and its 3-letter code', 400);
        }
        const grading =
          input.grading ?? (request.gradingChoice === 'other' ? null : request.gradingChoice);
        if (!grading) {
          throw new AppError('BAD_REQUEST', 'Choose the grading scale of the school', 400);
        }
        if (await this.emailInUse(request.requesterEmail, tx)) {
          throw conflict('An account already uses this email');
        }

        const city = input.city ?? request.city;
        const districtId = await findOrCreateLocation(tx, {
          countryCode,
          countryName,
          department: input.department ?? city,
          city,
          district: input.district ?? request.district,
        });

        // A school has no field for its commune: it is kept with the address.
        const address =
          [request.address, input.commune ?? request.commune].filter(Boolean).join(', ') || null;
        const code = schoolCode(request.schoolName);
        // A school's email is unique, and nobody can edit a request: an address
        // another school holds is left out rather than blocking this one forever.
        const [emailHolder] = request.email
          ? await tx
              .select({ id: schools.id })
              .from(schools)
              .where(ilike(schools.email, literal(request.email)))
              .limit(1)
          : [];
        const [school] = await tx
          .insert(schools)
          .values({
            name: request.schoolName,
            code,
            email: emailHolder ? null : request.email,
            phone: request.phone,
            address,
            districtId,
          })
          .returning({ id: schools.id });
        const [campus] = await tx
          .insert(subSchools)
          .values({
            name: request.schoolName,
            code: `${code}-1`,
            phone: request.phone,
            address,
            schoolId: school!.id,
          })
          .returning({ id: subSchools.id });
        const [worker] = await tx
          .insert(workers)
          .values({
            firstName: request.requesterFirstName,
            lastName: request.requesterLastName,
            email: request.requesterEmail,
            phone: request.requesterPhone,
            jobTitle: request.requesterRole === 'promoter' ? 'Promoteur' : 'Directeur',
            subSchoolId: campus!.id,
          })
          .returning({ id: workers.id });
        const [director] = await tx
          .insert(users)
          .values({ password, role: 'director', workerId: worker!.id })
          .returning({ id: users.id });
        directorId = director!.id;
        // A phone another account signs in with stays theirs: email is enough.
        const phoneTaken = await this.identifierInUse(request.requesterPhone, tx);
        await createIdentifiers(
          director!.id,
          {
            email: request.requesterEmail,
            phone: phoneTaken ? undefined : request.requesterPhone,
          },
          tx,
        );
        await tx.update(workers).set({ userId: director!.id }).where(eq(workers.id, worker!.id));
        await tx.insert(gradingScales).values({
          schoolId: school!.id,
          settings: grading === 'french' ? FRENCH_SCALE : DEFAULT_SCALE,
          createdBy: actorId,
        });

        await tx
          .update(schoolSignupRequests)
          .set({
            status: 'accepted',
            // As the platform spelled them: these are what the next school is offered.
            countryCode,
            city,
            district: input.district ?? request.district,
            commune: input.commune ?? request.commune,
            decidedAt: now,
            decidedBy: actorId,
            schoolId: school!.id,
            subSchoolId: campus!.id,
            directorUserId: director!.id,
          })
          .where(eq(schoolSignupRequests.id, id));

        return {
          schoolId: school!.id,
          subSchoolId: campus!.id,
          identifier: request.requesterEmail,
          ...(await this.newAccessCode(tx, director!.id, actorId, now)),
        };
      });
      await this.installTemplates(accepted.schoolId, directorId);
      return accepted;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw conflict('The school or the director’s email or phone already exists');
      }
      throw error;
    }
  }

  async reject(id: string, reason: string, actorId: string, now = new Date()): Promise<void> {
    await db.transaction(async (tx) => {
      await this.lockPending(tx, id);
      await tx
        .update(schoolSignupRequests)
        .set({ status: 'rejected', rejectionReason: reason, decidedAt: now, decidedBy: actorId })
        .where(eq(schoolSignupRequests.id, id));
    });
  }

  /**
   * Another code for a director who lost or let expire the first one. Only until
   * they chose a password: after that the platform does not reset their account.
   */
  async renewAccessCode(id: string, actorId: string, now = new Date()) {
    const request = await this.find(id);
    if (request.status !== 'accepted' || !request.directorUserId) {
      throw conflict('This request has no director account');
    }
    const [director] = await db
      .select({ passwordChangedAt: users.passwordChangedAt })
      .from(users)
      .where(eq(users.id, request.directorUserId));
    if (!director) throw notFound();
    if (director.passwordChangedAt) {
      throw conflict('The director already chose a password');
    }
    return db.transaction(async (tx) => ({
      identifier: request.requesterEmail,
      ...(await this.newAccessCode(tx, request.directorUserId!, actorId, now)),
    }));
  }

  /**
   * The new school's base templates (enrollment sheet, report card, contract…), so
   * it can issue documents at once. A failure must not undo the school: they are
   * installed again at the next start.
   */
  private async installTemplates(schoolId: string, directorId: string): Promise<void> {
    if (env.DEPLOYMENT_MODE === 'school') return;
    try {
      await installBaseTemplatesFor(schoolId, directorId);
    } catch (error) {
      console.warn(
        'Base document templates not installed for the new school:',
        error instanceof Error ? error.message : error,
      );
    }
  }

  private async newAccessCode(tx: Tx, userId: string, createdBy: string, now: Date) {
    const expiresAt = new Date(now.getTime() + ACCESS_CODE_TTL_MS);
    const code = await issueResetCode(tx, { userId, createdBy, expiresAt, now });
    return { code, expiresAt };
  }

  private async find(id: string): Promise<SignupRequest> {
    const [request] = await db
      .select()
      .from(schoolSignupRequests)
      .where(eq(schoolSignupRequests.id, id));
    if (!request) throw notFound();
    return request;
  }

  /** Locked, so two clicks on "accept" cannot make two schools. */
  private async lockPending(tx: Tx, id: string): Promise<SignupRequest> {
    const [request] = await tx
      .select()
      .from(schoolSignupRequests)
      .where(eq(schoolSignupRequests.id, id))
      .for('update');
    if (!request) throw notFound();
    if (request.status !== 'pending') throw conflict('This request was already decided');
    return request;
  }

  private async identifierInUse(value: string, executor: Tx | typeof db = db): Promise<boolean> {
    const rows = await executor
      .select({ id: userIdentifiers.id })
      .from(userIdentifiers)
      .where(eq(userIdentifiers.value, value))
      .limit(1);
    return rows.length > 0;
  }

  private async emailInUse(email: string, executor: Tx | typeof db = db): Promise<boolean> {
    if (await this.identifierInUse(email, executor)) return true;
    const rows = await executor
      .select({ id: workers.id })
      .from(workers)
      .where(ilike(workers.email, literal(email)))
      .limit(1);
    return rows.length > 0;
  }
}
