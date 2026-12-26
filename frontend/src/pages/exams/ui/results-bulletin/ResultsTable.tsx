import { cn, useTranslation } from '@shared/lib';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/ui';
import { Download, Eye, Gavel, PenLine } from 'lucide-react';
import type { StudentBulletin } from '@entities/grades';
import { formatResult, mentionOf, resultColor, type GradingScale } from '@entities/grading';
import {
  getRankIcon,
  getTrendIcon,
} from '@/pages/exams/ui/results-bulletin/model/resultsBulletin.utils';
import type { SortBy } from '@/pages/exams/ui/results-bulletin/model/useResultsBulletin';
import type { IssuedDocument } from '@entities/issued-document';
import type { CouncilDecision } from '@entities/council';

type BulletinRow = StudentBulletin & { issued?: IssuedDocument };

type ResultsTableLabels = {
  pdfUnavailable: string;
  preview: string;
  download: string;
  sign: string;
  reSign: string;
  notSigned: string;
  provisional: string;
  provisionalHint: string;
};

type ResultsTableProps = {
  scale: GradingScale;
  sortedResults: BulletinRow[];
  classAverage?: number;
  sortBy: SortBy;
  onSortChange: (value: SortBy) => void;
  canGeneratePdf: boolean;
  /** The selected period is closed: its report cards can be official. */
  periodClosed: boolean;
  labels: ResultsTableLabels;
  onOpenPdf: (result: StudentBulletin) => void;
  onDownloadPdf: (result: StudentBulletin) => void;
  canSign: boolean;
  onSignStudent: (studentId: string) => void;
  isSigning: boolean;
  isOpeningPdfForStudent: (studentId: string) => boolean;
  isDownloadingPdfForStudent: (studentId: string) => boolean;
  /** What the class council decided, by student; none when the screen does not show it. */
  decisions?: Map<string, CouncilDecision>;
  /** The decision can be written: the term is chosen, and the person is staff. */
  canDecide?: boolean;
  onDecide?: (result: StudentBulletin) => void;
};

// The table follows the width it is given: the student and the actions first, then
// the averages, then the grades, the coefficient and the trend.
const FROM_XL = 'hidden @xl:table-cell';
const FROM_3XL = 'hidden @3xl:table-cell';

/** Shown under the average the school counts. */
function Mention({ percent, scale }: { percent: number; scale: GradingScale }) {
  const mention = mentionOf(percent, scale);
  return mention ? <div className="mt-1 text-xs text-muted-foreground">{mention}</div> : null;
}

