import { useState } from 'react';
import { toast } from 'sonner';
import { FilePlus2, Loader2, X } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Label,
  Textarea,
} from '@/shared/ui';
import {
  usePendingDocumentRequests,
  useRejectDocumentRequest,
  type SchoolDocumentRequest,
} from '@entities/document-request';

/** The documents families are waiting for: issue each one, or refuse it with a reason. */
export function PendingRequests({
  subSchoolId,
  onIssue,
  issuing,
}: {
  subSchoolId: string | undefined;
  /** How a document is issued is the page's business: it differs by type. */
  onIssue: (request: SchoolDocumentRequest) => void;
  issuing: boolean;
}) {
  const { t, locale } = useTranslation();
  const { data: requests = [], isError } = usePendingDocumentRequests(subSchoolId);
  const reject = useRejectDocumentRequest();
  const [toReject, setToReject] = useState<SchoolDocumentRequest | null>(null);
  const [reason, setReason] = useState('');

  const close = () => {
    setToReject(null);
    setReason('');
  };

  const confirm = () => {
    if (!toReject || !reason.trim()) return;
    reject.mutate(
      { id: toReject.id, reason: reason.trim() },
      {
        onSuccess: () => {
          toast.success(t('documentRequests.refused'));
          close();
        },
        onError: (error) => toast.error(error.message || t('documentRequests.failed')),
      },
    );
  };

  return (
    <section className="rounded-xl bg-card ring-1 ring-foreground/10">
      <h2 className="border-b px-5 py-4 font-semibold">
        {t('documentRequests.pending.title', { total: requests.length })}
      </h2>
      {isError ? (
        <p className="px-5 py-6 text-sm text-destructive">{t('documentRequests.failed')}</p>
      ) : requests.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">
          {t('documentRequests.pending.empty')}
        </p>
      ) : (
        <ul className="divide-y">
          {requests.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{r.studentName}</p>
                <p className="text-sm text-muted-foreground">
                  {r.title}
                  {r.periodName && ` · ${r.periodName}`}
                  {' · '}
                  {new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
                    new Date(r.createdAt),
                  )}
                </p>
                {r.note && <p className="text-sm">{r.note}</p>}
                {r.documentType === 'bulletin' && !r.classId && (
                  <p className="text-sm text-destructive">
                    {t('documentRequests.pending.noClass')}
                  </p>
                )}
              </div>
              <Button
                size="sm"
                onClick={() => onIssue(r)}
                disabled={issuing || (r.documentType === 'bulletin' && !r.classId)}
              >
                <FilePlus2 className="mr-1.5 size-4" />
                {t('documentRequests.pending.issue')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setToReject(r)}>
                <X className="mr-1.5 size-4" />
                {t('documentRequests.pending.reject')}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!toReject} onOpenChange={(open) => !open && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('documentRequests.rejectDialog.title')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="reject-reason">{t('documentRequests.rejectDialog.reason')}</Label>
            <Textarea
              id="reject-reason"
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              {t('documentsPage.revokeDialog.cancel')}
            </Button>
            <Button
              variant="destructive"
              onClick={confirm}
              disabled={!reason.trim() || reject.isPending}
            >
              {reject.isPending && <Loader2 className="mr-1.5 size-4 animate-spin" />}
              {t('documentRequests.pending.reject')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
