import { useNavigate, useParams } from '@tanstack/react-router';
import { Bell } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import { Button } from '@/shared/ui';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/ui/dropdown-menu';
import { selectRole, selectUserId } from '@features/auth/model/selectors';
import { useInbox, useMarkRead, type AppNotification } from '@entities/notification';

/** The bell of the header: what happened since the account last looked. */
export function NotificationBell() {
  const { t, locale } = useTranslation();
  const navigate = useNavigate();
  const { locale: routeLocale = 'fr' } = useParams({ strict: false }) as { locale?: string };
  const role = useAppSelector(selectRole);
  const { data } = useInbox(useAppSelector(selectUserId));
  const markRead = useMarkRead();

  const unread = data?.unread ?? 0;
  const items = data?.items ?? [];
  const family = role === 'student' || role === 'parent';

  const open = (notification: AppNotification) => {
    if (!notification.readAt) markRead.mutate(notification.id);
    // What a director did is told on the history, a change asked on its own page,
    // neither on the documents.
    const page =
      notification.type === 'director_change' || notification.type === 'director_warning'
        ? 'history'
        : notification.type === 'change_request_waiting' ||
            notification.type === 'change_request_decided'
          ? 'change-requests'
          : notification.type === 'report_received'
            ? 'reports'
            : notification.type === 'announcement_published'
              ? 'announcements'
              : null;
    if (page) {
      void navigate({
        to: `/$locale/sub-schools/$subSchoolId/${page}`,
        params: { locale: routeLocale, subSchoolId: notification.subSchoolId },
      });
      return;
    }
    void navigate({
      to: family
        ? '/$locale/sub-schools/$subSchoolId/my-documents'
        : '/$locale/sub-schools/$subSchoolId/documents',
      params: { locale: routeLocale, subSchoolId: notification.subSchoolId },
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative h-9 w-9 rounded-xl text-zinc-400 hover:text-zinc-600 hover:bg-zinc-100"
          aria-label={
            unread
              ? `${t('inbox.title')} (${t('inbox.unread', { total: unread })})`
              : t('inbox.title')
          }
        >
          <Bell className="h-4 w-4" />
          {unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="max-h-96 w-80 overflow-y-auto">
        {items.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('inbox.empty')}</p>
        ) : (
          <>
            {items.map((n) => (
              <DropdownMenuItem
                key={n.id}
                onClick={() => open(n)}
                className="flex cursor-pointer items-start gap-2 whitespace-normal py-2"
              >
                <span
                  className={`mt-1.5 size-2 shrink-0 rounded-full ${n.readAt ? 'bg-transparent' : 'bg-blue-600'}`}
                  aria-hidden
                />
                <span className="min-w-0">
                  <span className={`block text-sm ${n.readAt ? '' : 'font-semibold'}`}>
                    {t(
                      n.type === 'change_request_decided'
                        ? `inbox.change_request_decided_${n.params.status}`
                        : `inbox.${n.type}`,
                      {
                        ...n.params,
                        // The kind of report, in the reader's language.
                        ...(n.type === 'report_received' && n.params.category
                          ? { category: t(`dashboard.reports.category.${n.params.category}`) }
                          : {}),
                      },
                    )}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {new Intl.DateTimeFormat(locale, {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(n.createdAt))}
                  </span>
                </span>
              </DropdownMenuItem>
            ))}
            {unread > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => markRead.mutate('all')}
                  className="cursor-pointer justify-center text-sm"
                >
                  {t('inbox.readAll')}
                </DropdownMenuItem>
              </>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
