import { useState, useMemo } from 'react';
import { useTranslation } from '@shared/lib';
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import {
  BarChart3,
  TrendingUp,
  Users,
  Award,
  Target,
  ArrowUp,
  ArrowDown,
  Sparkles,
  AlertTriangle,
  Lightbulb,
} from 'lucide-react';
import { useGrades } from '@entities/grades';
import { useExams } from '@entities/exams';
import {
  formatResult,
  inUnit,
  passes,
  resultColor,
  useGradingScale,
  type GradingScale,
} from '@entities/grading';
import { useParams } from '@tanstack/react-router';
import { StatCard } from '@/pages/exams/ui/StatCard';

/** Bands in percent: 0-5, 5-10, 10-12… for a school that reads results out of 20. */
const BANDS = [
  { from: 0, to: 25, color: 'bg-red-500' },
  { from: 25, to: 50, color: 'bg-orange-500' },
  { from: 50, to: 60, color: 'bg-amber-500' },
  { from: 60, to: 70, color: 'bg-blue-400' },
  { from: 70, to: 80, color: 'bg-blue-600' },
  { from: 80, to: 100, color: 'bg-emerald-500' },
];

/** Within [from, to), the top band keeping a perfect result. */
const countIn = (percents: number[], from: number, to: number) =>
  percents.filter((p) => p >= from && (p < to || to === 100)).length;

const rangeText = (from: number, to: number, scale: GradingScale) =>
  `${inUnit(from, scale)}-${inUnit(to, scale)}${scale.display === 'out_of_20' ? '/20' : '%'}`;

/**
 * The levels of the school, best first: its mentions, then passing without
 * one, then failing.
 */
function levelsOf(scale: GradingScale, labels: { passed: string; failed: string }) {
  const mentions = [...scale.mentions].sort((a, b) => b.from - a.from);
  const levels = mentions.map((mention, index) => ({
    label: mention.label,
    from: mention.from,
    to: index === 0 ? 100 : mentions[index - 1]!.from,
  }));
  const lowest = mentions.at(-1)?.from ?? 100;
  if (scale.passPercent < lowest) {
    levels.push({ label: labels.passed, from: scale.passPercent, to: lowest });
  }
  if (scale.passPercent > 0) {
    levels.push({ label: labels.failed, from: 0, to: scale.passPercent });
  }
  return levels;
}

