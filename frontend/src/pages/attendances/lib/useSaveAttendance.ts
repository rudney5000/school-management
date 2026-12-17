import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  useBulkUpsertStudentAttendance,
  useBulkUpsertTeacherAttendance,
} from '@entities/attendances';
import { forgetSavedChanges, type PendingChange } from '@entities/attendances/model/slice';
import type { Student } from '@entities/student';
import { useTranslation } from '@shared/lib';
import { useAppDispatch, useAppSelector } from '@shared/store/hooks';

/** What the API takes in one call. */
const BATCH = 200;

/** Sends the ticked cells: one call per day, for students and for teachers. */
export function useSaveAttendance(subSchoolId: string | undefined, students: Student[]) {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const pending = useAppSelector((state) => state.attendance.pendingChanges);
  const saveStudents = useBulkUpsertStudentAttendance();
  const saveTeachers = useBulkUpsertTeacherAttendance();
  const [saving, setSaving] = useState(false);

  const send = async (changes: PendingChange[]) => {
    const { kind, date } = changes[0];
    if (kind === 'teacher') {
      await saveTeachers.mutateAsync({
        subSchoolId: subSchoolId!,
        date,
        records: changes.map((c) => ({ teacherId: c.personId, status: c.status })),
      });
    } else {
      const classOf = new Map(students.map((s) => [s.id, s.classId ?? undefined]));
      await saveStudents.mutateAsync({
        subSchoolId: subSchoolId!,
        date,
        records: changes.map((c) => ({
          studentId: c.personId,
          classId: classOf.get(c.personId),
          status: c.status,
        })),
      });
    }
    // Wait for the records before dropping the cells, or they would flash their old value.
    await queryClient.refetchQueries({ queryKey: [`${kind}-attendances`] });
  };

  const save = async () => {
    if (!subSchoolId) return;
    const days = new Map<string, PendingChange[]>();
    for (const change of pending) {
      const key = `${change.kind}|${change.date}`;
      days.set(key, [...(days.get(key) ?? []), change]);
    }

    setSaving(true);
    let saved = 0;
    try {
      for (const changes of days.values()) {
        for (let i = 0; i < changes.length; i += BATCH) {
          const batch = changes.slice(i, i + BATCH);
          await send(batch);
          dispatch(forgetSavedChanges(batch));
          saved += batch.length;
        }
      }
    } catch {
      // The mutation has already said why; what was not sent stays on screen.
    } finally {
      setSaving(false);
      if (saved > 0) toast.success(t('dashboard.attendance.save.done', { count: saved }));
    }
  };

  return { pendingCount: pending.length, save, saving };
}
