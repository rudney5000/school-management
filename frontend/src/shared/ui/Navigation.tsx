import { Button } from '@shared/ui';
import { LocaleLink } from '@shared/ui';
import { useTranslation } from '@/shared/lib';
import { LanguageSwitcher } from '@features/change-language/ui/LanguageSwitcher';

export function Navigation() {
  const { t } = useTranslation();

  return (
    <nav className="mb-10 flex items-center justify-between gap-2 rounded-full bg-white/70 px-3 py-4 sm:px-5 backdrop-blur">
      <LocaleLink
        to="/"
        className="flex items-center gap-2 hover:opacity-80 transition-opacity sm:gap-3"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 font-bold text-white">
          S
        </div>
        <span className="hidden text-2xl font-semibold min-[400px]:inline tracking-tight text-blue-600">
          EcoLinga
        </span>
      </LocaleLink>

      <div className="hidden items-center gap-8 text-sm text-slate-600 md:flex">
        <LocaleLink to="/features" className="hover:text-slate-950">
          {t('home.hero_section.features')}
        </LocaleLink>
        <LocaleLink to="/users" className="hover:text-slate-950">
          {t('home.hero_section.users')}
        </LocaleLink>
        <LocaleLink to="/faq" className="hover:text-slate-950">
          {t('home.hero_section.faq')}
        </LocaleLink>
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <LanguageSwitcher />

        <LocaleLink to="/login">{t('home.hero_section.login')}</LocaleLink>
        <Button asChild className="rounded-full px-4 sm:px-6">
          <LocaleLink to="/register-school">{t('home.hero_section.get_started')}</LocaleLink>
        </Button>
      </div>
    </nav>
  );
}
