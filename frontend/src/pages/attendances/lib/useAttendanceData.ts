import { useMemo } from 'react';
import {
  useMyChildrenStudentAttendances,
  useMyChildrenTeacherAttendances,
  useStudentAttendances,
  useTeacherAttendances,
} from '@entities/attendances';
import { useMyChildren, useStudents } from '@entities/student';
import type {
  StudentAttendance,
  TeacherAttendance,
  AttendanceStatus,
} from '@entities/attendances/model/types';
import { useAppSelector } from '@shared/store/hooks';

/** Who the table can list. A parent's teachers are those found in their children's records. */
export function useAttendancePeople(
  subSchoolId: string | undefined,
  fromDate: string,
  toDate: string,
) {
  const role = useAppSelector((s) => s.auth.role);
  const isParent = role === 'parent';

  const { data: allStudents = [], isLoading: loadingAllStudents } = useStudents(
    isParent ? undefined : subSchoolId,
  );
  const { data: myChildren = [], isLoading: loadingMyChildren } = useMyChildren(
    isParent ? (subSchoolId ?? '') : '',
  );
  const { data: childrenTeacherRecords, isLoading: loadingChildrenTeachers } =
    useMyChildrenTeacherAttendances({
      subSchoolId: isParent ? (subSchoolId ?? '') : '',
      from: fromDate,
      to: toDate,
    });

  return {
    students: isParent ? myChildren : allStudents,
    parentTeacherRecords: childrenTeacherRecords?.data ?? [],
    loading: isParent ? loadingMyChildren || loadingChildrenTeachers : loadingAllStudents,
  };
}

/**
 * The records behind the cells on screen. The staff asks only for the people of
 * the page shown, so that all of their records come back, however big the school.
 */
export function useAttendanceRecords(
  subSchoolId: string | undefined,
  fromDate: string,
  toDate: string,
  shown: { studentIds: string[]; teacherIds: string[] },
) {
  const role = useAppSelector((s) => s.auth.role);
  const isParent = role === 'parent';
  const period = { from: fromDate, to: toDate };

  // An empty `subSchoolId` leaves a query idle.
  const staff = (ids: string[]) => ({
    ...period,
    ids,
    subSchoolId: !isParent && ids.length > 0 ? (subSchoolId ?? '') : '',
  });
  const family = { ...period, subSchoolId: isParent ? (subSchoolId ?? '') : '' };

  const { data: studentsAll, isLoading: loadingStudentsAll } = useStudentAttendances(
    staff(shown.studentIds),
  );
  const { data: teachersAll, isLoading: loadingTeachersAll } = useTeacherAttendances(
    staff(shown.teacherIds),
  );
  const { data: studentsMine, isLoading: loadingStudentsMine } =
    useMyChildrenStudentAttendances(family);
  const { data: teachersMine, isLoading: loadingTeachersMine } =
    useMyChildrenTeacherAttendances(family);

  const students = isParent ? studentsMine : studentsAll;
  const teachers = isParent ? teachersMine : teachersAll;

  const attendanceMap = useMemo(() => {
    const map = new Map<string, AttendanceStatus>();
    students?.data?.forEach((r: StudentAttendance) => {
      map.set(`${r.studentId}__${r.date}`, r.status);
    });
    teachers?.data?.forEach((r: TeacherAttendance) => {
      map.set(`${r.teacherId}__${r.date}`, r.status);
    });
    return map;
  }, [students?.data, teachers?.data]);

  return {
    attendanceMap,
    loading: isParent
      ? loadingStudentsMine || loadingTeachersMine
      : loadingStudentsAll || loadingTeachersAll,
  };
}