export function StatisticsDashboard() {
  const { t } = useTranslation();
  const { subSchoolId } = useParams({ strict: false });
  const [selectedClassId, _setSelectedClassId] = useState<string>('');
  const { data: grades = [], isLoading: gradesLoading } = useGrades({
    classId: selectedClassId,
    subSchoolId,
  });
  const { data: exams = [], isLoading: examsLoading } = useExams(subSchoolId);
  const { data: scale, isLoading: scaleLoading } = useGradingScale(subSchoolId);

  const [comparisonMode, setComparisonMode] = useState<'none' | 'class' | 'period'>('none');

  const overallStats = useMemo(() => {
    if (!scale || grades.length === 0) return null;

    // Every grade as a percentage.
    const scores = grades.map((g) => (parseFloat(g.score) / parseFloat(g.maxScore)) * 100);
    const average = scores.reduce((sum, s) => sum + s, 0) / scores.length;
    const median = [...scores].sort((a, b) => a - b)[Math.floor(scores.length / 2)];
    const min = Math.min(...scores);
    const max = Math.max(...scores);
    const passCount = scores.filter((s) => passes(s, scale)).length;
    const passRate = (passCount / scores.length) * 100;

    const distribution = BANDS.map((band) => {
      const count = countIn(scores, band.from, band.to);
      return { ...band, count, percentage: (count / scores.length) * 100 };
    });

    return {
      average,
      median,
      min,
      max,
      passRate,
      distribution,
      totalGrades: scores.length,
      passCount,
      scores,
    };
  }, [grades, scale]);

  const examComparison = useMemo(() => {
    if (!scale) return [];
    return exams
      .map((exam) => {
        const examGrades = grades.filter(
          (g) => g.courseId === exam.courseId && g.classId === exam.classId,
        );
        if (examGrades.length === 0) return null;
        const scores = examGrades.map((g) => (parseFloat(g.score) / parseFloat(g.maxScore)) * 100);
        return {
          examId: exam.id,
          examTitle: exam.title,
          courseName: exam.courseName,
          average: scores.reduce((s, v) => s + v, 0) / scores.length,
          passRate: (scores.filter((s) => passes(s, scale)).length / scores.length) * 100,
          studentCount: examGrades.length,
        };
      })
      .filter(Boolean) as {
      examId: string;
      examTitle: string;
      courseName: string;
      average: number;
      passRate: number;
      studentCount: number;
    }[];
  }, [exams, grades, scale]);

  if (gradesLoading || examsLoading || scaleLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted-foreground">{t('dashboard.exams.gradeEntry.loading')}</div>
      </div>
    );
  }

  if (!scale) {
    return <p className="text-sm text-destructive">{t('grading.loadFailed')}</p>;
  }

  const currentStats = overallStats;
  const show = (percent: number | undefined) =>
    percent === undefined ? '—' : formatResult(percent, scale);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight">
            {t('dashboard.exams.statistics.title')}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('dashboard.exams.statistics.subtitle')}.
          </p>
        </div>
        <Select
          value={comparisonMode}
          onValueChange={(v) => setComparisonMode(v as typeof comparisonMode)}
        >
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder={t('dashboard.exams.statistics.mode')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">{t('dashboard.exams.statistics.none')}</SelectItem>
            <SelectItem value="class">{t('dashboard.exams.statistics.byClass')}</SelectItem>
            <SelectItem value="period">{t('dashboard.exams.statistics.byPeriod')}</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
        <StatCard
          label={t('dashboard.exams.statistics.average')}
          value={show(currentStats?.average)}
          icon={BarChart3}
          accent="primary"
        />
        <StatCard
          label={t('dashboard.exams.statistics.median')}
          value={show(currentStats?.median)}
          icon={Target}
          accent="blue"
        />
        <StatCard
          label={t('dashboard.exams.statistics.passRate')}
          value={currentStats ? `${currentStats.passRate.toFixed(1)}%` : '—'}
          icon={TrendingUp}
          accent="emerald"
        />
        <StatCard
          label={t('dashboard.exams.statistics.bestGrade')}
          value={show(currentStats?.max)}
          icon={Award}
          accent="emerald"
        />
        <StatCard
          label={t('dashboard.exams.statistics.evaluations')}
          value={currentStats?.totalGrades ?? 0}
          icon={Users}
          accent="amber"
        />
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t('dashboard.exams.statistics.distribution')}</CardTitle>
            <CardDescription>
              {t('dashboard.exams.statistics.performanceLevelsSubtitle')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {currentStats?.distribution.map((item) => (
              <div key={item.from} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium text-foreground">
                    {rangeText(item.from, item.to, scale)}
                  </span>
                  <span className="text-muted-foreground">
                    {item.count}
                    {t('dashboard.exams.statistics.student')}·{item.percentage.toFixed(1)}%
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className={`h-full rounded-full transition-all duration-700 ease-out ${item.color}`}
                    style={{ width: `${item.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('dashboard.exams.statistics.performanceLevels')}</CardTitle>
            <CardDescription>
              {t('dashboard.exams.statistics.distributionSubtitle')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {levelsOf(scale, {
              passed: t('grading.levels.passed'),
              failed: t('dashboard.exams.statistics.insufficient'),
            }).map((level) => {
              const count = countIn(currentStats?.scores ?? [], level.from, level.to);
              const pct = (count / (currentStats?.totalGrades || 1)) * 100;
              return (
                <div
                  key={level.from}
                  className="flex items-center justify-between rounded-xl border border-border/60 px-4 py-2.5 transition-colors hover:bg-muted/40"
                >
                  <div className="flex items-center gap-3">
                    <Badge className={resultColor(level.from, scale)}>{count}</Badge>
                    <span className="text-sm font-medium">{level.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {rangeText(level.from, level.to, scale)}
                    </span>
                  </div>
                  <span className="text-sm font-medium text-muted-foreground">
                    {pct.toFixed(1)}%
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {comparisonMode !== 'none' && examComparison.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t('dashboard.exams.statistics.examComparison')}</CardTitle>
            <CardDescription>
              {t('dashboard.exams.statistics.examComparisonSubtitle')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {examComparison.map((exam) => {
              return (
                <div
                  key={exam.examId}
                  className="flex items-center justify-between rounded-xl border border-border/60 px-4 py-3 transition-colors hover:bg-muted/40"
                >
                  <div className="flex-1">
                    <div className="text-sm font-medium text-foreground">{exam.examTitle}</div>
                    <div className="text-xs text-muted-foreground">{exam.courseName}</div>
                  </div>
                  <div className="flex items-center gap-6">
                    <div className="text-center">
                      <div className="text-xs text-muted-foreground">
                        {t('dashboard.exams.statistics.average')}
                      </div>
                      <Badge className={resultColor(exam.average, scale)}>
                        {formatResult(exam.average, scale)}
                      </Badge>
                    </div>
                    <div className="text-center">
                      <div className="text-xs text-muted-foreground">
                        {t('dashboard.exams.statistics.success')}
                      </div>
                      <div className="flex items-center gap-1">
                        {exam.passRate >= 50 ? (
                          <ArrowUp className="size-4 text-emerald-600" />
                        ) : (
                          <ArrowDown className="size-4 text-red-600" />
                        )}
                        <span className="text-sm font-medium">{exam.passRate.toFixed(1)}%</span>
                      </div>
                    </div>
                    <div className="text-center">
                      <div className="text-xs text-muted-foreground">
                        {t('dashboard.exams.statistics.student')}
                      </div>
                      <div className="text-sm font-medium">{exam.studentCount}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('dashboard.exams.statistics.analysis')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {currentStats && currentStats.passRate >= 70 && (
            <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
              <Sparkles className="mt-0.5 size-5 shrink-0 text-emerald-600" />
              <div>
                <div className="text-sm font-semibold text-emerald-900">
                  {t('dashboard.exams.statistics.excellentPerformance')}
                </div>
                <div className="text-sm text-emerald-700">
                  {t('dashboard.exams.statistics.excellentPerformanceDesc', {
                    rate: Number(currentStats.passRate).toFixed(1),
                  })}
                </div>
              </div>
            </div>
          )}
          {currentStats && currentStats.passRate < 50 && (
            <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-red-600" />
              <div>
                <div className="text-sm font-semibold text-red-900">
                  {t('dashboard.exams.statistics.attentionRequired')}
                </div>
                <div className="text-sm text-red-700">
                  {t('dashboard.exams.statistics.attentionRequiredDesc', {
                    rate: Number(currentStats.passRate).toFixed(1),
                  })}
                </div>
              </div>
            </div>
          )}
          {currentStats && currentStats.average >= 60 && currentStats.passRate >= 60 && (
            <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
              <Lightbulb className="mt-0.5 size-5 shrink-0 text-blue-600" />
              <div>
                <div className="text-sm font-semibold text-blue-900">
                  {t('dashboard.exams.statistics.goodProgress')}
                </div>
                <div className="text-sm text-blue-700">
                  {t('dashboard.exams.statistics.goodProgressDesc', {
                    rate: currentStats.average.toFixed(1),
                  })}
                  .
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
