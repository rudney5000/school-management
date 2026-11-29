import { MessageSquareOff } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { useCapabilities } from '@entities/capabilities';
import { ChatPage } from '@/pages/chat/ChatPage';

/**
 * The messages page, or why it is not there: the chat is cloud-only (ADR-011),
 * so a school's server has none. Checked here rather than in ChatPage, whose
 * hooks open the chat connection as soon as it renders.
 */
export function ChatRoutePage() {
  const { t } = useTranslation();
  const { chat } = useCapabilities();

  if (chat) return <ChatPage />;

  return (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
      <MessageSquareOff className="h-10 w-10 text-muted-foreground" aria-hidden />
      <h1 className="text-lg font-semibold">{t('serverMode.chatUnavailableTitle')}</h1>
      <p className="max-w-md text-sm text-muted-foreground">
        {t('serverMode.chatUnavailableBody')}
      </p>
    </div>
  );
}
