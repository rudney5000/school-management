import {
  ClassroomPulse,
  PendingGradingWidget,
  RecentActivity,
  ScheduleWidget,
  StatsCards,
  UpcomingEventsWidget,
  GradeDistributionChart,
} from '@/pages/dashboard/ui';
import { useMemo } from 'react';
import { FeesSection } from '@/pages/statistics/ui/FeesSection';
import { recentSchoolYears } from '@entities/statistics';
import { useAppSelector } from '@shared/store/hooks';
import { selectRole } from '@features/auth/model/selectors';

/** A parent or a student sees their timetable and the events; the figures of the school are for its staff. */
const FAMILY_ROLES = ['parent', 'student'];

/** The treasurer opens on the fees of the current school year, and the coming events. */
function TreasurerDashboard() {
  const year = useMemo(() => recentSchoolYears(new Date())[0]!, []);
  return (
    <div className="space-y-4 md:space-y-6 px-4 md:px-6 lg:px-8 py-4 md:py-6">
      <FeesSection year={year} />
      <UpcomingEventsWidget />
    </div>
  );
}

export function DashboardPage() {
  const role = useAppSelector(selectRole);

  if (role === 'treasurer') return <TreasurerDashboard />;

  if (role && FAMILY_ROLES.includes(role)) {
    return (
      <div className="px-4 md:px-6 lg:px-8 py-4 md:py-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
          <ScheduleWidget />
          <UpcomingEventsWidget />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 md:space-y-6 px-4 md:px-6 lg:px-8 py-4 md:py-6">
      <StatsCards />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
        <ClassroomPulse />
        <ScheduleWidget />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-6">
        <GradeDistributionChart />
        <UpcomingEventsWidget />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
        <PendingGradingWidget />
        <RecentActivity />
      </div>
    </div>
  );
}
