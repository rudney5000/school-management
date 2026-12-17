import { Link } from '@tanstack/react-router';
import { Menu } from 'lucide-react';

import { Button } from '@shared/ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  LocaleLink,
} from '@shared/ui';
import { useLocaleRoute } from '@shared/lib';
import { useTranslation } from '@/shared/lib';
import { LanguageSwitcher } from '@features/change-language/ui/LanguageSwitcher';

const PAGES = [
  { to: '/features', label: 'home.hero_section.features' },
  { to: '/users', label: 'home.hero_section.users' },
  { to: '/faq', label: 'home.hero_section.faq' },
];

export function Navigation() {
  const { t } = useTranslation();
  const { localeRoute } = useLocaleRoute();

  return (
    <nav className="mb-10 flex items-center justify-between gap-2 rounded-full bg-white/70 px-3 py-3 backdrop-blur sm:px-5 lg:py-4">
      <LocaleLink
        to="/"
        className="flex items-center gap-2 hover:opacity-80 transition-opacity sm:gap-3"
      >
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 font-bold text-white">
          S
        </div>
        <span className="text-xl font-semibold tracking-tight text-blue-600 sm:text-2xl">
          EcoLinga
        </span>
      </LocaleLink>

      <div className="hidden items-center gap-8 text-sm text-slate-600 lg:flex">
        {PAGES.map(({ to, label }) => (
          <LocaleLink key={to} to={to} className="hover:text-slate-950">
            {t(label)}
          </LocaleLink>
        ))}
      </div>

      <div className="flex items-center gap-2 sm:gap-3">
        <LanguageSwitcher expandFrom="lg" />

        <div className="hidden items-center gap-3 lg:flex">
          <LocaleLink to="/login">{t('home.hero_section.login')}</LocaleLink>
          <Button asChild className="rounded-full px-6">
            <LocaleLink to="/register-school">{t('home.hero_section.get_started')}</LocaleLink>
          </Button>
        </div>

        {/* Below lg the links do not fit next to each other: they go in a menu. */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-600 text-white transition-colors hover:bg-blue-700 lg:hidden"
              aria-label={t('home.hero_section.menu')}
            >
              <Menu className="h-5 w-5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-60">
            {PAGES.map(({ to, label }) => (
              <DropdownMenuItem key={to} asChild className="py-2.5">
                <Link {...localeRoute(to)}>{t(label)}</Link>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="py-2.5">
              <Link {...localeRoute('/login')}>{t('home.hero_section.login')}</Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="p-0">
              <Button asChild className="mt-1 w-full justify-center rounded-full">
                <Link {...localeRoute('/register-school')}>
                  {t('home.hero_section.get_started')}
                </Link>
              </Button>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  );
}
