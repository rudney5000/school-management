import { useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { FilePen, Plus } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import { Button, Spinner } from '@/shared/ui';
import { selectRole } from '@features/auth/model/selectors';
import { AskChangeDialog } from '@features/change-request-ask';
import { ChangeRequestList } from '@features/change-request-review';
import { useChangeRequestContext } from '@entities/change-request';

/** Who may ask for a change from outside the school (ADR-010 D3). */
const REQUESTERS = ['super_admin', 'admin', 'director'];

export default function ChangeRequestsPage() {
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const { t } = useTranslation();
  const role = useAppSelector(selectRole);
  const allowed = !!role && REQUESTERS.includes(role);
  const { data: context, isLoading, isError } = useChangeRequestContext(subSchoolId, allowed);
  const [asking, setAsking] = useState(false);

  const explanation = !context
    ? null
    : context.side === 'school'
      ? 'changeRequests.explain.school'
      : context.serverActive
        ? 'changeRequests.explain.cloud'
        : 'changeRequests.explain.noServer';

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <FilePen className="size-5 text-muted-foreground" aria-hidden />
        <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">
          {t('changeRequests.title')}
        </h1>
        {context?.side === 'cloud' && context.serverActive && (
          <Button onClick={() => setAsking(true)}>
            <Plus className="mr-1.5 size-4" aria-hidden />
            {t('changeRequests.new')}
          </Button>
        )}
      </div>

      {!allowed && (
        <p className="text-sm text-muted-foreground">{t('changeRequests.notAllowed')}</p>
      )}
      {allowed && isLoading && <Spinner />}
      {isError && <p className="text-sm text-destructive">{t('changeRequests.loadFailed')}</p>}
      {explanation && <p className="text-sm text-muted-foreground">{t(explanation)}</p>}

      {context?.relevant && subSchoolId && (
        <ChangeRequestList
          subSchoolId={subSchoolId}
          canDecide={context.side === 'school' && role === 'director'}
        />
      )}
      {subSchoolId && (
        <AskChangeDialog subSchoolId={subSchoolId} open={asking} onClose={() => setAsking(false)} />
      )}
    </div>
  );
}
