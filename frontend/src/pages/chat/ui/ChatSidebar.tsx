import { Inbox, Star, Mail, Users, MessageCircle, Archive, Megaphone } from 'lucide-react';
import { Badge } from '@shared/ui';
import { cn } from '@shared/lib';
import { useTranslation } from '@shared/lib';

type ChatCounts = {
  all: number;
  starred: number;
  unread: number;
  groups: number;
  direct: number;
  archived: number;
  announcements: number;
};

interface ChatSidebarProps {
  selectedCategory: string;
  onSelectCategory: (id: string) => void;
  counts: ChatCounts;
}

function useCategories(counts: ChatCounts) {
  const { t } = useTranslation();
  return [
    { id: 'all', label: t('dashboard.chat.categories.all'), icon: Inbox, count: counts.all },
    {
      id: 'announcements',
      label: t('dashboard.chat.categories.announcements'),
      icon: Megaphone,
      count: counts.announcements,
    },
    {
      id: 'starred',
      label: t('dashboard.chat.categories.starred'),
      icon: Star,
      count: counts.starred,
    },
    {
      id: 'unread',
      label: t('dashboard.chat.categories.unread'),
      icon: Mail,
      count: counts.unread,
    },
    {
      id: 'groups',
      label: t('dashboard.chat.categories.groups'),
      icon: Users,
      count: counts.groups,
    },
    {
      id: 'direct',
      label: t('dashboard.chat.categories.direct'),
      icon: MessageCircle,
      count: counts.direct,
    },
    {
      id: 'archived',
      label: t('dashboard.chat.categories.archived'),
      icon: Archive,
      count: counts.archived,
    },
  ];
}

/** The categories as a column, beside the conversations, on a wide screen. */
export function ChatSidebar({ selectedCategory, onSelectCategory, counts }: ChatSidebarProps) {
  const { t } = useTranslation();
  const categories = useCategories(counts);

  return (
    <aside className="flex w-44 shrink-0 flex-col border-r border-border bg-card px-3 py-5">
      <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
        {t('dashboard.chat.category')}
      </p>
      <nav className="flex flex-col gap-0.5">
        {categories.map(({ id, label, icon: Icon, count }) => (
          <button
            key={id}
            onClick={() => onSelectCategory(id)}
            className={cn(
              'flex items-center justify-between rounded-lg px-2 py-2 text-sm transition-colors',
              selectedCategory === id
                ? 'bg-accent font-semibold text-primary'
                : 'text-muted-foreground hover:bg-accent/60 hover:text-foreground',
            )}
          >
            <span className="flex items-center gap-2">
              <Icon className="size-4" />
              {label}
            </span>
            {count > 0 && (
              <Badge
                variant={selectedCategory === id ? 'default' : 'secondary'}
                className="text-xs px-1.5 py-0.5"
              >
                {count}
              </Badge>
            )}
          </button>
        ))}
      </nav>
    </aside>
  );
}

/** The same categories as a row of chips above the conversations, on a phone. */
export function ChatCategoryBar({ selectedCategory, onSelectCategory, counts }: ChatSidebarProps) {
  const categories = useCategories(counts);

  return (
    <nav className="flex gap-2 overflow-x-auto border-b border-border px-3 py-2">
      {categories.map(({ id, label, count }) => (
        <button
          key={id}
          onClick={() => onSelectCategory(id)}
          className={cn(
            'flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm transition-colors',
            selectedCategory === id
              ? 'bg-primary font-medium text-primary-foreground'
              : 'bg-muted text-muted-foreground',
          )}
        >
          {label}
          {count > 0 && <span className="text-xs opacity-80">{count}</span>}
        </button>
      ))}
    </nav>
  );
}
