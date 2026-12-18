import { useTranslation } from '@shared/lib';
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui';
import { Download } from 'lucide-react';
import type { Class } from '@entities/class';
import type { AcademicPeriod } from '@entities/academic-period';

type ResultsFilterBarProps = {
  classes: Class[];
  academicPeriods: AcademicPeriod[];
  selectedClassId: string;
  onClassChange: (id: string) => void;
  selectedPeriod: string;
  onPeriodChange: (id: string) => void;
  /** Saves the results on screen as a spreadsheet; left out, the button is not shown. */
  onExport?: () => void;
  exportDisabled?: boolean;
};

export function ResultsFilterBar({
  classes,
  academicPeriods,
  selectedClassId,
  onClassChange,
  selectedPeriod,
  onPeriodChange,
  onExport,
  exportDisabled,
}: ResultsFilterBarProps) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={selectedClassId} onValueChange={onClassChange}>
        <SelectTrigger className="min-w-0 flex-1 basis-36 sm:w-[180px] sm:flex-none">
          <SelectValue placeholder={t('dashboard.exams.results.selectClass')} />
        </SelectTrigger>
        <SelectContent>
          {classes.map((cls) => (
            <SelectItem key={cls.id} value={cls.id}>
              {cls.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={selectedPeriod} onValueChange={onPeriodChange}>
        <SelectTrigger className="min-w-0 flex-1 basis-36 sm:w-[180px] sm:flex-none">
          <SelectValue placeholder={t('dashboard.exams.results.period')} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{t('dashboard.exams.results.allPeriods')}</SelectItem>
          {academicPeriods.map((period) => (
            <SelectItem key={period.id} value={period.id}>
              {period.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {onExport && (
        <Button variant="outline" onClick={onExport} disabled={exportDisabled}>
          <Download className="w-4 h-4 mr-2" />
          {t('dashboard.exams.results.export')}
        </Button>
      )}
    </div>
  );
}
