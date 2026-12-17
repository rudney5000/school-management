import type { AttendanceListParams, AttendanceQueryDto } from '@entities/attendances/model/dto';
import type { PaginatedAttendance } from '@entities/attendances/model/types';
import type { CommonError } from '@shared/helperClass/CommonError';
import type { CommonResponse } from '@shared/helperClass/CommonResponse';

const PAGE = 100;

/**
 * Every record of a query, page after page. A cell shown empty only because its
 * record sat on a later page would be overwritten by the next tick.
 */
export async function fetchAllPages<T>(
  getPage: (
    params: AttendanceListParams,
  ) => Promise<CommonResponse<PaginatedAttendance<T> | CommonError>>,
  { ids, ...params }: AttendanceQueryDto,
): Promise<PaginatedAttendance<T>> {
  const data: T[] = [];
  for (let page = 1; ; page++) {
    const response = await getPage({ ...params, ids: ids?.join(','), page, limit: PAGE });
    if (!response.IsSuccess) throw new Error((response.result as CommonError).Message);
    const result = response.result as PaginatedAttendance<T>;
    data.push(...result.data);
    if (result.data.length === 0 || data.length >= result.total) {
      return { ...result, data, page: 1, limit: data.length };
    }
  }
}
