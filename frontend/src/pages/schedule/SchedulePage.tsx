import React from 'react';
import { useParams } from '@tanstack/react-router';
import { Button, Spinner } from '@shared/ui';
import { useTranslation } from '@shared/lib';
import { type ScheduleWithRelations, useSchedulesList } from '@entities/schedule';
import {
  AddScheduleForm,
  EditScheduleForm,
  DeleteScheduleAlert,
  ScheduleList,
  ScheduleCalendar,
} from '@features/schedule';
import { useAppSelector } from '@shared/store/hooks';

const SchedulePage = () => {
  const { t } = useTranslation();
  const { subSchoolId } = useParams({
    from: '/$locale/dashboard/sub-schools/$subSchoolId/schedules',
  });

  const [currentDate, setCurrentDate] = React.useState(new Date());
  const [isAddOpen, setIsAddOpen] = React.useState(false);
  const [scheduleToEdit, setScheduleToEdit] = React.useState<ScheduleWithRelations>();
  const [scheduleToDelete, setScheduleToDelete] = React.useState<ScheduleWithRelations>();

  const role = useAppSelector((s) => s.auth.role);
  // The server only lets the school administrator change the timetable.
  const canEdit = role === 'admin';

  const { data: schedules, isLoading, isError } = useSchedulesList(subSchoolId);

  const handleMonthChange = (date: Date) => {
    setCurrentDate(date);
  };

  const handleTodayClick = () => {
    setCurrentDate(new Date());
  };

  const handleScheduleClick = (schedule: ScheduleWithRelations) => {
    setScheduleToEdit(schedule);
  };

  const handleEdit = (schedule: ScheduleWithRelations) => {
    setScheduleToEdit(schedule);
  };

  const handleDelete = (schedule: ScheduleWithRelations) => {
    setScheduleToDelete(schedule);
  };

  if (isLoading)
    return (
      <div className="p-8">
        <Spinner />
        {t('dashboard.schedules.loading')}
      </div>
    );
  if (isError) return <div className="p-8">{t('dashboard.schedules.error')}</div>;

  const slots = schedules ?? [];

  return (
    <div className="flex flex-col lg:flex-row lg:h-screen bg-zinc-50">
      <div className="order-2 lg:order-1 w-full lg:w-[280px] bg-white border-t lg:border-t-0 lg:border-r border-zinc-200 flex flex-col p-4 lg:p-0 lg:h-full lg:overflow-y-auto">
        <ScheduleList
          schedules={slots}
          onEdit={canEdit ? handleEdit : undefined}
          onDelete={canEdit ? handleDelete : undefined}
        />
      </div>

      <div className="order-1 lg:order-2 flex-1 flex flex-col p-4 lg:p-6 lg:overflow-hidden">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between lg:mb-6">
          <div>
            <h1 className="text-xl font-bold text-zinc-900 lg:text-2xl">
              {t('dashboard.schedules.title')}
            </h1>
            <p className="mt-0.5 text-xs text-zinc-500 lg:mt-1 lg:text-sm">
              {t('dashboard.schedules.subtitle')}
            </p>
          </div>
          {canEdit && (
            <Button
              onClick={() => setIsAddOpen(true)}
              className="h-10 w-full shrink-0 rounded-xl bg-[#1755EC] px-5 shadow-sm hover:bg-[#1755EC]/90 sm:w-auto"
            >
              {t('dashboard.schedules.changeRoutine')}
            </Button>
          )}
        </div>

        <div className="flex-1 lg:overflow-hidden">
          <ScheduleCalendar
            currentDate={currentDate}
            onMonthChange={handleMonthChange}
            onTodayClick={handleTodayClick}
            schedules={slots}
            onScheduleClick={canEdit ? handleScheduleClick : undefined}
          />
        </div>
      </div>

      {canEdit && (
        <AddScheduleForm
          isOpen={isAddOpen}
          handleOpen={() => setIsAddOpen(!isAddOpen)}
          handleSuccess={() => setIsAddOpen(false)}
          submitButtonLabel={t('dashboard.common.confirm')}
        />
      )}

      {canEdit && scheduleToEdit && (
        <EditScheduleForm
          schedule={scheduleToEdit}
          isOpen={!!scheduleToEdit}
          handleOpen={() => setScheduleToEdit(undefined)}
          handleSuccess={() => setScheduleToEdit(undefined)}
        />
      )}

      {canEdit && scheduleToDelete && (
        <DeleteScheduleAlert
          schedule={scheduleToDelete}
          isOpen={!!scheduleToDelete}
          onOpenChange={(open) => {
            if (!open) setScheduleToDelete(undefined);
          }}
          handleSuccess={() => setScheduleToDelete(undefined)}
        />
      )}
    </div>
  );
};

export default SchedulePage;
