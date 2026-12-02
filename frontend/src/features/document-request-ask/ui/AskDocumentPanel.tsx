import { useState } from 'react';
import { toast } from 'sonner';
import { Download, Loader2, Send } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import {
  Badge,
  Button,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@/shared/ui';
import {
  useAskDocument,
  useCancelDocumentRequest,
  useMyDocumentRequests,
  useRequestOptions,
  type DocumentRequest,
} from '@entities/document-request';
import { downloadMyDocument } from '@entities/issued-document';

/**
 * Where a student, or a parent for a child, asks the school for a document and
 * follows the answer. The document itself shows in the list above once issued.
 */
export function AskDocumentPanel({ account }: { account: string | null }) {
  const { t, locale } = useTranslation();
  const { data: options = [] } = useRequestOptions(account);
  const { data: requests = [] } = useMyDocumentRequests(account);
  const ask = useAskDocument();
  const cancel = useCancelDocumentRequest();

  const [chosenStudent, setStudentId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [periodId, setPeriodId] = useState('');
  const [note, setNote] = useState('');

  const [downloading, setDownloading] = useState<string | null>(null);

  const download = async ({ documentId, documentNumber }: DocumentRequest) => {
    if (!documentId || !documentNumber) return;
    setDownloading(documentId);
    try {
      await downloadMyDocument({ id: documentId, number: documentNumber });
    } catch {
      toast.error(t('myDocuments.downloadFailed'));
    } finally {
      setDownloading(null);
    }
  };

  const studentId = chosenStudent || (options[0]?.studentId ?? '');
  const option = options.find((o) => o.studentId === studentId);
  const template = option?.templates.find((tpl) => tpl.id === templateId);
  const needsPeriod = template?.documentType === 'bulletin';
  const ready = !!template && (!needsPeriod || !!periodId);
  const manyChildren = options.length > 1;

  const submit = () => {
    if (!ready) return;
    ask.mutate(
      {
        studentId,
        templateId,
        ...(needsPeriod && { academicPeriodId: periodId }),
        ...(note.trim() && { note: note.trim() }),
      },
      {
        onSuccess: () => {
          toast.success(t('documentRequests.sent'));
          setTemplateId('');
          setPeriodId('');
          setNote('');
        },
        onError: (error) => toast.error(error.message || t('documentRequests.failed')),
      },
    );
  };

  const choice = (
    label: string,
    value: string,
    onChange: (value: string) => void,
    items: Array<{ id: string; name: string }>,
  ) => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="w-full">
          <SelectValue placeholder={t('documentsPage.issue.choose')} />
        </SelectTrigger>
        <SelectContent>
          {items.map((item) => (
            <SelectItem key={item.id} value={item.id}>
              {item.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <>
      <section className="space-y-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
        <div>
          <h2 className="font-semibold">{t('documentRequests.ask.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('documentRequests.ask.subtitle')}</p>
        </div>

        {manyChildren &&
          choice(
            t('documentRequests.ask.child'),
            studentId,
            (value) => {
              setStudentId(value);
              setTemplateId('');
              setPeriodId('');
            },
            options.map((o) => ({ id: o.studentId, name: o.studentName })),
          )}

        {!option || option.templates.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('documentRequests.ask.none')}</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {choice(
                t('documentRequests.ask.document'),
                templateId,
                setTemplateId,
                option.templates,
              )}
              {needsPeriod &&
                choice(t('documentRequests.ask.period'), periodId, setPeriodId, option.periods)}
            </div>
            {needsPeriod && option.periods.length === 0 && (
              <p className="text-sm text-muted-foreground">
                {t('documentRequests.ask.noClosedPeriod')}
              </p>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="request-note">{t('documentRequests.ask.note')}</Label>
              <Textarea
                id="request-note"
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
            <Button onClick={submit} disabled={!ready || ask.isPending}>
              {ask.isPending ? (
                <Loader2 className="mr-1.5 size-4 animate-spin" />
              ) : (
                <Send className="mr-1.5 size-4" />
              )}
              {t('documentRequests.ask.submit')}
            </Button>
          </>
        )}
      </section>

      {requests.length > 0 && (
        <section className="rounded-xl bg-card ring-1 ring-foreground/10">
          <h2 className="border-b px-4 py-3 font-semibold">{t('documentRequests.mine')}</h2>
          <ul className="divide-y">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {r.title}
                    {r.periodName && ` · ${r.periodName}`}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {manyChildren && `${r.studentName} · `}
                    {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
                      new Date(r.createdAt),
                    )}
                  </p>
                  {r.rejectionReason && (
                    <p className="text-sm text-destructive">
                      {t('documentRequests.reason', { reason: r.rejectionReason })}
                    </p>
                  )}
                </div>
                <Badge
                  variant={r.status === 'rejected' ? 'destructive' : 'secondary'}
                  // Green only while there is a document to take.
                  className={r.documentId ? 'bg-emerald-600 text-white' : undefined}
                >
                  {t(
                    r.status === 'issued' && !r.documentId
                      ? 'documentRequests.status.revoked'
                      : `documentRequests.status.${r.status}`,
                  )}
                </Badge>
                {r.documentId && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => download(r)}
                    disabled={downloading === r.documentId}
                  >
                    {downloading === r.documentId ? (
                      <Loader2 className="mr-1.5 size-4 animate-spin" />
                    ) : (
                      <Download className="mr-1.5 size-4" />
                    )}
                    {t('documentsPage.actions.download')}
                  </Button>
                )}
                {r.status === 'pending' && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={cancel.isPending}
                    onClick={() =>
                      cancel.mutate(r.id, {
                        onError: (error) =>
                          toast.error(error.message || t('documentRequests.failed')),
                      })
                    }
                  >
                    {t('documentRequests.cancel')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
