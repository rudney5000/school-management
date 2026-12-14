import { Outlet } from '@tanstack/react-router';
import { LogOut } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { useAppDispatch, useAppSelector } from '@shared/store/hooks';
import { Button } from '@/shared/ui';
import { logout } from '@features/auth/store/auth-slice';

/** The platform's administration: no school, no campus, only the super-admin. */
export function PlatformLayout() {
  const { t, locale } = useTranslation();
  const dispatch = useAppDispatch();
  const email = useAppSelector((state) => state.auth.email);

  const signOut = () => {
    // logout() removes the session's keys; the language stays with the workstation.
    dispatch(logout());
    window.location.href = `/${locale}/login`;
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-zinc-900">
      <header className="flex items-center gap-3 border-b bg-white px-4 py-3 sm:px-6">
        <span className="flex-1 font-semibold">{t('platform.brand')}</span>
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
