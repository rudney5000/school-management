import type { ReactNode } from 'react';
import {
  BookOpen,
  Check,
  ClipboardList,
  GraduationCap,
  HandCoins,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { Card, PageHero, PublicPage, RegisterCta } from '@shared/ui';

type Role = { id: string; icon: ReactNode; tone: string };

const ROLES: Role[] = [
  { id: 'direction', icon: <ShieldCheck className="h-5 w-5" />, tone: 'bg-rose-100 text-rose-600' },
  {
    id: 'secretary',
    icon: <ClipboardList className="h-5 w-5" />,
    tone: 'bg-violet-100 text-violet-600',
  },
  {
    id: 'treasurer',
    icon: <HandCoins className="h-5 w-5" />,
    tone: 'bg-teal-100 text-teal-600',
  },
  { id: 'teacher', icon: <Users className="h-5 w-5" />, tone: 'bg-blue-100 text-blue-600' },
  { id: 'parent', icon: <BookOpen className="h-5 w-5" />, tone: 'bg-amber-100 text-amber-600' },
  {
    id: 'student',
    icon: <GraduationCap className="h-5 w-5" />,
    tone: 'bg-emerald-100 text-emerald-600',
  },
];

const STEPS = ['s1', 's2', 's3'];

export function UsersPage() {
  const { t } = useTranslation();

  return (
    <PublicPage>
      <PageHero
        badge={t('users.hero.badge')}
        title={t('users.hero.title')}
        description={t('users.hero.description')}
      />

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {ROLES.map((role) => (
          <Card key={role.id} className="rounded-[2rem] border-0 bg-card p-6 shadow-sm">
            <div className="mb-5 flex items-center gap-3">
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${role.tone}`}
              >
                {role.icon}
              </div>
              <div>
                <h2 className="text-xl font-semibold">{t(`users.roles.${role.id}.title`)}</h2>
                <p className="text-sm text-slate-600">{t(`users.roles.${role.id}.subtitle`)}</p>
              </div>
            </div>
            <ul className="space-y-3">
              {[1, 2, 3, 4].map((index) => (
                <li key={index} className="flex gap-3 text-sm leading-6 text-slate-700">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-blue-600" />
                  <span>{t(`users.roles.${role.id}.items.i${index}`)}</span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <div className="mt-16 text-center">
        <h2 className="text-3xl font-semibold">{t('users.start.title')}</h2>
        <p className="mt-2 text-slate-600">{t('users.start.description')}</p>
      </div>
      <ol className="mt-8 grid gap-6 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <li key={step}>
            <Card className="h-full rounded-[2rem] border-0 bg-card p-6 shadow-sm">
              <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-full bg-blue-600 font-semibold text-white">
                {index + 1}
              </div>
              <h3 className="text-lg font-semibold">{t(`users.start.steps.${step}.title`)}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {t(`users.start.steps.${step}.description`)}
              </p>
            </Card>
          </li>
        ))}
      </ol>

      <RegisterCta />
    </PublicPage>
  );
}
