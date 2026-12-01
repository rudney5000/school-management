import { useTranslation } from '@shared/lib';
import { LocaleLink } from '@/shared/ui';
import { ResetPasswordForm } from '@features/password';

/** Public: for someone whose director gave them a one-time code. */
export default function ResetPasswordPage() {
  const { t } = useTranslation();
  return (
    <div>
      <div className="mb-8">
        <h2 className="text-2xl font-bold text-gray-900">{t('passwordReset.pageTitle')}</h2>
        <p className="mt-1 text-sm text-gray-500">{t('passwordReset.pageHelp')}</p>
      </div>
      <ResetPasswordForm />
      <p className="mt-6 text-sm">
        <LocaleLink to="/login" className="text-blue-600 hover:underline">
          {t('passwordReset.backToLogin')}
        </LocaleLink>
      </p>
    </div>
  );
}
