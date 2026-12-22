import { useParams } from '@tanstack/react-router';
import { Settings } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import { selectRole } from '@features/auth/model/selectors';
import { GradingCard } from '@features/grading-settings';
import { ChangePasswordCard, ResetCodeCard } from '@features/password';
import { PeriodsCard } from '@features/period-closing';
import { SchoolServerCard } from '@features/school-server-manage';
import { SchoolColorCard } from '@features/school-color';
import { SchoolLogoCard } from '@features/school-logo';
import { MyPhotoCard } from '@features/account-photo';
import { useCapabilities } from '@entities/capabilities';

/** Setting up a campus's server is the school's administration's call (ADR-013). */
const SERVER_MANAGERS = ['admin', 'super_admin'];
/** Who gives a one-time code to someone of the school who cannot sign in (ADR-010 D4). */
const CODE_GIVERS = ['super_admin', 'admin', 'director'];
/** Who sets the colour and the logo of the campus: what the server accepts for `PUT /sub-schools/:id/theme` and `/logo`. */
const COLOR_SETTERS = ['super_admin', 'admin', 'director'];
/** Who reads the grading scale; the server says who may change it. */
const GRADING_READERS = ['super_admin', 'admin', 'director', 'secretary', 'teacher'];

export default function SettingsPage() {
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const { t } = useTranslation();
  const role = useAppSelector(selectRole);
  const managesServer = !!role && SERVER_MANAGERS.includes(role);
  const readsGrading = !!role && GRADING_READERS.includes(role);
  const givesCodes = !!role && CODE_GIVERS.includes(role);
  // Written in the cloud and received by a school's server, like the templates (ADR-011).
  const { templates: designedHere } = useCapabilities();
  const setsColor = !!role && COLOR_SETTERS.includes(role) && designedHere;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Settings className="size-5 text-muted-foreground" aria-hidden />
        <h1 className="text-lg font-bold tracking-tight sm:text-xl">{t('settingsPage.title')}</h1>
      </div>

      <MyPhotoCard />
      {setsColor && subSchoolId && <SchoolLogoCard subSchoolId={subSchoolId} />}
      {setsColor && subSchoolId && <SchoolColorCard subSchoolId={subSchoolId} />}
      {readsGrading && <GradingCard subSchoolId={subSchoolId} />}
      {managesServer && <SchoolServerCard subSchoolId={subSchoolId} />}
      {givesCodes && subSchoolId && <PeriodsCard subSchoolId={subSchoolId} />}
      <ChangePasswordCard />
      {givesCodes && <ResetCodeCard />}
    </div>
  );
}
