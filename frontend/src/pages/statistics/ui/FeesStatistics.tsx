import { useMemo, useState } from 'react';
import { PieChart } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/ui';
import { recentSchoolYears } from '@entities/statistics';
import { FeesSection } from './FeesSection';

/** The statistics of the treasurer: the fees of a school year, and nothing else. */
export function FeesStatistics() {
  const { t } = useTranslation();
  const years = useMemo(() => recentSchoolYears(new Date()), []);
  const [year, setYear] = useState(years[0]!);

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <PieChart className="size-5 text-muted-foreground" aria-hidden />
          <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">
            {t('statistics.title')}
          </h1>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
        <Select value={year} onValueChange={setYear}>
          <SelectTrigger
            className="w-full bg-background sm:w-56"
            aria-label={t('statistics.schoolYear')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {years.map((value) => (
              <SelectItem key={value} value={value}>
                {value}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <FeesSection year={year} />
      </main>
    </div>
  );
}
