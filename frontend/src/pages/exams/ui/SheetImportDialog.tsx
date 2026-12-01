import { useState } from 'react';
import { useTranslation } from '@shared/lib';
import {
  Alert,
  AlertDescription,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Spinner,
  Textarea,
} from '@/shared/ui';
import { useReadSheet, type SheetEntry, type SheetReading } from '@entities/exams';

/**
 * Typing what a teacher wrote on a printed sheet (ADR-010 D5), where there was no
 * network and no screen. The code printed on the sheet says it is still the
 * current class list: the server refuses it otherwise, so a grade never lands on
 * the wrong student. Nothing is saved here: the grades go to the grid, which is
 * saved as usual.
 */
export function SheetImportDialog({
  examId,
  open,
  onClose,
  onApply,
}: {
  examId: string;
  open: boolean;
  onClose: () => void;
  onApply: (entries: SheetEntry[]) => void;
}) {
  const { t } = useTranslation();
  const read = useReadSheet(examId);
  const [code, setCode] = useState('');
  const [text, setText] = useState('');
  const [reading, setReading] = useState<SheetReading | null>(null);

  const stop = () => {
    setCode('');
    setText('');
    setReading(null);
    read.reset();
    onClose();
  };
  const readIt = () => read.mutate({ code: code.trim(), text }, { onSuccess: setReading });
  const clean = reading !== null && reading.errors.length === 0;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && stop()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{t('gradeSheet.importTitle')}</DialogTitle>
          <DialogDescription>{t('gradeSheet.importHelp')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="sheet-code">{t('gradeSheet.code')}</Label>
            <Input
              id="sheet-code"
              className="max-w-48 font-mono uppercase tracking-widest"
              placeholder="K7QM-4XPA"
              value={code}
              onChange={(e) => {
                setCode(e.target.value);
                setReading(null);
              }}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sheet-text">{t('gradeSheet.text')}</Label>
            <Textarea
              id="sheet-text"
              rows={8}
              className="font-mono"
              placeholder={'12\n14,5\nabs\n9'}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setReading(null);
              }}
            />
            <p className="text-xs text-muted-foreground">{t('gradeSheet.textHelp')}</p>
          </div>

          {read.isError && (
            <Alert variant="destructive">
              <AlertDescription>{read.error.message}</AlertDescription>
            </Alert>
          )}

          {reading && reading.errors.length > 0 && (
            <Alert variant="destructive">
              <AlertDescription>
                <p className="font-medium">{t('gradeSheet.errors')}</p>
                <ul className="mt-1 list-disc pl-5">
                  {reading.errors.map((error) => (
                    <li key={`${error.line}-${error.message}`}>
                      {error.line > 0 ? `${t('gradeSheet.line', { line: error.line })} : ` : ''}
                      {error.message}
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}

          {clean && (
            <div className="rounded-lg border">
              <table className="w-full text-sm">
                <tbody>
                  {reading.entries.map((entry) => (
                    <tr key={entry.studentId} className="border-b last:border-0">
                      <td className="w-10 px-3 py-1.5 text-muted-foreground">{entry.number}</td>
                      <td className="px-3 py-1.5">{entry.name}</td>
                      <td className="px-3 py-1.5 text-right font-medium">
                        {entry.status === 'absent'
                          ? t('gradeSheet.absent')
                          : entry.status === 'blank'
                            ? '—'
                            : entry.score}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={stop}>
            {t('gradeSheet.cancel')}
          </Button>
          {clean ? (
            <Button
              onClick={() => {
                onApply(reading.entries);
                stop();
              }}
            >
              {t('gradeSheet.apply')}
            </Button>
          ) : (
            <Button onClick={readIt} disabled={!code.trim() || !text.trim() || read.isPending}>
              {read.isPending && <Spinner />}
              {t('gradeSheet.read')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
