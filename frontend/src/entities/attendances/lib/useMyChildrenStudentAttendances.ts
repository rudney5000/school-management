import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { handleApiError } from '@shared/lib';
import { studentAttendanceApi } from '@entities/attendances';
import { fetchAllPages } from '@entities/attendances/lib/fetchAllPages';
import type {
  StudentAttendance,
  PaginatedAttendance,
  AttendanceQueryDto,
} from '@entities/attendances';

export const useMyChildrenStudentAttendances = (params: AttendanceQueryDto) => {
  const query = useQuery<PaginatedAttendance<StudentAttendance>, Error>({
    queryKey: ['my-children-student-attendances', params],
    queryFn: () =>
      fetchAllPages<StudentAttendance>((page) => studentAttendanceApi.getMyChildren(page), params),
    enabled: !!params.subSchoolId,
  });

  useEffect(() => {
    if (query.isError && query.error && !query.data) {
      handleApiError(query.error);
    }
  }, [query.isError, query.error]);

  return query;
};
