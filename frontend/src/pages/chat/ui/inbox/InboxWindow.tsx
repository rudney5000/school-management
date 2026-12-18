import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Button, ScrollArea } from '@shared/ui';
import type { Conversation, Message, UploadedFile } from '@entities/chat';
import { InboxToolbar } from '@/pages/chat/ui/inbox/InboxToolbar';
import { InboxMessageRow } from '@/pages/chat/ui/inbox/InboxMessageRow';
import { InboxMessageView } from '@/pages/chat/ui/inbox/InboxMessageView';
import { MessageInput } from '@/pages/chat/ui/MessageInput';
import { cn, useTranslation } from '@shared/lib';

interface InboxWindowProps {
  activeConversation: Conversation | null;
  activeConversationId: string | null;
  messages: Message[];
  currentUserId: string | null;
  currentUserRole: string | null;
  isLoadingMessages: boolean;
  messageText: string;
  onMessageChange: (text: string) => void;
  onSend: (attachments?: UploadedFile[]) => void;
  readOnly?: boolean;
}

export function InboxWindow({
  activeConversation,
  activeConversationId,
  messages,
  currentUserId,
  currentUserRole,
  isLoadingMessages,
  messageText,
  onMessageChange,
  onSend,
  readOnly,
}: InboxWindowProps) {
  const { t } = useTranslation();
  const [selectedMessage, setSelectedMessage] = useState<Message | null>(null);
  const [replyOpen, setReplyOpen] = useState(false);

  const rootMessages = messages.filter((m) => !m.threadId);

  if (!activeConversation) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground text-sm">
        {t('dashboard.chat.selectConversation')}
      </div>
    );
  }

  return (
    // Two panes side by side when there is room for them, one at a time when there is not:
    // the list of messages, then the message with its reply box.
    <div className="@container flex min-h-0 min-w-0 flex-1 overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col @3xl:flex-row">
        <div
          className={cn(
            'min-h-0 flex-1 flex-col border-r border-border @3xl:w-80 @3xl:flex-none @3xl:shrink-0',
            selectedMessage ? 'hidden @3xl:flex' : 'flex',
          )}
        >
          <InboxToolbar
            conversation={activeConversation}
            selectedMessage={selectedMessage}
            currentUserId={currentUserId}
          />
          <ScrollArea className="min-h-0 flex-1">
            <div className="flex flex-col divide-y divide-border">
              {isLoadingMessages && (
                <div className="p-4 text-center text-sm text-muted-foreground">
                  {t('dashboard.chat.loadingMessages')}
                </div>
              )}
              {rootMessages.length === 0 && !isLoadingMessages && (
                <div className="p-4 text-center text-sm text-muted-foreground">
                  {t('dashboard.chat.noMessages')}
                </div>
              )}
              {rootMessages.map((message) => (
                <InboxMessageRow
                  key={message.id}
                  message={message}
                  isSelected={selectedMessage?.id === message.id}
                  currentUserId={currentUserId}
                  onClick={() => {
                    setSelectedMessage(message);
                    setReplyOpen(false);
                  }}
                />
              ))}
            </div>
          </ScrollArea>
        </div>

        <div
          className={cn(
            'flex min-h-0 min-w-0 flex-col',
            selectedMessage ? 'flex-1' : '@3xl:flex-1',
          )}
        >
          {selectedMessage && (
            <div className="border-b border-border px-2 py-1 @3xl:hidden">
              <Button
                variant="ghost"
                size="sm"
                className="gap-1 text-muted-foreground"
                onClick={() => {
                  setSelectedMessage(null);
                  setReplyOpen(false);
                }}
              >
                <ChevronLeft className="size-4" />
                {t('common.back')}
              </Button>
            </div>
          )}
          <div
            className={cn(
              'min-h-0 flex-1 overflow-hidden',
              !selectedMessage && 'hidden @3xl:block',
            )}
          >
            {selectedMessage ? (
              <InboxMessageView
                message={selectedMessage}
                conversation={activeConversation}
                currentUserId={currentUserId}
                currentUserRole={currentUserRole}
                replyOpen={replyOpen}
                onReplyOpen={() => setReplyOpen(true)}
                onReplyClose={() => setReplyOpen(false)}
                readOnly={readOnly}
              />
            ) : (
              <div className="flex flex-1 items-center justify-center text-muted-foreground text-sm">
                {t('dashboard.chat.selectConversation')}
              </div>
            )}
          </div>

          <div className={cn(selectedMessage && 'hidden @3xl:block')}>
            {readOnly ? (
              <div className="p-4 text-center text-sm text-muted-foreground border-t">
                {t('dashboard.chat.readOnlyAnnouncement')}
              </div>
            ) : (
              <MessageInput
                messageText={messageText}
                activeConversation={activeConversation}
                activeConversationId={activeConversationId}
                onChange={onMessageChange}
                onSend={onSend}
                currentUserId={currentUserId}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
