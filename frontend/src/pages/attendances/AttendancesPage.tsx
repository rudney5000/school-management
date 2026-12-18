import { useState, useEffect, useMemo } from 'react';
import { Loader2, Search } from 'lucide-react';
import { useBlocker, useParams } from '@tanstack/react-router';
import { Button } from '@/shared/ui';
import { useDispatch, useSelector } from 'react-redux';
import { format } from 'date-fns';
import { endOfMonth } from 'date-fns/endOfMonth';
import { AttendanceSummary } from '@/pages/attendances/ui/AttendanceSummary';
import { AttendanceOverview } from '@/pages/attendances/ui/AttendanceOverview';
import { AttendanceTable } from '@/pages/attendances/ui/attendance-table/AttendanceTable.tsx';
import { ALL_CLASSES } from '@/pages/attendances/lib/classFilter';
import {
  useAttendancePeople,
  useAttendanceRecords,
} from '@/pages/attendances/lib/useAttendanceData';
import { useSaveAttendance } from '@/pages/attendances/lib/useSaveAttendance';
import { getWorkdays } from '@/pages/attendances/lib/dateUtils';
import { useClasses } from '@entities/class';
import { useTeachers } from '@entities/teacher';
import { selectActiveTab } from '@entities/attendances';
import { clearPendingChanges } from '@entities/attendances/model/slice';
import { useDateLocale } from '@shared/lib/date';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';

const ACCENT = 'var(--brand)';

