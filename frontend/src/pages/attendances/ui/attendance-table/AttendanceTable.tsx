import { useLayoutEffect, useMemo, useRef } from 'react';
import type { AppDispatch } from '@shared/store';
import { useAppSelector } from '@shared/store/hooks';
import {
  discardPendingDate,
  markPendingAttendance,
  setActiveTab,
  setEditingDate,
} from '@entities/attendances/model/slice';
import { selectAttendancePermission } from '@features/auth/model/selectors';
import { type AttendanceStatus, selectEditingDate } from '@entities/attendances';
import type { Class } from '@entities/class';
import { AttendanceTableHeader } from './AttendanceTableHeader';
import { AttendanceTableSkeleton } from './AttendanceTableSkeleton';
import { AttendanceRow } from './AttendanceRow';
import { AttendanceDayHeaderCell } from './AttendanceDayHeaderCell';
import { AttendanceTablePagination } from './AttendanceTablePagination';
import { formatDateKey } from '@/pages/attendances/lib/dateUtils';
import { useTranslation } from '@shared/lib';

interface AttendanceTableProps {
  activeTab: string;
  classes: Class[];
  selectedClass: string;
  setSelectedClass: (value: string) => void;
  selectedMonth: string;
  setSelectedMonth: (value: string) => void;
  workdays: Date[];
  loading: boolean;
  pagedTabData: Array<{ id: string; name: string; type: string }>;
  attendanceMap: Map<string, AttendanceStatus>;
  tabData: Array<{ id: string; name: string; type: string }>;
  page: number;
  setPage: (page: number) => void;
  totalPages: number;
  accent: string;
  dispatch: AppDispatch;
  monthOptions: string[];
  isParent?: boolean;
}

export function AttendanceTable({
  activeTab,
  classes,
  selectedClass,
  setSelectedClass,
  selectedMonth,
  setSelectedMonth,
  workdays,
  loading,
  pagedTabData,
  attendanceMap,
  tabData,
  page,
  setPage,
  totalPages,
  accent,
  dispatch,
  monthOptions,
  isParent = false,
}: AttendanceTableProps) {
  const { t } = useTranslation();
  const { canEditStudents, canEditTeachers } = useAppSelector(selectAttendancePermission);
  const kind = activeTab === 'teachers' ? 'teacher' : 'student';
  const canEdit = kind === 'teacher' ? canEditTeachers : canEditStudents;
  const editingDate = useAppSelector(selectEditingDate);
  const pendingChanges = useAppSelector((state) => state.attendance.pendingChanges);

  const resolvedMap = useMemo(() => {
    const merged = new Map(attendanceMap);
    pendingChanges.forEach((change) => {
      merged.set(`${change.personId}__${change.date}`, change.status);
    });
    return merged;
  }, [attendanceMap, pendingChanges]);

  // The table opens on today: on a phone its column is far to the right. In a
  // week-end, on the last day before it; in another month, at the start or the end.
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const box = scroller.current;
    if (!box || loading) return;
    const name = box.querySelector('th');
    const reached = box.querySelectorAll<HTMLElement>('th[data-reached]');
    const day = reached[reached.length - 1];
    if (!name || !day) {
      box.scrollLeft = 0;
      return;
    }
    const room = box.clientWidth - name.offsetWidth;
    box.scrollLeft = day.offsetLeft - name.offsetWidth - (room - day.offsetWidth) / 2;
  }, [loading, selectedMonth, activeTab]);

  const unsavedKeys = useMemo(
    () => new Set(pendingChanges.map((change) => `${change.personId}__${change.date}`)),
    [pendingChanges],
  );

  const handleStatusChange = (personId: string, date: string, status: AttendanceStatus) => {
    dispatch(markPendingAttendance({ kind, personId, date, status }));
  };

  // "Cancel" on the day being corrected gives up its unsaved cells.
  const handleToggleEdit = (dateKey: string) => {
    if (editingDate === dateKey) dispatch(discardPendingDate({ kind, date: dateKey }));
    dispatch(setEditingDate(editingDate === dateKey ? null : dateKey));
  };

  return (
    <div
      className="rounded-xl border border-border bg-card shadow-sm overflow-hidden"
      style={{ boxShadow: `0 4px 24px 0 color-mix(in srgb, ${accent} 9.4%, transparent)` }}
    >
      <AttendanceTableHeader
        activeTab={activeTab}
        onTabChange={(tab) => dispatch(setActiveTab(tab))}
        classes={classes}
        selectedClass={selectedClass}
        setSelectedClass={setSelectedClass}
        selectedMonth={selectedMonth}
        setSelectedMonth={setSelectedMonth}
        monthOptions={monthOptions}
        isParent={isParent}
      />

      <div ref={scroller} className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="sticky left-0 z-10 bg-[color-mix(in_oklab,var(--muted)_40%,var(--card))] text-left px-3 sm:px-5 py-3 font-medium text-muted-foreground text-xs w-[150px] sm:w-[200px]">
                {t(`dashboard.attendance.table.columns.${activeTab}`)}
              </th>
              {workdays.map((day) => (
                <AttendanceDayHeaderCell
                  key={formatDateKey(day)}
                  day={day}
                  canEdit={canEdit}
                  editingDate={editingDate}
                  onToggleEdit={handleToggleEdit}
                />
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <AttendanceTableSkeleton workdays={workdays} />
            ) : pagedTabData.length === 0 ? (
              <tr>
                <td className="sticky left-0 px-5 py-8 text-sm text-muted-foreground" colSpan={4}>
                  {t('dashboard.attendance.table.nobody')}
                </td>
              </tr>
            ) : (
              pagedTabData.map((item) => (
                <AttendanceRow
                  key={item.id}
                  item={item}
                  workdays={workdays}
                  resolvedMap={resolvedMap}
                  canEdit={canEdit}
                  editingDate={editingDate}
                  unsavedKeys={unsavedKeys}
                  onStatusChange={handleStatusChange}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      <AttendanceTablePagination
        page={page}
        setPage={setPage}
        totalPages={totalPages}
        totalResults={tabData.length}
        accent={accent}
      />
    </div>
  );
}
