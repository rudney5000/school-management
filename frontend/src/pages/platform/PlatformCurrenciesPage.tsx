import { Coins } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { CurrencyManager } from '@features/currency-manage/ui/CurrencyManager';

/** The platform's catalogue of currencies, for the super-admin. */
export default function PlatformCurrenciesPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Coins className="size-5 text-muted-foreground" aria-hidden />
        <h1 className="text-lg font-bold tracking-tight sm:text-xl">
          {t('platform.currencies.title')}
        </h1>
      </div>
      <CurrencyManager />
    </div>
  );
}