export default function AttendancePage() {
  const dateLocale = useDateLocale();
  const { t } = useTranslation();
  const now = new Date();
  const dispatch = useDispatch();
  const { subSchoolId } = useParams({ strict: false });
  const activeTab = useSelector(selectActiveTab);
  const role = useAppSelector((s) => s.auth.role);
  const isParent = role === 'parent';
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);
  const [selectedClass, setSelectedClass] = useState<string>('');
  const [summaryPeriod, setSummaryPeriod] = useState('Today');
  const [overviewPeriod, setOverviewPeriod] = useState('Last Semester');

  const monthOptions = useMemo(
    () =>
      Array.from({ length: 3 }, (_, i) => {
        const d = new Date();
        d.setMonth(d.getMonth() - i);
        return {
          label: format(d, 'MMM yyyy', { locale: dateLocale }),
          year: d.getFullYear(),
          month: d.getMonth() + 1,
        };
      }),
    [dateLocale],
  );

  const [selectedMonthLabel, setSelectedMonthLabel] = useState(monthOptions[0].label);

  const { selectedYear, selectedMonth } = useMemo(() => {
    const found = monthOptions.find((o) => o.label === selectedMonthLabel);
    return {
      selectedYear: found?.year ?? now.getFullYear(),
      selectedMonth: found?.month ?? now.getMonth() + 1,
    };
  }, [selectedMonthLabel, monthOptions]);

  const workdays = useMemo(
    () => getWorkdays(selectedYear, selectedMonth),
    [selectedYear, selectedMonth],
  );

  const fromDate = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`;
  const toDate = format(endOfMonth(new Date(selectedYear, selectedMonth - 1)), 'yyyy-MM-dd');

  const { data: classes = [] } = useClasses(isParent ? undefined : subSchoolId);
  const { data: teachers = [] } = useTeachers(isParent ? undefined : subSchoolId);
  const {
    students,
    parentTeacherRecords,
    loading: loadingPeople,
  } = useAttendancePeople(subSchoolId, fromDate, toDate);

  useEffect(() => {
    if (!isParent && classes.length > 0 && !selectedClass) {
      // The first class that has students, so the table does not open empty.
      setSelectedClass((classes.find((c) => c.studentsCount) ?? classes[0]).id);
    }
  }, [classes, selectedClass, isParent]);

  // A new list starts on its first page.
  useEffect(() => {
    setPage(1);
  }, [activeTab, selectedClass]);

  const tabData = useMemo(() => {
    if (isParent) {
      switch (activeTab) {
        case 'teachers': {
          const seen = new Map<string, { id: string; name: string; type: 'teacher' }>();
          parentTeacherRecords.forEach((a) => {
            if (!seen.has(a.teacherId) && a.firstName && a.lastName) {
              seen.set(a.teacherId, {
                id: a.teacherId,
                name: `${a.firstName} ${a.lastName}`,
                type: 'teacher',
              });
            }
          });
          return [...seen.values()];
        }
        case 'students':
        default:
          return students.map((s) => ({
            id: s.id,
            name: `${s.firstName} ${s.lastName}`,
            type: 'student' as const,
          }));
      }
    }

    switch (activeTab) {
      case 'students':
        return students
          .filter((s) => selectedClass === ALL_CLASSES || s.classId === selectedClass)
          .map((s) => ({
            id: s.id,
            name: `${s.firstName} ${s.lastName}`,
            type: 'student' as const,
          }));
      case 'teachers':
        return teachers.map((t) => ({
          id: t.id,
          name: `${t.firstName} ${t.lastName}`,
          type: 'teacher' as const,
        }));
      default:
        return [];
    }
  }, [activeTab, students, teachers, isParent, parentTeacherRecords, selectedClass]);

  const totalPages = Math.ceil(tabData.length / pageSize);
  const pagedTabData = tabData.slice((page - 1) * pageSize, page * pageSize);
  const shownIds = pagedTabData.map((person) => person.id);
  const { attendanceMap, loading: loadingRecords } = useAttendanceRecords(
    subSchoolId,
    fromDate,
    toDate,
    {
      studentIds: activeTab === 'students' ? shownIds : [],
      teacherIds: activeTab === 'teachers' ? shownIds : [],
    },
  );

  const { pendingCount, save, saving } = useSaveAttendance(subSchoolId, students);

  // Unsaved cells are lost by leaving the page: ask first.
  useBlocker({
    shouldBlockFn: () => !window.confirm(t('dashboard.attendance.save.leave')),
    enableBeforeUnload: () => pendingCount > 0,
    disabled: pendingCount === 0,
  });
  useEffect(
    () => () => {
      dispatch(clearPendingChanges(undefined));
    },
    [dispatch, subSchoolId],
  );

  return (
    <div className="flex bg-background">
      <div className="flex-1 flex flex-col min-w-0">
        <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-4 sm:px-6 py-4 border-b border-border shrink-0">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-foreground">
              {t('dashboard.attendance.title')}
            </h1>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="flex items-center gap-2 bg-muted rounded-lg px-3 py-2 text-sm text-muted-foreground w-full sm:w-48">
              <Search className="size-4 shrink-0" />
              <span>{t('dashboard.attendance.search')}</span>
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {/* School-wide figures: not shown to parents, who only see their children. */}
          {!isParent && (
            <div className="flex flex-col lg:flex-row gap-5 mb-5">
              <AttendanceSummary
                subSchoolId={subSchoolId ?? ''}
                summaryPeriod={summaryPeriod}
                onSummaryPeriodChange={setSummaryPeriod}
              />

              <AttendanceOverview
                subSchoolId={subSchoolId ?? ''}
                overviewPeriod={overviewPeriod}
                onOverviewPeriodChange={setOverviewPeriod}
                accent={ACCENT}
              />
            </div>
          )}

          <AttendanceTable
            activeTab={activeTab}
            classes={classes}
            selectedClass={selectedClass}
            setSelectedClass={setSelectedClass}
            selectedMonth={selectedMonthLabel}
            setSelectedMonth={setSelectedMonthLabel}
            workdays={workdays}
            loading={loadingPeople || loadingRecords}
            pagedTabData={pagedTabData}
            attendanceMap={attendanceMap}
            tabData={tabData}
            page={page}
            setPage={setPage}
            totalPages={totalPages}
            accent={ACCENT}
            dispatch={dispatch}
            monthOptions={monthOptions.map((o) => o.label)}
            isParent={isParent}
          />

          {pendingCount > 0 && (
            <div className="sticky bottom-0 z-20 mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-card px-4 py-3 shadow-lg">
              <p className="text-sm font-medium text-foreground" role="status">
                {t('dashboard.attendance.save.pending', { count: pendingCount })}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  disabled={saving}
                  onClick={() => dispatch(clearPendingChanges(undefined))}
                >
                  {t('dashboard.attendance.save.discard')}
                </Button>
                <Button disabled={saving} onClick={() => void save()}>
                  {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
                  {t('dashboard.attendance.save.submit')}
                </Button>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