export function ResultsTable({
  scale,
  sortedResults,
  classAverage,
  sortBy,
  onSortChange,
  canGeneratePdf,
  periodClosed,
  labels,
  onOpenPdf,
  onDownloadPdf,
  canSign,
  onSignStudent,
  isSigning,
  isOpeningPdfForStudent,
  isDownloadingPdfForStudent,
  decisions,
  canDecide = false,
  onDecide,
}: ResultsTableProps) {
  const { t } = useTranslation();

  return (
    <Card className="@container">
      <CardHeader className="px-4 @xl:px-6">
        <div className="flex items-center justify-between">
          <CardTitle>{t('dashboard.exams.results.student')}</CardTitle>
          <Select value={sortBy} onValueChange={(value: SortBy) => onSortChange(value)}>
            <SelectTrigger className="w-36 sm:w-[180px]">
              <SelectValue placeholder={t('dashboard.exams.results.sortBy')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="weighted">
                {t('dashboard.exams.results.weightedAverage')}
              </SelectItem>
              <SelectItem value="average">{t('dashboard.exams.results.simpleAverage')}</SelectItem>
              <SelectItem value="name">{t('dashboard.exams.results.name')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="px-2 @xl:px-6">
        <Table className="[&_td]:px-1 [&_th]:px-1 @xl:[&_td]:px-2 @xl:[&_th]:px-2">
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">{t('dashboard.exams.results.rank')}</TableHead>
              <TableHead>{t('dashboard.exams.results.student')}</TableHead>
              <TableHead className={cn('text-center', FROM_3XL)}>
                {t('dashboard.exams.results.grades')}
              </TableHead>
              <TableHead className={cn('text-center', FROM_3XL)}>
                {t('dashboard.exams.results.totalCoefficient')}
              </TableHead>
              <TableHead className={cn('text-center', FROM_XL)}>
                {t('dashboard.exams.results.average')}
              </TableHead>
              <TableHead className={cn('text-center', FROM_XL)}>
                {t('dashboard.exams.results.weightedAvg')}
              </TableHead>
              <TableHead className={cn('text-center', FROM_3XL)}>
                {t('dashboard.exams.results.trend')}
              </TableHead>
              <TableHead className="text-center">
                {t('dashboard.exams.results.signature')}
              </TableHead>
              <TableHead className="text-center">{t('dashboard.exams.results.pdf')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedResults.map((result) => {
              const issued = result.issued;
              // The average the school counts, the one a narrow table shows alone.
              const counted = scale.weighted ? result.weightedAverage : result.average;
              // A period still open gives a provisional report card, signed by no one.
              const provisional = canGeneratePdf && !periodClosed;
              // Anything can be looked at (a draft while it is not issued); only an issued
              // report card is downloaded.
              const canOpenRow = canGeneratePdf;
              const canDownloadRow = canGeneratePdf && !!issued;
              const isOpening = isOpeningPdfForStudent(result.studentId);
              const isDownloading = isDownloadingPdfForStudent(result.studentId);

              return (
                <TableRow key={result.studentId}>
                  <TableCell className="font-medium">
                    <div className="flex items-center justify-center">
                      {result.rank}
                      {result.rank != null && getRankIcon(result.rank)}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium">{result.studentName}</div>
                    <div className="text-xs text-muted-foreground">
                      {result.grades.length} {t('dashboard.exams.results.gradesCount')}
                    </div>
                    {decisions && (
                      <div className="mt-1">
                        {canDecide ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-xs hover:bg-muted"
                            onClick={() => onDecide?.(result)}
                            title={t('council.title')}
                          >
                            <Gavel className="size-3" aria-hidden />
                            {decisions.get(result.studentId)?.decision ||
                              (decisions.has(result.studentId)
                                ? t('council.conductOnly')
                                : t('council.add'))}
                          </button>
                        ) : (
                          !!decisions.get(result.studentId)?.decision && (
                            <span className="text-xs text-muted-foreground">
                              {t('council.label', {
                                decision: decisions.get(result.studentId)!.decision,
                              })}
                            </span>
                          )
                        )}
                      </div>
                    )}
                    <div className="mt-1 @xl:hidden">
                      <Badge className={resultColor(counted, scale)}>
                        {formatResult(counted, scale)}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell className={FROM_3XL}>
                    <div className="flex flex-wrap gap-1">
                      {result.grades.slice(0, 3).map((grade, idx) => (
                        <Badge key={idx} variant="outline" className="text-xs">
                          {grade.score}/{grade.maxScore}
                        </Badge>
                      ))}
                      {result.grades.length > 3 && (
                        <Badge variant="secondary" className="text-xs">
                          +{result.grades.length - 3}
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className={cn('text-center', FROM_3XL)}>
                    {result.totalCoefficient.toFixed(1)}
                  </TableCell>
                  <TableCell className={cn('text-center', FROM_XL)}>
                    <Badge className={resultColor(result.average, scale)}>
                      {formatResult(result.average, scale)}
                    </Badge>
                    {!scale.weighted && <Mention percent={result.average} scale={scale} />}
                  </TableCell>
                  <TableCell className={cn('text-center', FROM_XL)}>
                    <Badge className={resultColor(result.weightedAverage, scale)}>
                      {formatResult(result.weightedAverage, scale)}
                    </Badge>
                    {scale.weighted && <Mention percent={result.weightedAverage} scale={scale} />}
                  </TableCell>
                  <TableCell className={cn('text-center', FROM_3XL)}>
                    {classAverage != null &&
                      getTrendIcon(
                        scale.weighted ? result.weightedAverage : result.average,
                        classAverage,
                      )}
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="flex flex-col items-center gap-1">
                      {provisional ? (
                        <Badge variant="outline" title={labels.provisionalHint}>
                          {labels.provisional}
                        </Badge>
                      ) : issued ? (
                        <Badge variant="success" title={issued.number}>
                          {t('dashboard.exams.results.signatureStatus.signed')}
                        </Badge>
                      ) : (
                        <Badge variant="outline">
                          {t('dashboard.exams.results.signatureStatus.notSigned')}
                        </Badge>
                      )}
                      {canSign && !provisional && !issued && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-6"
                          onClick={() => onSignStudent(result.studentId)}
                          disabled={isSigning}
                          title={t('dashboard.exams.results.sign')}
                        >
                          <PenLine className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </TableCell>
                  <TableCell className="text-center">
                    <div className="flex items-center justify-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        onClick={() => onOpenPdf(result)}
                        title={provisional ? labels.provisionalHint : labels.preview}
                        disabled={!canOpenRow || isOpening}
                      >
                        {isOpening ? (
                          <Spinner className="size-3.5" />
                        ) : (
                          <Eye className="size-3.5" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        onClick={() => onDownloadPdf(result)}
                        title={canDownloadRow ? labels.download : labels.notSigned}
                        disabled={!canDownloadRow || isDownloading}
                      >
                        {isDownloading ? (
                          <Spinner className="size-3.5" />
                        ) : (
                          <Download className="size-3.5" />
                        )}
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
