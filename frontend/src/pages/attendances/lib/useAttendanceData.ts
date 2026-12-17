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

export function useAttendanceData(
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

  const commonParams = {
    subSchoolId: subSchoolId || '',
    from: fromDate,
    to: toDate,
    page: 1,
    limit: 100,
  };

  const { data: studentAttendancesAll, isLoading: loadingStudentsAll } = useStudentAttendances(
    isParent ? { ...commonParams, subSchoolId: '' } : commonParams,
  );
  const { data: studentAttendancesMine, isLoading: loadingStudentsMine } =
    useMyChildrenStudentAttendances(isParent ? commonParams : { ...commonParams, subSchoolId: '' });

  const { data: teacherAttendancesAll, isLoading: loadingTeachersAll } = useTeacherAttendances(
    isParent ? { ...commonParams, subSchoolId: '' } : commonParams,
  );
  const { data: teacherAttendancesMine, isLoading: loadingTeachersMine } =
    useMyChildrenTeacherAttendances(isParent ? commonParams : { ...commonParams, subSchoolId: '' });

  const students = isParent ? myChildren : allStudents;
  const studentAttendances = isParent ? studentAttendancesMine : studentAttendancesAll;
  const teacherAttendances = isParent ? teacherAttendancesMine : teacherAttendancesAll;

  const attendanceMap = useMemo(() => {
    const map = new Map<string, AttendanceStatus>();
    studentAttendances?.data?.forEach((r: StudentAttendance) => {
      map.set(`${r.studentId}__${r.date}`, r.status);
    });
    teacherAttendances?.data?.forEach((r: TeacherAttendance) => {
      map.set(`${r.teacherId}__${r.date}`, r.status);
    });
    return map;
  }, [studentAttendances?.data, teacherAttendances?.data]);

  return {
    students,
    studentAttendances: studentAttendances?.data || [],
    teacherAttendances: teacherAttendances?.data || [],
    attendanceMap,
    loading: isParent
      ? loadingStudentsMine || loadingTeachersMine || loadingMyChildren
      : loadingStudentsAll || loadingTeachersAll || loadingAllStudents,
  };
}
