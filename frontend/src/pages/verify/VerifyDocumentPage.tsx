import { useMemo } from 'react';
import { useParams } from '@tanstack/react-router';
import { CircleHelp, Loader2, ShieldAlert, ShieldCheck, WifiOff } from 'lucide-react';
import i18n from '@app/i18n/i18n';
import { Button } from '@shared/ui/button';
import { useDocumentVerification, type DocumentVerification } from '@entities/issued-document';
import { formatDate, pageLanguage, Row, Shell, Verdict } from './ui/VerifyParts';

function Details({ doc, language }: { doc: DocumentVerification; language: string }) {
  const t = i18n.getFixedT(language);
  return (
    <dl className="divide-y divide-border">
      <Row
        label={t('verifyDocument.number')}
        value={<span className="font-mono">{doc.number}</span>}
      />
      <Row
        label={t('verifyDocument.type')}
        value={t(`verifyDocument.types.${doc.documentType}`, { defaultValue: doc.documentType })}
      />
      <Row label={t('verifyDocument.school')} value={doc.schoolName} />
      {doc.holderName && <Row label={t('verifyDocument.holder')} value={doc.holderName} />}
      <Row label={t('verifyDocument.issuedAt')} value={formatDate(doc.issuedAt, language)} />
      {doc.revokedAt && (
        <Row label={t('verifyDocument.revokedAt')} value={formatDate(doc.revokedAt, language)} />
      )}
      {doc.replacedBy && (
        <Row
          label={t('verifyDocument.replacedBy')}
          value={<span className="font-mono">{doc.replacedBy}</span>}
        />
      )}
    </dl>
  );
}

export default function VerifyDocumentPage() {
  const { documentId } = useParams({ strict: false }) as { documentId: string };
  const language = useMemo(pageLanguage, []);
  const t = i18n.getFixedT(language);
  const { data, isPending, isError, refetch, isFetching } = useDocumentVerification(documentId);

  if (isPending) {
    return (
      <Shell>
        <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          <span>{t('verifyDocument.loading')}</span>
        </div>
      </Shell>
    );
  }

  if (isError) {
    return (
      <Shell>
        <div className="space-y-4 rounded-2xl bg-card p-6 shadow-sm ring-1 ring-foreground/10">
          <Verdict
            tone="unknown"
            icon={<WifiOff className="h-6 w-6" aria-hidden />}
            title={t('verifyDocument.error.title')}
            text={t('verifyDocument.error.text')}
          />
          <Button className="w-full" onClick={() => refetch()} disabled={isFetching}>
            {t('verifyDocument.error.retry')}
          </Button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="space-y-5 rounded-2xl bg-card p-6 shadow-sm ring-1 ring-foreground/10">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {t('verifyDocument.heading')}
        </p>

        {!data ? (
          <Verdict
            tone="unknown"
            icon={<CircleHelp className="h-6 w-6" aria-hidden />}
            title={t('verifyDocument.notFound.title')}
            text={t('verifyDocument.notFound.text')}
          />
        ) : data.status === 'issued' ? (
          <Verdict
            tone="valid"
            icon={<ShieldCheck className="h-6 w-6" aria-hidden />}
            title={t('verifyDocument.valid.title')}
            text={t('verifyDocument.valid.text')}
          />
        ) : (
          <Verdict
            tone="revoked"
            icon={<ShieldAlert className="h-6 w-6" aria-hidden />}
            title={t('verifyDocument.revoked.title')}
            text={t(
              data.replacedBy
                ? 'verifyDocument.revoked.textReplaced'
                : 'verifyDocument.revoked.text',
            )}
          />
        )}

        {data && <Details doc={data} language={language} />}

        <p className="text-xs leading-relaxed text-muted-foreground">
          {t('verifyDocument.privacy')}
        </p>
      </div>
    </Shell>
  );
}
