import { useMemo } from 'react';
import { useParams } from '@tanstack/react-router';
import { CircleHelp, Loader2, ShieldAlert, ShieldCheck, WifiOff } from 'lucide-react';
import i18n from '@app/i18n/i18n';
import { Button } from '@shared/ui/button';
import { useCardVerification } from '@entities/card';
import { pageLanguage, Row, Shell, Verdict } from './ui/VerifyParts';

/** What a QR code on a school card opens: whether the card is good, and whose, partly hidden. */
export default function VerifyCardPage() {
  const { cardId } = useParams({ strict: false }) as { cardId: string };
  const language = useMemo(pageLanguage, []);
  const t = i18n.getFixedT(language);
  const { data, isPending, isError, refetch, isFetching } = useCardVerification(cardId);

  if (isPending) {
    return (
      <Shell>
        <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          <span>{t('verifyCard.loading')}</span>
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
            title={t('verifyCard.error.title')}
            text={t('verifyCard.error.text')}
          />
          <Button className="w-full" onClick={() => refetch()} disabled={isFetching}>
            {t('verifyCard.error.retry')}
          </Button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <div className="space-y-5 rounded-2xl bg-card p-6 shadow-sm ring-1 ring-foreground/10">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {t('verifyCard.heading')}
        </p>

        {!data ? (
          <Verdict
            tone="unknown"
            icon={<CircleHelp className="h-6 w-6" aria-hidden />}
            title={t('verifyCard.notFound.title')}
            text={t('verifyCard.notFound.text')}
          />
        ) : data.status === 'valid' ? (
          <Verdict
            tone="valid"
            icon={<ShieldCheck className="h-6 w-6" aria-hidden />}
            title={t('verifyCard.valid.title')}
            text={t('verifyCard.valid.text')}
          />
        ) : (
          <Verdict
            tone="revoked"
            icon={<ShieldAlert className="h-6 w-6" aria-hidden />}
            title={t(`verifyCard.${data.status}.title`)}
            text={t(`verifyCard.${data.status}.text`)}
          />
        )}

        {data && (
          <dl className="divide-y divide-border">
            <Row
              label={t('verifyCard.number')}
              value={<span className="font-mono">{data.number}</span>}
            />
            <Row label={t('verifyCard.school')} value={data.schoolName} />
            <Row label={t('verifyCard.student')} value={data.studentName} />
            {data.className && <Row label={t('verifyCard.class')} value={data.className} />}
            <Row label={t('verifyCard.schoolYear')} value={data.schoolYear} />
          </dl>
        )}

        <p className="text-xs leading-relaxed text-muted-foreground">{t('verifyCard.privacy')}</p>
      </div>
    </Shell>
  );
}
