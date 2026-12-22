import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@/shared/ui';
import { useClasses } from '@entities/class';
import {
  useImportStudents,
  type ImportField,
  type ImportProblem,
  type ImportReport,
  type ImportRow,
  type ImportSource,
} from '@entities/student';
import { downloadTemplate } from '../lib/template';
import { readList, ReadListError } from '../lib/readList';

const NO_CLASS = 'none';
/** The rows drawn at most: a school list can have a thousand, and what is wrong comes first. */
const SHOWN = 200;

const STATUS_VARIANT = { ok: 'success', duplicate: 'muted', error: 'destructive' } as const;

/**
 * Brings a school's list of students in from a spreadsheet. The file is read here, the server
 * finds the columns and checks every row, and the screen says what would happen before anything
 * is created: the rows that are fine are created, the others are left out and explained.
 */
export function ImportStudentsDialog({
  subSchoolId,
  onClose,
}: {
  subSchoolId: string;
  onClose: () => void;
}) {
  const { t, locale } = useTranslation();
  const { data: classes = [] } = useClasses(subSchoolId);
  const look = useImportStudents();
  const create = useImportStudents();
  const input = useRef<HTMLInputElement>(null);

  const [source, setSource] = useState<ImportSource>();
  const [fileName, setFileName] = useState('');
  const [report, setReport] = useState<ImportReport>();
  const [classId, setClassId] = useState(NO_CLASS);
  const [fileError, setFileError] = useState<string>();
  const [reading, setReading] = useState(false);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setFileError(undefined);
    setReport(undefined);
    setReading(true);
    try {
      const list = await readList(file);
      setSource(list);
      setFileName(file.name);
      look.mutate(
        { ...list, subSchoolId, dryRun: true },
        { onSuccess: setReport, onError: () => setSource(undefined) },
      );
    } catch (error) {
      setSource(undefined);
      setFileError(
        t(`studentImport.file.${error instanceof ReadListError ? error.code : 'unreadable'}`),
      );
    } finally {
      setReading(false);
      if (input.current) input.current.value = '';
    }
  };

  const importNow = () => {
    if (!source) return;
    create.mutate(
      { ...source, subSchoolId, dryRun: false, ...(classId !== NO_CLASS ? { classId } : {}) },
      {
        onSuccess: (result) => {
          toast.success(t('studentImport.done', { count: result.imported }));
          onClose();
        },
      },
    );
  };

  const field = (name: ImportField) => t(`studentImport.fields.${name}`);
  const problemText = (problem: ImportProblem) =>
    t(`studentImport.problems.${problem.code}`, {
      field: 'field' in problem ? field(problem.field) : '',
      value: 'value' in problem ? problem.value : '',
    });

  const ordered: ImportRow[] = report
    ? [...report.rows].sort(
        (a, b) => Number(a.status === 'ok') - Number(b.status === 'ok') || a.line - b.line,
      )
    : [];
  const busy = reading || look.isPending;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('studentImport.title')}</DialogTitle>
          <DialogDescription>{t('studentImport.description')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={input}
              type="file"
              accept=".xlsx,.csv,.txt"
              className="sr-only"
              aria-label={t('studentImport.chooseFile')}
              onChange={(event) => choose(event.target.files?.[0])}
            />
            <Button type="button" onClick={() => input.current?.click()} disabled={busy}>
              <FileSpreadsheet className="mr-2 size-4" />
              {fileName ? t('studentImport.another') : t('studentImport.chooseFile')}
            </Button>
            <Button type="button" variant="ghost" onClick={() => downloadTemplate(locale)}>
              <Download className="mr-2 size-4" />
              {t('studentImport.template')}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t('studentImport.accepted')}</p>

          {fileName && <p className="text-sm font-medium">{fileName}</p>}
          {fileError && <p className="text-sm text-destructive">{fileError}</p>}
          {busy && (
            <div className="py-6 text-center">
              <Spinner />
            </div>
          )}

          {report && (
            <>
              {report.missing.length > 0 ? (
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
                  <p className="font-medium text-destructive">
                    {t('studentImport.missing', {
                      fields: report.missing.map(field).join(', '),
                    })}
                  </p>
                  <p className="mt-1 text-muted-foreground">{t('studentImport.missingHelp')}</p>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {(['ok', 'duplicate', 'error'] as const).map((status) => (
                      <Badge key={status} variant={STATUS_VARIANT[status]}>
                        {t(`studentImport.summary.${status}`, { count: report.summary[status] })}
                      </Badge>
                    ))}
                  </div>

                  <details className="text-sm">
                    <summary className="cursor-pointer text-muted-foreground">
                      {t('studentImport.columns')}
                    </summary>
                    <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                      {report.columns.map((column) => (
                        <li key={column.index} className="flex justify-between gap-3">
                          <span className="truncate">{column.header || '—'}</span>
                          <span className="shrink-0 text-muted-foreground">
                            {column.field ? field(column.field) : t('studentImport.ignored')}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>

                  <div className="space-y-1.5">
                    <Label>{t('studentImport.class')}</Label>
                    <Select value={classId} onValueChange={setClassId}>
                      <SelectTrigger className="w-full sm:w-72">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_CLASS}>{t('studentImport.noClass')}</SelectItem>
                        {classes.map((klass) => (
                          <SelectItem key={klass.id} value={klass.id}>
                            {klass.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">{t('studentImport.classHelp')}</p>
                  </div>

                  <ul className="max-h-72 divide-y overflow-y-auto rounded-lg border text-sm">
                    {ordered.slice(0, SHOWN).map((row) => (
                      <li key={row.line} className="space-y-1 px-3 py-2">
                        <div className="flex items-start justify-between gap-3">
                          <span className="min-w-0 font-medium">
                            <span className="mr-2 text-xs text-muted-foreground">{row.line}</span>
                            {row.student.firstName} {row.student.lastName}
                          </span>
                          <Badge variant={STATUS_VARIANT[row.status]}>
                            {t(`studentImport.status.${row.status}`)}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {[
                            row.student.gender && t(`studentImport.gender.${row.student.gender}`),
                            row.student.dateOfBirth &&
                              new Date(`${row.student.dateOfBirth}T12:00:00`).toLocaleDateString(
                                locale,
                              ),
                            row.student.className,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        {row.duplicateOf && (
                          <p className="text-xs text-muted-foreground">
                            {t(`studentImport.duplicateOf.${row.duplicateOf}`)}
                          </p>
                        )}
                        {row.problems.map((problem, i) => (
                          <p key={i} className="text-xs text-destructive">
                            {problemText(problem)}
                          </p>
                        ))}
                      </li>
                    ))}
                  </ul>
                  {ordered.length > SHOWN && (
                    <p className="text-xs text-muted-foreground">
                      {t('studentImport.more', { count: ordered.length - SHOWN })}
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {t('studentImport.cancel')}
          </Button>
          <Button
            type="button"
            onClick={importNow}
            disabled={
              !report || report.summary.ok === 0 || report.missing.length > 0 || create.isPending
            }
          >
            {create.isPending && <Spinner />}
            {t('studentImport.import', { count: report?.summary.ok ?? 0 })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
