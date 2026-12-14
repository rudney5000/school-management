import { Inbox } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { SignupReviewList } from '@features/school-signup/ui/review/SignupReviewList';

/** The platform's side of "open a school": the requests, for the super-admin. */
export default function PlatformSignupsPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Inbox className="size-5 text-muted-foreground" aria-hidden />
        <h1 className="text-lg font-bold tracking-tight sm:text-xl">{t('platform.title')}</h1>
      </div>
      <SignupReviewList />
    </div>
  );
}
