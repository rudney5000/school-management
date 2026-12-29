import { useState } from 'react';
import { Download, Sheet } from 'lucide-react';
import { toast } from 'sonner';
import { useParams } from '@tanstack/react-router';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@/shared/ui';
import { useAcademicPeriods } from '@entities/academic-period';
import { useClasses } from '@entities/class';
import { useCourses } from '@entities/courses';
import {
  downloadIssuedDocument,
  downloadIssuedSheet,
  useIssueResultsSummary,
  useIssuedDocuments,
} from '@entities/issued-document';

const ALL = 'all';

/**
 * The results of a term for the classes of the campus, as the statement the inspection asks for:
 * enrolled, present and absent, admitted and failed by band of the average, who failed by a hair.
 * It is issued, numbered and kept, so a period must be closed; the ones already issued are listed.
 */
export function ResultsSummaryCard() {
  const { t } = useTranslation();
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const { data: periods = [] } = useAcademicPeriods({ subSchoolId: subSchoolId ?? '' });
  const { data: classes = [] } = useClasses(subSchoolId);
  const { data: courses = [] } = useCourses(subSchoolId);
  const issued = useIssuedDocuments(subSchoolId, { documentType: 'results_summary' });
  const issue = useIssueResultsSummary();

  const [periodId, setPeriodId] = useState<string>();
  const [classId, setClassId] = useState(ALL);
  const [sex, setSex] = useState(ALL);
  const [courseId, setCourseId] = useState(ALL);
  const period = periods.find((p) => p.id === (periodId ?? periods[0]?.id));
  const closed = !!period?.closedAt;

  const generate = async () => {
    if (!subSchoolId || !period) return;
    try {
      const doc = await issue.mutateAsync({
        subSchoolId,
        academicPeriodId: period.id,
        ...(classId === ALL ? {} : { classIds: [classId] }),
        ...(sex === ALL ? {} : { sex: sex as 'F' | 'M' }),
        ...(courseId === ALL ? {} : { courseId }),
      });
      await downloadIssuedDocument(doc);
    } catch (error) {
      toast.error(
        error instanceof Error && error.message
          ? error.message
          : t('statistics.resultsSummary.failed'),
      );
    }
  };

  const statements = (issued.data ?? []).filter((doc) => doc.status === 'issued').slice(0, 8);

  return (
    <section className="space-y-4 rounded-xl border bg-card p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-bold tracking-tight">{t('statistics.resultsSummary.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('statistics.resultsSummary.subtitle')}</p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Select value={period?.id ?? ''} onValueChange={setPeriodId}>
          <SelectTrigger
            className="w-full bg-background sm:w-56"
            aria-label={t('statistics.resultsSummary.period')}
          >
            <SelectValue placeholder={t('statistics.resultsSummary.period')} />
          </SelectTrigger>
          <SelectContent>
            {periods.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
                {p.closedAt ? '' : ` — ${t('statistics.resultsSummary.open')}`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={classId} onValueChange={setClassId}>
          <SelectTrigger
            className="w-full bg-background sm:w-56"
            aria-label={t('statistics.resultsSummary.classes')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('statistics.resultsSummary.allClasses')}</SelectItem>
            {classes.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Select value={sex} onValueChange={setSex}>
          <SelectTrigger
            className="w-full bg-background sm:w-56"
            aria-label={t('statistics.resultsSummary.sexes')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('statistics.resultsSummary.allSexes')}</SelectItem>
            <SelectItem value="F">{t('statistics.resultsSummary.girls')}</SelectItem>
            <SelectItem value="M">{t('statistics.resultsSummary.boys')}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={courseId} onValueChange={setCourseId}>
          <SelectTrigger
            className="w-full bg-background sm:w-56"
            aria-label={t('statistics.resultsSummary.subjects')}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{t('statistics.resultsSummary.allSubjects')}</SelectItem>
            {courses.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button onClick={generate} disabled={!closed || issue.isPending} className="sm:ml-auto">
          {issue.isPending ? <Spinner /> : <Download className="size-4" aria-hidden />}
          {t('statistics.resultsSummary.generate')}
        </Button>
      </div>
      {period && !closed && (
        <p className="text-xs text-muted-foreground">
          {t('statistics.resultsSummary.needsClosed')}
        </p>
      )}

      {statements.length > 0 && (
        <ul className="divide-y rounded-lg border text-sm">
          {statements.map((doc) => (
            <li key={doc.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <span className="min-w-0">
                <span className="font-medium">{doc.number}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  {doc.payload.period?.name} · {doc.payload.scope?.classes}
                </span>
              </span>
              <span className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    downloadIssuedSheet(doc).catch(() =>
                      toast.error(t('statistics.resultsSummary.failed')),
                    )
                  }
                >
                  <Sheet className="size-4" aria-hidden />
                  {t('statistics.resultsSummary.spreadsheet')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    downloadIssuedDocument(doc).catch(() =>
                      toast.error(t('statistics.resultsSummary.failed')),
                    )
                  }
                >
                  <Download className="size-4" aria-hidden />
                  {t('statistics.resultsSummary.download')}
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
