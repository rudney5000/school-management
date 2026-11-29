import { useParams } from '@tanstack/react-router';
import { Settings } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import { selectRole } from '@features/auth/model/selectors';
import { SchoolServerCard } from '@features/school-server-manage';

/** Setting up a campus's server is the school's administration's call (ADR-013). */
const SERVER_MANAGERS = ['admin', 'super_admin'];

export default function SettingsPage() {
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const { t } = useTranslation();
  const role = useAppSelector(selectRole);
  const managesServer = !!role && SERVER_MANAGERS.includes(role);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Settings className="size-5 text-muted-foreground" aria-hidden />
        <h1 className="text-lg font-bold tracking-tight sm:text-xl">{t('settingsPage.title')}</h1>
      </div>

      {managesServer ? (
        <SchoolServerCard subSchoolId={subSchoolId} />
      ) : (
        <p className="text-sm text-muted-foreground">{t('settingsPage.nothingYet')}</p>
      )}
    </div>
  );
}
