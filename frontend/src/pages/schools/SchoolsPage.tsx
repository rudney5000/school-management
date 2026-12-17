import { useNavigate, useParams } from '@tanstack/react-router';
import { Building2, Mail, MapPin, Phone } from 'lucide-react';

import { setSelectedSubSchoolId, useSubSchools } from '@entities/sub-school';
import { SchoolAvatar } from '@features/school/ui/SchoolAvatar';
import { useTranslation } from '@shared/lib';
import { useAppDispatch, useAppSelector } from '@shared/store/hooks';
import { Badge, Button, Card, Spinner } from '@shared/ui';

/** The schools of the group the signed-in person belongs to. */
export default function SchoolsPage() {
  const { t } = useTranslation();
  const { locale, subSchoolId } = useParams({ strict: false }) as {
    locale: string;
    subSchoolId: string;
  };
  const schoolId = useAppSelector((state) => state.auth.schoolId);
  const own = useAppSelector((state) => state.auth.subSchoolId);
  const { data: schools = [], isLoading, isError } = useSubSchools(schoolId || '');
  const dispatch = useAppDispatch();
  const navigate = useNavigate();

  const open = (id: string) => {
    dispatch(setSelectedSubSchoolId(id));
    void navigate({
      to: '/$locale/sub-schools/$subSchoolId/dashboard',
      params: { locale, subSchoolId: id },
    });
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header>
        <h1 className="flex items-center gap-2 text-xl font-bold text-zinc-900">
          <Building2 className="size-5 text-muted-foreground" aria-hidden />
          {t('schoolsPage.title')}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{t('schoolsPage.subtitle')}</p>
      </header>

      {isLoading ? (
        <div className="py-16 text-center">
          <Spinner />
        </div>
      ) : isError ? (
        <p className="py-10 text-center text-sm text-destructive">{t('schoolsPage.loadFailed')}</p>
      ) : schools.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">{t('schoolsPage.empty')}</p>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {schools.map((school) => (
            <li key={school.id}>
              <Card className="h-full gap-4 rounded-2xl p-5">
                <div className="flex items-start gap-3">
                  <SchoolAvatar
                    name={school.name}
                    logoUrl={school.logo}
                    className="h-10 w-10 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-semibold text-zinc-900">{school.name}</h2>
                    <p className="truncate font-mono text-xs text-muted-foreground">
                      {school.code}
                    </p>
                  </div>
                  {school.id === subSchoolId && (
                    <Badge variant="secondary">{t('schoolsPage.current')}</Badge>
                  )}
                </div>

                <dl className="space-y-1.5 text-sm text-zinc-600">
                  {[
                    { icon: MapPin, value: school.address },
                    { icon: Phone, value: school.phone },
                    { icon: Mail, value: school.email },
                  ].map(({ icon: Icon, value }, index) =>
                    value ? (
                      <div key={index} className="flex items-center gap-2">
                        <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                        <dd className="min-w-0 truncate">{value}</dd>
                      </div>
                    ) : null,
                  )}
                </dl>

                {/* An account tied to a school only receives that school's data. */}
                {own && own !== school.id ? (
                  <p className="mt-auto text-xs text-muted-foreground">
                    {t('schoolsPage.notYours')}
                  </p>
                ) : (
                  <Button variant="outline" className="mt-auto" onClick={() => open(school.id)}>
                    {t('schoolsPage.open')}
                  </Button>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
