import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { handleApiError } from '@shared/lib';
import { teacherAttendanceApi } from '@entities/attendances';
import { fetchAllPages } from '@entities/attendances/lib/fetchAllPages';
import type {
  TeacherAttendance,
  PaginatedAttendance,
  AttendanceQueryDto,
} from '@entities/attendances';

export const useMyChildrenTeacherAttendances = (params: AttendanceQueryDto) => {
  const query = useQuery<PaginatedAttendance<TeacherAttendance>, Error>({
    queryKey: ['my-children-teacher-attendances', params],
    queryFn: () =>
      fetchAllPages<TeacherAttendance>(
        (page) => teacherAttendanceApi.getMyChildrenTeachers(page),
        params,
      ),
    enabled: !!params.subSchoolId,
  });

  useEffect(() => {
    if (query.isError && query.error && !query.data) {
      handleApiError(query.error);
    }
  }, [query.isError, query.error]);

  return query;
};
