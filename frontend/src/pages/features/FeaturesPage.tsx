import type { ReactNode } from 'react';
import {
  CalendarDays,
  Check,
  FileCheck2,
  GraduationCap,
  MessageSquare,
  ServerCog,
  Users,
} from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { Card, PageHero, PublicPage, RegisterCta } from '@shared/ui';

type FeatureGroup = { id: string; icon: ReactNode; itemCount: number };

const GROUPS: FeatureGroup[] = [
  { id: 'academic', icon: <CalendarDays className="h-5 w-5" />, itemCount: 4 },
  { id: 'grades', icon: <GraduationCap className="h-5 w-5" />, itemCount: 4 },
  { id: 'documents', icon: <FileCheck2 className="h-5 w-5" />, itemCount: 4 },
  { id: 'people', icon: <Users className="h-5 w-5" />, itemCount: 4 },
  { id: 'communication', icon: <MessageSquare className="h-5 w-5" />, itemCount: 3 },
  { id: 'platform', icon: <ServerCog className="h-5 w-5" />, itemCount: 4 },
];

export function FeaturesPage() {
  const { t } = useTranslation();

  return (
    <PublicPage>
      <PageHero
        badge={t('features.hero.badge')}
        title={t('features.hero.title')}
        description={t('features.hero.description')}
      />

      <div className="grid gap-6 md:grid-cols-2">
        {GROUPS.map((group) => (
          <Card key={group.id} className="rounded-[2rem] border-0 bg-white p-6 shadow-sm">
            <div className="mb-5 flex items-center gap-3">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-600">
                {group.icon}
              </div>
              <div>
                <h2 className="text-xl font-semibold">{t(`features.groups.${group.id}.title`)}</h2>
                <p className="text-sm text-slate-600">
                  {t(`features.groups.${group.id}.description`)}
                </p>
              </div>
            </div>
            <ul className="space-y-3">
              {Array.from({ length: group.itemCount }, (_, index) => (
                <li key={index} className="flex gap-3 text-sm leading-6 text-slate-700">
                  <Check className="mt-1 h-4 w-4 shrink-0 text-blue-600" />
                  <span>{t(`features.groups.${group.id}.items.i${index + 1}`)}</span>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>

      <RegisterCta />
    </PublicPage>
  );
}
