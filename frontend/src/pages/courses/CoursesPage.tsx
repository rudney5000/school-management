import { useState, useMemo } from 'react';
import { useParams } from '@tanstack/react-router';
import {
  BookOpen,
  CheckCheck,
  CircleCheck,
  Clock,
  LayoutGrid,
  List,
  Plus,
  Search,
} from 'lucide-react';
import { Button, Input, Spinner, StatCardsRow } from '@/shared/ui';
import { DataTableFilters } from '@/shared/ui/data-table/DataTableFilters';
import { type Course, type CourseStatus, useCoursesList } from '@entities/courses';
import { AddCourseForm, EditCourseForm, DeleteCourseAlert } from '@features/courses';
import { useTranslation } from '@shared/lib';
import CourseCard from '@/pages/courses/ui/CourseCard';
import { ListRow } from '@/pages/courses/ui';
import i18n from '@app/i18n/i18n';
import { useAppSelector } from '@shared/store/hooks';

const MANAGERS = ['admin', 'director', 'secretary', 'super_admin'];

export default function CoursesPage() {
  const { t } = useTranslation();
  const { subSchoolId } = useParams({ strict: false });
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState<CourseStatus | 'all'>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editCourse, setEditCourse] = useState<Course | null>(null);
  const [deleteCourse, setDeleteCourse] = useState<Course | null>(null);

  const role = useAppSelector((s) => s.auth.role);
  // The school's subjects are written by the direction and the secretariat; the others read them.
  const readOnly = !(role && MANAGERS.includes(role));

  const { data: courses = [], isLoading } = useCoursesList(subSchoolId);

  const filtered = useMemo(() => {
    return courses.filter((c) => {
      const q = search.toLowerCase();
      const matchSearch = c.name.toLowerCase().includes(q) || c.code.toLowerCase().includes(q);
      const matchStatus = filterStatus === 'all' || c.status === filterStatus;
      return matchSearch && matchStatus;
    });
  }, [courses, search, filterStatus]);

  const STATUS_TABS = useMemo<{ key: CourseStatus | 'all'; label: string }[]>(
    () => [
      { key: 'all', label: t('dashboard.courses.tabs.all') },
      { key: 'active', label: t('dashboard.courses.tabs.active') },
      { key: 'completed', label: t('dashboard.courses.tabs.completed') },
      { key: 'archived', label: t('dashboard.courses.tabs.archived') },
    ],
    [i18n.language],
  );

  const counts = useMemo(
    () => ({
      all: courses.length,
      active: courses.filter((c) => c.status === 'active').length,
      completed: courses.filter((c) => c.status === 'completed').length,
      archived: courses.filter((c) => c.status === 'archived').length,
    }),
    [courses],
  );

  const totalHours = useMemo(
    () => courses.reduce((sum, c) => sum + (Number(c.totalHours) || 0), 0),
    [courses],
  );

  const handleEdit = (course: Course) => {
    setEditCourse(course);
  };

  const handleOpenCreate = () => {
    setAddModalOpen(true);
  };

  const stats = [
    { label: t('dashboard.courses.stats.total'), value: counts.all, icon: BookOpen },
    { label: t('dashboard.courses.stats.active'), value: counts.active, icon: CircleCheck },
    { label: t('dashboard.courses.stats.completed'), value: counts.completed, icon: CheckCheck },
    { label: t('dashboard.courses.stats.hours'), value: totalHours, icon: Clock },
  ];

  const filters = STATUS_TABS.map(({ key, label }) => ({
    id: key,
    label: `${label} ${counts[key]}`,
    value: key,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-zinc-900 tracking-tight">
            {t('dashboard.courses.title')}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">{t('dashboard.courses.subtitle')}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto">
          <div className="relative w-full sm:w-48 lg:w-64">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('dashboard.courses.search')}
              className="h-10 rounded-2xl border-zinc-200/80 bg-card pl-9 shadow-sm focus-visible:ring-brand/20"
            />
          </div>
          <div className="flex h-10 shrink-0 items-center overflow-hidden rounded-2xl border border-zinc-200/80 bg-card shadow-sm">
            <Button
              variant={viewMode === 'grid' ? 'default' : 'ghost'}
              size="sm"
              className="h-full rounded-none px-3"
              onClick={() => setViewMode('grid')}
              aria-label={t('dashboard.courses.view.grid')}
            >
              <LayoutGrid size={15} />
            </Button>
            <Button
              variant={viewMode === 'list' ? 'default' : 'ghost'}
              size="sm"
              className="h-full rounded-none px-3"
              onClick={() => setViewMode('list')}
              aria-label={t('dashboard.courses.view.list')}
            >
              <List size={15} />
            </Button>
          </div>
          {!readOnly && (
            <Button className="h-10 gap-2 rounded-xl px-4 max-sm:flex-1" onClick={handleOpenCreate}>
              <Plus size={15} />
              {t('dashboard.courses.add')}
            </Button>
          )}
        </div>
      </div>

      <StatCardsRow stats={stats} />

      <DataTableFilters
        filters={filters}
        activeFilterId={filterStatus}
        onFilterChange={(id) => setFilterStatus(id as CourseStatus | 'all')}
      />

      <p className="px-1 text-sm text-zinc-500">
        {t('dashboard.courses.results', { count: filtered.length })}
      </p>

      {isLoading ? (
        <div className="py-24 text-center text-muted-foreground">
          <Spinner />
          <p>{t('dashboard.courses.loading')}</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-16 text-center text-muted-foreground sm:py-24">
          <Search size={36} className="mx-auto mb-3 opacity-30" />
          <p className="font-medium">{t('dashboard.courses.empty.title')}</p>
          <p className="mt-1 text-sm">{t('dashboard.courses.empty.description')}</p>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((course) => (
            <CourseCard
              key={course.id}
              course={course}
              onEdit={readOnly ? undefined : handleEdit}
              onDelete={
                readOnly
                  ? undefined
                  : (id) => setDeleteCourse(courses.find((c) => c.id === id) ?? null)
              }
            />
          ))}
        </div>
      ) : (
        <div className="divide-y divide-zinc-100 overflow-hidden rounded-2xl border border-zinc-100/80 bg-card shadow-[0_1px_3px_rgba(0,0,0,0.04),0_4px_12px_rgba(23,85,236,0.04)]">
          {filtered.map((course) => (
            <ListRow
              key={course.id}
              course={course}
              onEdit={readOnly ? undefined : handleEdit}
              onDelete={
                readOnly
                  ? undefined
                  : (id) => setDeleteCourse(courses.find((c) => c.id === id) ?? null)
              }
            />
          ))}
        </div>
      )}

      {!readOnly && (
        <AddCourseForm
          isOpen={addModalOpen}
          handleOpen={() => setAddModalOpen(false)}
          handleSuccess={() => setAddModalOpen(false)}
        />
      )}

      {!readOnly && editCourse && (
        <EditCourseForm
          course={editCourse}
          isOpen={!!editCourse}
          handleOpen={() => setEditCourse(null)}
          handleSuccess={() => setEditCourse(null)}
        />
      )}

      {!readOnly && deleteCourse && (
        <DeleteCourseAlert
          course={deleteCourse}
          isOpen={!!deleteCourse}
          onOpenChange={() => setDeleteCourse(null)}
          handleSuccess={() => setDeleteCourse(null)}
        />
      )}
    </div>
  );
}
