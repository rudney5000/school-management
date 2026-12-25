import { Outlet, useRouterState } from '@tanstack/react-router';
import { LogOut } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { useAppDispatch, useAppSelector } from '@shared/store/hooks';
import { Button, LocaleLink } from '@/shared/ui';
import { cn } from '@shared/lib/utils';
import { logout } from '@features/auth/store/auth-slice';

const PAGES = [
  { path: 'signups', label: 'platform.nav.signups' },
  { path: 'currencies', label: 'platform.nav.currencies' },
];

/** The platform's administration: no school, no campus, only the super-admin. */
export function PlatformLayout() {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const email = useAppSelector((state) => state.auth.email);
  const pathname = useRouterState({ select: (state) => state.location.pathname });

  const signOut = () => {
    // logout() removes the session's keys; the language stays with the workstation.
    dispatch(logout());
    window.location.href = `/${locale}/login`;
  };

  return (
    <div className="min-h-screen bg-app text-foreground">
      <header className="flex items-center gap-3 border-b bg-card px-4 py-3 sm:px-6">
        <span className="font-semibold">{t('platform.brand')}</span>
        <nav className="flex flex-1 items-center gap-1 pl-2">
          {PAGES.map(({ path, label }) => (
            <LocaleLink
              key={path}
              to={`/platform/${path}`}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground',
                pathname.endsWith(`/platform/${path}`) && 'bg-muted font-medium text-foreground',
              )}
            >
              {t(label)}
            </LocaleLink>
          ))}
        </nav>
        {email && <span className="hidden text-sm text-muted-foreground sm:inline">{email}</span>}
        <Button variant="outline" size="sm" onClick={signOut}>
          <LogOut className="mr-1.5 size-4" aria-hidden />
          {t('user.logout')}
        </Button>
      </header>
      <main className="p-4 sm:p-6 lg:p-8">
        <Outlet />
      </main>
    </div>
  );
}
