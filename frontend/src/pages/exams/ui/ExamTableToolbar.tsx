import { useState } from 'react';
import { Filter, Plus, Search, User } from 'lucide-react';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@shared/ui';
import { useTranslation } from '@shared/lib';
import type { Class } from '@entities/class';
import type { AcademicPeriod } from '@entities/academic-period';

interface StatusFilter {
  id: string;
  label: string;
}

interface ExamTableToolbarProps {
  onSearchChange: (value: string) => void;
  activeFilter: string;
  onFilterChange: (id: string) => void;
  onNew?: () => void;
  statusFilters: StatusFilter[];
  /** The class and period pickers show only for the lists that can use them. */
  classes?: Class[];
  selectedClassId?: string;
  onClassChange?: (id: string) => void;
  academicPeriods?: AcademicPeriod[];
  selectedPeriodId?: string;
  onPeriodChange?: (id: string) => void;
  showTeacherToggle?: boolean;
  teacherOnly?: boolean;
  onTeacherOnlyChange?: (value: boolean) => void;
}
export function ExamTableToolbar({
  onSearchChange,
  activeFilter,
  onFilterChange,
  onNew,
  statusFilters,
  classes = [],
  selectedClassId = 'all',
  onClassChange,
  academicPeriods = [],
  selectedPeriodId = 'all',
  onPeriodChange,
  showTeacherToggle = false,
  teacherOnly = false,
  onTeacherOnlyChange,
}: ExamTableToolbarProps) {
  const [search, setSearch] = useState('');
  const { t } = useTranslation();

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-[200px] sm:shrink-0">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder={t('dashboard.exams.searchPlaceholder')}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              onSearchChange(e.target.value);
            }}
            className="pl-9"
          />
        </div>

        {onClassChange && (
          <Select value={selectedClassId} onValueChange={onClassChange}>
            <SelectTrigger className="min-w-0 flex-1 basis-32 sm:w-[160px] sm:flex-none sm:shrink-0">
              <SelectValue placeholder={t('dashboard.exams.filters.allClasses')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('dashboard.exams.filters.allClasses')}</SelectItem>
              {classes.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {onPeriodChange && (
          <Select value={selectedPeriodId} onValueChange={onPeriodChange}>
            <SelectTrigger className="min-w-0 flex-1 basis-32 sm:w-[120px] sm:flex-none sm:shrink-0">
              <SelectValue placeholder={t('dashboard.exams.filters.allPeriods')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t('dashboard.exams.filters.allPeriods')}</SelectItem>
              {academicPeriods.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {showTeacherToggle && (
          <Button
            variant="ghost"
            onClick={() => onTeacherOnlyChange?.(!teacherOnly)}
            className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all duration-200 ${
              teacherOnly
                ? 'bg-primary text-primary-foreground shadow-soft'
                : 'border border-border/70 bg-card text-muted-foreground hover:bg-accent hover:text-foreground'
            }`}
          >
            <User className="size-3" />
            {t('dashboard.exams.filters.myExams')}
          </Button>
        )}

        <div className="flex max-w-full flex-wrap items-center gap-0.5 rounded-lg border border-border/70 bg-card p-0.5 shadow-soft">
          <Filter className="ml-1 mr-0.5 size-3 shrink-0 text-muted-foreground" />
          {statusFilters.map((f) => (
            <Button
              variant="ghost"
              size="sm"
              key={f.id}
              onClick={() => onFilterChange(f.id)}
              className={`h-8 shrink-0 rounded-md px-2.5 py-0 text-xs sm:h-6 sm:px-2 font-medium whitespace-nowrap transition-all duration-200 ${
                activeFilter === f.id
                  ? 'bg-primary text-primary-foreground shadow-soft'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground'
              }`}
            >
              {f.label}
            </Button>
          ))}
        </div>

        {onNew && (
          <Button size="sm" onClick={onNew} className="h-9 shrink-0 sm:h-8">
            <Plus className="size-3" />
            {t('dashboard.exams.actions.new')}
          </Button>
        )}
      </div>
    </div>
  );
}
