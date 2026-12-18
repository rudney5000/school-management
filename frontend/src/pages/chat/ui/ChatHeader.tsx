import { useTranslation } from '@shared/lib';

export function ChatHeader() {
  const { t } = useTranslation();
  return (
    <header className="flex h-14 items-center border-b border-border bg-card px-4 sm:h-16 sm:px-6">
      <h1 className="text-xl font-bold tracking-tight text-foreground sm:text-2xl">
        {t('dashboard.chat.title')}
      </h1>
    </header>
  );
}
