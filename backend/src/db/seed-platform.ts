import { eq } from 'drizzle-orm';
import { db } from './index';
import { schoolSignupRequests, users } from './schema';
import { createIdentifiers } from '../modules/auth/user-identifiers.service';
import { SchoolSignupsService } from '../modules/school-signups/school-signups.service';
import type { SignupInput } from '../modules/school-signups/school-signups.schema';

export const PLATFORM_ADMIN_EMAIL = 'platform@ecolinga.cd';

const service = new SchoolSignupsService();

const school = (input: Partial<SignupInput> & Pick<SignupInput, 'schoolName' | 'requesterEmail'>) =>
  ({
    establishmentType: 'school',
    countryCode: 'COG',
    city: 'Brazzaville',
    district: 'Makélékélé',
    levels: ['primary'],
    gradingChoice: 'french',
    requesterRole: 'director',
    consent: true,
    locale: 'fr',
    ...input,
  }) as SignupInput;

/** What each demo request is for, to try the platform screen with. */
const REQUESTS: { input: SignupInput; decision?: 'accept' | 'reject' }[] = [
  {
    // A plain one, with a commune.
    input: school({
      schoolName: 'École Les Bâtisseurs',
      commune: 'Bacongo',
      address: '12 avenue de la Paix',
      phone: '+242061110001',
      studentCount: 180,
      requesterFirstName: 'Aline',
      requesterLastName: 'Mabiala',
      requesterPhone: '+242061110002',
      requesterEmail: 'aline.mabiala@example.org',
    }),
  },
  {
    // A country not in the list and a grading of its own: the platform must complete both.
    input: school({
      schoolName: 'Complexe Scolaire Umoja',
      countryCode: 'OTHER',
      city: 'Kigali',
      district: 'Nyarugenge',
      levels: ['primary', 'secondary'],
      gradingChoice: 'other',
      gradingOther: 'Sur 40',
      phone: '+250780000003',
      requesterFirstName: 'Eric',
      requesterLastName: 'Habimana',
      requesterRole: 'promoter',
      requesterPhone: '+250780000004',
      requesterEmail: 'eric.habimana@example.org',
      locale: 'en',
    }),
  },
  {
    // Higher education: recorded, cannot be accepted.
    input: {
      ...school({
        schoolName: 'Institut Supérieur de Gestion',
        countryCode: 'COD',
        city: 'Kinshasa',
        district: 'Gombe',
        phone: '+243810000005',
        requesterFirstName: 'Patrick',
        requesterLastName: 'Lukusa',
        requesterPhone: '+243810000006',
        requesterEmail: 'patrick.lukusa@example.org',
      }),
      establishmentType: 'higher',
      levels: [],
      gradingChoice: undefined,
    },
  },
  {
    // Every warning at once: a name close to the seeded school, and the seeded
    // director's email, which already has an account.
    input: school({
      schoolName: 'Saint-Joseph',
      countryCode: 'COD',
      city: 'Kinshasa',
      district: 'Gombe',
      phone: '+243810000007',
      requesterFirstName: 'Joseph',
      requesterLastName: 'Ilunga',
      requesterPhone: '+243810000008',
      requesterEmail: 'directeur@saintjoseph.cd',
    }),
  },
  {
    // Another request of the same name, rejected: shown as a similar request.
    input: school({
      schoolName: 'Saint-Joseph',
      countryCode: 'COD',
      city: 'Lubumbashi',
      district: 'Kenya',
      phone: '+243810000009',
      requesterFirstName: 'Marc',
      requesterLastName: 'Kasongo',
      requesterRole: 'other',
      requesterPhone: '+243810000010',
      requesterEmail: 'marc.kasongo@example.org',
    }),
    decision: 'reject',
  },
  {
    // Accepted for real: a school, its campus, its director and an access code.
    input: school({
      schoolName: 'Collège Les Palmiers',
      countryCode: 'CIV',
      city: 'Abidjan',
      commune: 'Cocody',
      district: 'Riviera',
      levels: ['secondary'],
      phone: '+225070000011',
      requesterFirstName: 'Awa',
      requesterLastName: 'Koné',
      requesterPhone: '+225070000012',
      requesterEmail: 'awa.kone@example.org',
    }),
    decision: 'accept',
  },
];

/**
 * The platform's super-admin and requests to open a school, in every state, to
 * try the platform screen with. Made through the service, so they are as the
 * public form and the platform would leave them. A request already there (by its
 * requester's email) is left alone.
 */
export async function seedPlatform(hashedPassword: string): Promise<void> {
  let [admin] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.role, 'super_admin'))
    .limit(1);
  if (!admin) {
    [admin] = await db
      .insert(users)
      .values({ password: hashedPassword, role: 'super_admin' })
      .returning({ id: users.id });
    await createIdentifiers(admin!.id, { email: PLATFORM_ADMIN_EMAIL });
    console.log(`✓ Super-admin: ${PLATFORM_ADMIN_EMAIL}`);
  } else {
    console.log('~ Super-admin already exists');
  }

  for (const { input, decision } of REQUESTS) {
    const [existing] = await db
      .select({ id: schoolSignupRequests.id })
      .from(schoolSignupRequests)
      .where(eq(schoolSignupRequests.requesterEmail, input.requesterEmail));
    if (existing) {
      console.log(`~ Sign-up request already exists: ${input.schoolName}`);
      continue;
    }

    const { reference } = await service.submit(input);
    const [request] = await db
      .select({ id: schoolSignupRequests.id })
      .from(schoolSignupRequests)
      .where(eq(schoolSignupRequests.reference, reference));
    if (decision === 'reject') {
      await service.reject(request!.id, 'We could not reach the school', admin!.id);
    } else if (decision === 'accept') {
      const { code } = await service.accept(request!.id, {}, admin!.id);
      console.log(`  access code of ${input.requesterEmail}: ${code}`);
    }
    console.log(`✓ Sign-up request: ${input.schoolName} (${decision ?? 'pending'})`);
  }
}
