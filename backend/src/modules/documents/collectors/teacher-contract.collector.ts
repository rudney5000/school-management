import { and, eq } from 'drizzle-orm';
import type { Collector, TeacherContractPayload } from '@school-hub/documents';
import { db } from '@/db';
import { cities, districts, schools, subSchools, teachers, teacherSchools } from '@/db/schema';
import { AppError } from '@/shared/errors/app-error';
import { TeachersService } from '@/modules/teachers/teachers.service';
import { schoolYearOf } from './bulletin.collector';

interface TeacherContractParams {
  teacherId: string;
}

const notFound = (what: string) => new AppError('NOT_FOUND', `${what} introuvable`, 404);

/** The type as a phrase: "Contrat à durée indéterminée". */
const KIND_LABELS = {
  permanent: 'à durée indéterminée',
  fixed_term: 'à durée déterminée',
  part_time: 'à temps partiel',
} as const;

/**
 * Reads the contract of one teacher at one campus: their record and their
 * assignment there. The teacher is looked up through the assignment, so the id
 * of a teacher who works for another school reads as not found. The dossier
 * (identity, diploma, criminal record, photo, résumé, medical certificate) must
 * be complete, as it had to be before the contract could be signed.
 */
export class TeacherContractCollector implements Collector<
  TeacherContractParams,
  TeacherContractPayload
> {
  private readonly teachers = new TeachersService();

  async collect(
    params: TeacherContractParams,
    ctx: { subSchoolId: string },
  ): Promise<TeacherContractPayload> {
    const { teacherId } = params;
    const { subSchoolId } = ctx;

    const [assignment] = await db
      .select()
      .from(teacherSchools)
      .where(
        and(eq(teacherSchools.teacherId, teacherId), eq(teacherSchools.subSchoolId, subSchoolId)),
      );
    if (!assignment) throw notFound('Affectation');

    const [teacher] = await db.select().from(teachers).where(eq(teachers.id, teacherId));
    if (!teacher) throw notFound('Enseignant');

    const [school] = await db
      .select({ name: subSchools.name, code: subSchools.code, city: cities.name })
      .from(subSchools)
      .innerJoin(schools, eq(schools.id, subSchools.schoolId))
      .innerJoin(districts, eq(districts.id, schools.districtId))
      .innerJoin(cities, eq(cities.id, districts.cityId))
      .where(eq(subSchools.id, subSchoolId));
    if (!school) throw notFound('École');

    await this.teachers.ensureTeacherDossierComplete(teacherId, subSchoolId);

    const type = assignment.contractType ?? 'permanent';
    return {
      school: { ...school, headName: null },
      teacher: {
        id: teacher.id,
        fullName: `${teacher.firstName} ${teacher.lastName}`,
        birthDate: teacher.dateOfBirth ?? null,
        gender: teacher.gender === 'female' ? 'F' : 'M',
        qualification: assignment.qualification ?? null,
        specialization: assignment.specialization ?? null,
        yearsOfExperience: teacher.yearsOfExperience ?? null,
      },
      contract: {
        id: assignment.id,
        type,
        typeLabel: KIND_LABELS[type],
        hireDate: assignment.hireDate,
        endDate: assignment.contractEndDate ?? null,
        salary: assignment.salary ? Number(assignment.salary) : null,
        weeklyHours: assignment.weeklyHours ?? null,
        subjects: assignment.subjectsTaught ?? null,
        clauses: assignment.contractClauses ?? null,
        schoolYear: schoolYearOf(new Date(`${assignment.hireDate}T00:00:00Z`)),
      },
    };
  }
}
