import { LoginForm } from '@/pages/login/ui/LoginForm';
import { ServerSwitcher } from '@features/server-switch/ui/ServerSwitcher';
import { LocaleLink } from '@/shared/ui';
import { useTranslation } from '@shared/lib';

export function LoginPage() {
  const { t } = useTranslation();
  return (
    <div>
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-gray-900">{t('login.welcome_back')}</h2>
        <p className="text-gray-500 mt-1 text-sm">{t('login.sign_in_to_continue')}</p>
      </div>
      <LoginForm />
      <p className="mt-4 text-sm">
        <LocaleLink to="/reset-password" className="text-blue-600 hover:underline">
          {t('passwordReset.haveCode')}
        </LocaleLink>
      </p>
      <ServerSwitcher />
    </div>
  );
}
