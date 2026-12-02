import { useTranslation } from '@shared/lib';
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
import { Download, Eye, PenLine } from 'lucide-react';
import type { StudentBulletin } from '@entities/grades';
import { formatResult, mentionOf, resultColor, type GradingScale } from '@entities/grading';
import {
  getRankIcon,
  getTrendIcon,
} from '@/pages/exams/ui/results-bulletin/model/resultsBulletin.utils';
import type { SortBy } from '@/pages/exams/ui/results-bulletin/model/useResultsBulletin';
import { SignatureBadge, type SignatureStatusResult } from '@entities/document-signature';

type BulletinRow = StudentBulletin & { signatureStatus?: SignatureStatusResult };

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
};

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
}: ResultsTableProps) {
  const { t } = useTranslation();

  const signatureBadgeLabels = {
    signed: t('dashboard.exams.results.signatureStatus.signed'),
    notSigned: t('dashboard.exams.results.signatureStatus.notSigned'),
    expired: t('dashboard.exams.results.signatureStatus.expired'),
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle>{t('dashboard.exams.results.student')}</CardTitle>
          <Select value={sortBy} onValueChange={(value: SortBy) => onSortChange(value)}>
            <SelectTrigger className="w-[180px]">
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
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">{t('dashboard.exams.results.rank')}</TableHead>
              <TableHead>{t('dashboard.exams.results.student')}</TableHead>
              <TableHead className="text-center">{t('dashboard.exams.results.grades')}</TableHead>
              <TableHead className="text-center">
                {t('dashboard.exams.results.totalCoefficient')}
              </TableHead>
              <TableHead className="text-center">{t('dashboard.exams.results.average')}</TableHead>
              <TableHead className="text-center">
                {t('dashboard.exams.results.weightedAvg')}
              </TableHead>
              <TableHead className="text-center">{t('dashboard.exams.results.trend')}</TableHead>
              <TableHead className="text-center">
                {t('dashboard.exams.results.signature')}
              </TableHead>
              <TableHead className="text-center">{t('dashboard.exams.results.pdf')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedResults.map((result) => {
              const status = result.signatureStatus;
              const isSigned = !!status?.isSigned;
              const isStale = isSigned && status.isSigned && status.isStale;
              // A period still open gives a provisional report card, signed by no one.
              const provisional = canGeneratePdf && !periodClosed;
              const canDownloadRow = canGeneratePdf && (provisional || (isSigned && !isStale));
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
                  </TableCell>
                  <TableCell>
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
                  <TableCell className="text-center">
                    {result.totalCoefficient.toFixed(1)}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge className={resultColor(result.average, scale)}>
                      {formatResult(result.average, scale)}
                    </Badge>
                    {!scale.weighted && <Mention percent={result.average} scale={scale} />}
                  </TableCell>
                  <TableCell className="text-center">
                    <Badge className={resultColor(result.weightedAverage, scale)}>
                      {formatResult(result.weightedAverage, scale)}
                    </Badge>
                    {scale.weighted && <Mention percent={result.weightedAverage} scale={scale} />}
                  </TableCell>
                  <TableCell className="text-center">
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
                      ) : status ? (
                        <SignatureBadge status={status} labels={signatureBadgeLabels} />
                      ) : (
                        <Badge variant="outline">…</Badge>
                      )}
                      {canSign && !provisional && (!isSigned || isStale) && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-6"
                          onClick={() => onSignStudent(result.studentId)}
                          disabled={isSigning}
                          title={
                            isStale
                              ? t('dashboard.exams.results.reSign')
                              : t('dashboard.exams.results.sign')
                          }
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
                        title={
                          provisional
                            ? labels.provisionalHint
                            : canDownloadRow
                              ? labels.preview
                              : isSigned
                                ? labels.pdfUnavailable
                                : labels.notSigned
                        }
                        disabled={!canDownloadRow || isOpening}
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
                        title={
                          provisional
                            ? labels.provisionalHint
                            : canDownloadRow
                              ? labels.download
                              : isSigned
                                ? labels.pdfUnavailable
                                : labels.notSigned
                        }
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
