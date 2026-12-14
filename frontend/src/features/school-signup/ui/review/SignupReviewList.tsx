import { useState } from 'react';
import { useTranslation } from '@shared/lib';
import { Badge, Card, CardContent, Spinner, Tabs, TabsList, TabsTrigger } from '@/shared/ui';
import {
  usePendingSignupCount,
  useSignupRequests,
  type AccessCode,
  type SignupStatus,
} from '@entities/school-signup';
import { countryName, OTHER_COUNTRY } from '@features/school-signup/countries';
import { AccessCodeDialog } from './AccessCodeDialog';
import { SignupReviewDialog } from './SignupReviewDialog';

const STATUSES: SignupStatus[] = ['pending', 'accepted', 'rejected'];

/** The platform's requests by status, and the dialogs to decide on them. */
export function SignupReviewList() {
  const { t, locale } = useTranslation();
  const [status, setStatus] = useState<SignupStatus>('pending');
  const [openId, setOpenId] = useState<string | null>(null);
  const [access, setAccess] = useState<AccessCode | null>(null);
  const { data: requests = [], isLoading, isError } = useSignupRequests(status);
  const { data: count } = usePendingSignupCount();

  return (
    <div className="space-y-4">
      <Tabs value={status} onValueChange={(value) => setStatus(value as SignupStatus)}>
        <TabsList>
          {STATUSES.map((value) => (
            <TabsTrigger key={value} value={value}>
              {t(`platform.status.${value}`)}
              {value === 'pending' && !!count?.pending && ` (${count.pending})`}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {isLoading && <Spinner />}
      {isError && <p className="text-sm text-destructive">{t('platform.loadFailed')}</p>}
      {!isLoading && !isError && requests.length === 0 && (
        <p className="text-sm text-muted-foreground">{t(`platform.empty.${status}`)}</p>
      )}

      <ul className="space-y-2">
        {requests.map((request) => (
          <li key={request.id}>
            <button
              type="button"
              onClick={() => setOpenId(request.id)}
              className="w-full text-left"
            >
              <Card className="transition-colors hover:bg-muted/40">
                <CardContent className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{request.schoolName}</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {request.city},{' '}
                      {request.countryCode === OTHER_COUNTRY
                        ? t('schoolSignup.otherCountry')
                        : countryName(request.countryCode, locale)}{' '}
                      · {request.requesterFirstName} {request.requesterLastName}
                    </p>
                  </div>
                  {request.establishmentType === 'higher' && (
                    <Badge variant="outline">{t('schoolSignup.types.higher')}</Badge>
                  )}
                  <span className="text-xs text-muted-foreground">
                    {request.reference} ·{' '}
                    {new Date(request.createdAt).toLocaleDateString(locale, {
                      dateStyle: 'medium',
                    })}
                  </span>
                </CardContent>
              </Card>
            </button>
          </li>
        ))}
      </ul>

      {openId && (
        <SignupReviewDialog id={openId} onClose={() => setOpenId(null)} onCode={setAccess} />
      )}
      {access && <AccessCodeDialog access={access} onClose={() => setAccess(null)} />}
    </div>
  );
}
