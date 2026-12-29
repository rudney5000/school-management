import { GraduationCap, Mail, Pencil, Phone, Eye, Users } from 'lucide-react';
import { type Student, StudentAvatar, useClassmates, useStudentPhoto } from '@entities/student';
import { useTranslation } from '@shared/lib';
import { EntityOverviewPanel, type OverviewQuickAction } from '@shared/ui';
import { StudentEnrollmentCard } from '@features/enrollment';

type StudentOverviewPanelProps = {
  student: Student | null;
  onView?: (student: Student) => void;
  onEdit?: (student: Student) => void;
  /** Hides the enrolment form and the dossier: whoever may not write them only reads. */
  readOnly?: boolean;
};

export function StudentOverviewPanel({
  student,
  onView,
  onEdit,
  readOnly = false,
}: StudentOverviewPanelProps) {
  const { t } = useTranslation();
  const { data: classmates } = useClassmates(student?.subSchoolId, student?.id);
  const { data: photo } = useStudentPhoto(student?.id ?? '', student?.hasPhoto);

  const quickActions: OverviewQuickAction[] = [
    ...(onView
      ? [{ icon: Eye, label: t('dashboard.common.actions.view'), onClick: () => onView(student!) }]
      : []),
    ...(onEdit
      ? [
          {
            icon: Pencil,
            label: t('dashboard.common.actions.edit'),
            onClick: () => onEdit(student!),
          },
        ]
      : []),
    ...(student?.email ? [{ icon: Mail, label: 'Email', href: `mailto:${student.email}` }] : []),
    ...(student?.phone
      ? [{ icon: Phone, label: student.phone, href: `tel:${student.phone}`, colSpan: 3 }]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4 h-full">
      <EntityOverviewPanel
        entity={student}
        avatarSrc={photo}
        badge={
          student
            ? {
                label: student.isActive
                  ? t('dashboard.students.status.active')
                  : t('dashboard.students.status.inactive'),
                variant: student.isActive ? 'success' : 'danger',
              }
            : undefined
        }
        details={
          student
            ? [
                { label: t('dashboard.students.columns.email'), value: student.email || '—' },
                { label: t('dashboard.students.columns.phone'), value: student.phone || '—' },
                {
                  label: t('dashboard.students.columns.class'),
                  value: student.className ?? t('dashboard.students.fields.noClass'),
                },
                {
                  label: t('dashboard.students.columns.gender'),
                  value:
                    student.gender === 'male'
                      ? t('dashboard.students.gender.male')
                      : t('dashboard.students.gender.female'),
                },
                {
                  label: t('dashboard.students.columns.dateOfBirth'),
                  value: new Date(student.dateOfBirth).toLocaleDateString('fr-FR'),
                },
                {
                  label: t('dashboard.students.fields.birthPlace'),
                  value: student.birthPlace || '—',
                },
                {
                  label: t('dashboard.students.fields.matricule'),
                  value: student.matricule || '—',
                },
                {
                  label: t('dashboard.students.fields.nationality'),
                  value: student.nationality || '—',
                },
                {
                  label: t('dashboard.students.fields.regime'),
                  value: student.regime ? t(`dashboard.students.regime.${student.regime}`) : '—',
                },
                {
                  label: t('dashboard.students.fields.stateAssigned'),
                  value:
                    student.stateAssigned == null
                      ? '—'
                      : student.stateAssigned
                        ? t('dashboard.students.fields.yes')
                        : t('dashboard.students.fields.no'),
                },
                {
                  label: t('dashboard.students.columns.enrollmentDate'),
                  value: new Date(student.enrollmentDate).toLocaleDateString('fr-FR'),
                },
              ]
            : []
        }
        academicStats={{
          completionPercent: 78,
          completionLabel: t('dashboard.students.overview.academicProgress'),
          attendancePercent: 92,
          attendanceLabel: t('dashboard.students.overview.attendance'),
          attendancePeriodLabel: t('dashboard.students.overview.thisMonth'),
        }}
        quickActions={quickActions}
        emptyIcon={GraduationCap}
        emptyTitle={t('dashboard.students.overview.emptyTitle')}
        emptyDescription={t('dashboard.students.overview.emptyDescription')}
      />

      {classmates && classmates.length > 0 && (
        <div className="rounded-2xl bg-card border border-zinc-100/80 shadow-[0_1px_3px_rgba(0,0,0,0.04),0_4px_12px_rgba(23,85,236,0.04)] p-4">
          <div className="flex items-center gap-2 mb-3">
            <Users className="h-4 w-4 text-brand-ink" />
            <h4 className="text-sm font-semibold text-zinc-900">Camardes de classe</h4>
          </div>
          <div className="space-y-2">
            {classmates.map((classmate) => {
              const fullName = `${classmate.firstName} ${classmate.lastName}`;
              return (
                <div
                  key={classmate.id}
                  className="flex items-center gap-3 p-2 rounded-lg hover:bg-zinc-50 transition-colors"
                >
                  <StudentAvatar student={classmate} className="h-8 w-8" />
                  <span className="text-sm text-zinc-700 font-medium">{fullName}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {student && (
        <StudentEnrollmentCard
          studentId={student.id}
          subSchoolId={student.subSchoolId}
          readOnly={readOnly}
        />
      )}
    </div>
  );
}
