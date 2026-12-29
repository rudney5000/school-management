import React, { useMemo } from 'react';
import { useNavigate, useParams } from '@tanstack/react-router';
import { UserCheck, UserPlus, Users, UserX } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@shared/ui';
import { type StatCardItem } from '@shared/ui/data-table';
import { type Student, useAssignMatricules, useStudentsList } from '@entities/student';
import { AddStudentForm, StudentOverviewPanel } from '@features/student';
import { ImportStudentsDialog } from '@features/student-import';
import { useTranslation } from '@shared/lib';
import i18n from '@app/i18n/i18n';
import { getStudentColumns } from '@/pages/student/ui/StudentColumns';
import { StudentsTable } from '@/pages/student/ui/StudentsTable';
import { useAppSelector } from '@shared/store/hooks';

// What the server accepts: adding, editing and enrolling a student, and removing one.
const EDITOR_ROLES = ['admin', 'director', 'super_admin', 'secretary'];
const REMOVER_ROLES = ['admin', 'director', 'super_admin'];

const StudentsPage = () => {
  const { t } = useTranslation();
  const [isCreateOpen, setIsCreateOpen] = React.useState(false);
  const [isImportOpen, setIsImportOpen] = React.useState(false);
  const [studentToUpdate, setStudentToUpdate] = React.useState<Student>();
  const [studentToDelete, setStudentToDelete] = React.useState<Student>();
  const navigate = useNavigate();
  const assigning = useAssignMatricules();

  const role = useAppSelector((s) => s.auth.role);
  const canEdit = EDITOR_ROLES.includes(role ?? '');
  const canRemove = REMOVER_ROLES.includes(role ?? '');

  const locale = i18n.language;
  const { subSchoolId } = useParams({
    from: '/$locale/dashboard/sub-schools/$subSchoolId/students',
  });

  const { data, isLoading, isError } = useStudentsList(subSchoolId);

  const stats = React.useMemo<StatCardItem[]>(() => {
    const students = data ?? [];
    const total = students.length;
    const active = students.filter((s) => s.isActive).length;
    const inactive = total - active;
    const now = new Date();
    const newStudents = students.filter((s) => {
      const enrolled = new Date(s.enrollmentDate);
      return enrolled.getMonth() === now.getMonth() && enrolled.getFullYear() === now.getFullYear();
    }).length;
    const activePercent = total > 0 ? Math.round((active / total) * 100) : 0;

    return [
      {
        label: t('dashboard.students.stats.total'),
        value: total,
        icon: Users,
        trend: { value: `${total}`, positive: true },
      },
      {
        label: t('dashboard.students.stats.active'),
        value: active,
        icon: UserCheck,
        trend: { value: `${activePercent}%`, positive: true },
      },
      {
        label: t('dashboard.students.stats.inactive'),
        value: inactive,
        icon: UserX,
        trend: {
          value: `${total > 0 ? Math.round((inactive / total) * 100) : 0}%`,
          positive: false,
        },
      },
      {
        label: t('dashboard.students.stats.new'),
        value: newStudents,
        icon: UserPlus,
        trend: { value: t('dashboard.students.stats.thisMonth'), positive: true },
      },
    ];
  }, [data, t]);

  const handleViewStudent = React.useCallback(
    (student: Student) => {
      navigate({
        to: '/$locale/sub-schools/$subSchoolId/students/$studentId',
        params: {
          locale,
          subSchoolId,
          studentId: student.id,
        },
      });
    },
    [navigate, locale, subSchoolId],
  );

  const columns = useMemo(
    () =>
      getStudentColumns({
        t,
        studentToUpdate,
        studentToDelete,
        onEdit: canEdit ? setStudentToUpdate : undefined,
        onDelete: canRemove ? setStudentToDelete : undefined,
        onView: handleViewStudent,
        onCancelEdit: () => setStudentToUpdate(undefined),
        onCancelDelete: () => setStudentToDelete(undefined),
      }),
    [t, studentToUpdate, studentToDelete, canEdit, canRemove],
  );

  return (
    <StudentsTable
      columns={columns}
      data={data ?? []}
      searchPlaceholder={t('dashboard.students.searchPlaceholder')}
      title={t('dashboard.students.title')}
      subtitle={t('dashboard.students.subtitle')}
      stats={stats}
      isLoading={isLoading}
      isError={isError}
      loadingMessage={t('dashboard.students.loading')}
      errorMessage={t('dashboard.students.error')}
      renderDetailPanel={(student) => (
        <StudentOverviewPanel
          student={student}
          onView={handleViewStudent}
          onEdit={canEdit ? setStudentToUpdate : undefined}
          readOnly={!canEdit}
        />
      )}
    >
      {canEdit && (
        <>
          <AddStudentForm
            isOpen={isCreateOpen}
            handleOpen={() => setIsCreateOpen(!isCreateOpen)}
            handleSuccess={() => setIsCreateOpen(false)}
            submitButtonLabel={t('dashboard.students.add')}
          />
          <Button
            variant="outline"
            onClick={() => setIsImportOpen(true)}
            className="h-10 rounded-2xl gap-2 px-5"
          >
            {t('dashboard.students.import')}
          </Button>
          {isImportOpen && subSchoolId && (
            <ImportStudentsDialog
              subSchoolId={subSchoolId}
              onClose={() => setIsImportOpen(false)}
            />
          )}
          {(data ?? []).some((student) => !student.matricule) && subSchoolId && (
            <Button
              variant="outline"
              disabled={assigning.isPending}
              title={t('dashboard.students.assignMatricules')}
              onClick={() =>
                assigning.mutate(subSchoolId, {
                  onSuccess: ({ assigned }) =>
                    toast.success(t('dashboard.students.matriculesAssigned', { count: assigned })),
                })
              }
              className="h-10 rounded-2xl gap-2 px-5"
            >
              {t('dashboard.students.matriculesButton')}
            </Button>
          )}
          <Button
            onClick={() => setIsCreateOpen(!isCreateOpen)}
            className="h-10 rounded-2xl bg-brand hover:bg-brand/90 shadow-sm gap-2 px-5"
          >
            + {t('dashboard.students.add_student')}
          </Button>
        </>
      )}
    </StudentsTable>
  );
};

export default StudentsPage;
