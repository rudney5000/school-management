import type { ReactNode } from 'react';
import { useTranslation } from '@shared/lib';
import { Badge } from './badge';
import { Button } from './button';
import { Card } from './card';
import { LocaleLink } from './locale-link/localeLink';
import { Navigation } from './Navigation';

/** Frame shared by the public pages: the page background, the width and the navigation bar. */
export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen bg-[#eef1f7] text-slate-950">
      <section className="mx-auto max-w-7xl px-6 py-8 lg:px-10 lg:py-12">
        <Navigation />
        {children}
      </section>
    </main>
  );
}

type PageHeroProps = { badge: string; title: string; description: string };

export function PageHero({ badge, title, description }: PageHeroProps) {
  return (
    <div className="mb-12 text-center">
      <Badge className="rounded-full px-4 py-2 text-sm" variant="secondary">
        {badge}
      </Badge>
      <h1 className="mt-6 text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">
        {title}
      </h1>
      <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-slate-600">{description}</p>
    </div>
  );
}

/** Closing call to action: sign a school up, or sign in. */
export function RegisterCta() {
  const { t } = useTranslation();

  return (
    <Card className="mt-12 rounded-[2rem] border-0 bg-blue-600 p-8 text-center text-white shadow-[0_20px_60px_rgba(37,99,235,0.25)] sm:p-12">
      <h2 className="text-3xl font-semibold">{t('publicCta.title')}</h2>
      <p className="mx-auto mt-3 max-w-xl text-white/80">{t('publicCta.description')}</p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Button asChild className="rounded-full bg-white px-6 text-blue-600 hover:bg-white/90">
          <LocaleLink to="/register-school">{t('publicCta.register')}</LocaleLink>
        </Button>
        <Button
          asChild
          variant="outline"
          className="rounded-full border-white/40 bg-transparent px-6 text-white hover:bg-white/10 hover:text-white"
        >
          <LocaleLink to="/login">{t('publicCta.login')}</LocaleLink>
        </Button>
      </div>
    </Card>
  );
}
