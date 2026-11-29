import { useState } from 'react';
import { toast } from 'sonner';
import { Download, FileText, Loader2 } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import { Button, Spinner } from '@/shared/ui';
import { selectRole, selectUserId } from '@features/auth/model/selectors';
import { downloadMyDocument, useMyDocuments, type FamilyDocument } from '@entities/issued-document';
import { AskDocumentPanel } from '@features/document-request-ask';

function formatDate(iso: string, locale: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(date);
}

/**
 * The documents the school issued for the signed-in student, or for a
 * parent's children, ready to download from anywhere.
 */
export default function MyDocumentsPage() {
  const { t, locale } = useTranslation();
  const isParent = useAppSelector(selectRole) === 'parent';
  const userId = useAppSelector(selectUserId);
  const { data: documents = [], isLoading, isError, refetch } = useMyDocuments(userId);
  const [downloading, setDownloading] = useState<string | null>(null);

  const download = async (doc: FamilyDocument) => {
    setDownloading(doc.id);
    try {
      await downloadMyDocument(doc);
    } catch {
      toast.error(t('myDocuments.downloadFailed'));
    } finally {
      setDownloading(null);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <h1 className="text-lg font-bold tracking-tight sm:text-xl">{t('myDocuments.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('myDocuments.subtitle')}</p>
      </header>

      {isLoading ? (
        <div className="py-16 text-center text-muted-foreground">
          <Spinner />
        </div>
      ) : isError ? (
        <div className="space-y-3 py-10 text-center text-sm">
          <p className="text-destructive">{t('documentsPage.loadFailed')}</p>
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            {t('verifyDocument.error.retry')}
          </Button>
        </div>
      ) : documents.length === 0 ? (
        <p className="rounded-xl bg-card px-5 py-16 text-center text-sm text-muted-foreground ring-1 ring-foreground/10">
          {t('myDocuments.empty')}
        </p>
      ) : (
        <ul className="divide-y rounded-xl bg-card ring-1 ring-foreground/10">
          {documents.map((doc) => (
            <li key={doc.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <FileText className="size-5 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {doc.documentType === 'bulletin' ? t('myDocuments.bulletin') : doc.title}
                </p>
                <p className="text-sm text-muted-foreground">
                  {isParent && `${doc.studentName} · `}
                  {formatDate(doc.issuedAt, locale)}
                </p>
                <p className="truncate font-mono text-xs text-muted-foreground">{doc.number}</p>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => download(doc)}
                disabled={downloading === doc.id}
              >
                {downloading === doc.id ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" />
                ) : (
                  <Download className="mr-1.5 size-4" />
                )}
                {t('documentsPage.actions.download')}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <AskDocumentPanel account={userId} />
    </div>
  );
}
