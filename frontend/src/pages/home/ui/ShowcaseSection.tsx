import React from 'react';
import { Badge, Button, Card } from '@shared/ui';
import { useTranslation } from '@/shared/lib/useTranslation';
import { LocaleLink } from '@/shared/ui/locale-link/localeLink';

interface ShowcaseItem {
  title: string;
  description: string;
  image?: string;
}

interface ShowcaseSectionProps {
  items?: ShowcaseItem[];
}

export const ShowcaseSection: React.FC<ShowcaseSectionProps> = () => {
  const { t } = useTranslation();

  return (
    <section id="showcase" className="mx-auto max-w-7xl px-6 pb-16 lg:px-10">
      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="rounded-[2rem] border-0 bg-white p-8 shadow-sm">
          <h2 className="text-3xl font-semibold tracking-tight">
            {t('home.showcase.designed_for_modern_education')}
          </h2>
          <p className="mt-4 text-slate-600">{t('home.showcase.designed_description')}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            {['Français', 'English', 'Русский', 'Lingala'].map((language) => (
              <Badge key={language} variant="secondary" className="rounded-full px-4 py-2">
                {language}
              </Badge>
            ))}
          </div>
        </Card>

        <Card className="rounded-[2rem] border-0 bg-blue-600 p-8 text-white shadow-sm">
          <h2 className="text-3xl font-semibold tracking-tight">
            {t('home.showcase.ready_to_transform')}
          </h2>
          <p className="mt-4 text-white/80">{t('home.showcase.ready_description')}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button asChild className="rounded-full bg-white px-6 text-blue-600 hover:bg-white/90">
              <LocaleLink to="/register-school">{t('home.showcase.request_demo')}</LocaleLink>
            </Button>
          </div>
        </Card>
      </div>
    </section>
  );
};
