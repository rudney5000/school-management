import { useState } from 'react';
import { useParams } from '@tanstack/react-router';
import { Megaphone, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import { Badge, Button, Spinner } from '@/shared/ui';
import { selectRole } from '@features/auth/model/selectors';
import { PublishAnnouncementDialog } from '@features/announcement-manage';
import {
  useAnnouncements,
  useAudiences,
  useRemoveAnnouncement,
  type Announcement,
} from '@entities/announcement';

/** Who may write a notice; the others only read. */
const WRITERS = ['admin', 'super_admin', 'director', 'secretary', 'teacher'];

function AnnouncementCard({
  announcement,
  canRemove,
}: {
  announcement: Announcement;
  canRemove: boolean;
}) {
  const { t, locale } = useTranslation();
  const remove = useRemoveAnnouncement();
  const [asking, setAsking] = useState(false);

  return (
    <article className="space-y-3 rounded-xl border bg-card p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold leading-snug">{announcement.title}</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {announcement.author} ·{' '}
            {new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeStyle: 'short' }).format(
              new Date(announcement.createdAt),
            )}
          </p>
        </div>
        {canRemove &&
          (asking ? (
            <div className="flex shrink-0 gap-2">
              <Button variant="outline" size="sm" onClick={() => setAsking(false)}>
                {t('announcements.keep')}
              </Button>
              <Button
                variant="destructive"
                size="sm"
                disabled={remove.isPending}
                onClick={() =>
                  remove.mutate(announcement.id, {
                    onSuccess: () => toast.success(t('announcements.removed')),
                  })
                }
              >
                {remove.isPending && <Spinner />}
                {t('announcements.remove')}
              </Button>
            </div>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              aria-label={t('announcements.remove')}
              onClick={() => setAsking(true)}
            >
              <Trash2 className="size-4" />
            </Button>
          ))}
      </div>
      <p className="whitespace-pre-line text-sm">{announcement.body}</p>
      <div className="flex flex-wrap gap-1.5">
        {announcement.classes.length === 0 ? (
          <Badge variant="blue">{t('announcements.wholeSchool')}</Badge>
        ) : (
          announcement.classes.map((klass) => (
            <Badge key={klass.id} variant="muted">
              {klass.name}
            </Badge>
          ))
        )}
      </div>
    </article>
  );
}

/** The notices of the school and of the classes of the account; those who write can publish. */
export default function AnnouncementsPage() {
  const { t } = useTranslation();
  const { subSchoolId } = useParams({ strict: false }) as { subSchoolId?: string };
  const role = useAppSelector(selectRole) ?? '';
  const canWrite = WRITERS.includes(role);
  const managesAll = ['admin', 'super_admin', 'director'].includes(role);

  const announcements = useAnnouncements(subSchoolId);
  const audiences = useAudiences(canWrite);
  const [writing, setWriting] = useState(false);
  const items = announcements.data ?? [];

  return (
    <div className="min-h-screen bg-secondary/40">
      <header className="sticky top-0 z-20 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-3xl items-center gap-3 px-4 sm:px-6">
          <Megaphone className="size-5 text-muted-foreground" aria-hidden />
          <h1 className="flex-1 text-lg font-bold tracking-tight sm:text-xl">
            {t('announcements.title')}
          </h1>
          {canWrite && (
            <Button onClick={() => setWriting(true)} disabled={!audiences.data}>
              <Plus className="size-4" />
              {t('announcements.write')}
            </Button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-6 sm:py-8">
        {announcements.isLoading ? (
          <div className="py-16 text-center">
            <Spinner />
          </div>
        ) : announcements.isError ? (
          <p className="py-10 text-center text-sm text-destructive">
            {t('announcements.loadFailed')}
          </p>
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {t('announcements.empty')}
          </p>
        ) : (
          items.map((announcement) => (
            <AnnouncementCard
              key={announcement.id}
              announcement={announcement}
              canRemove={canWrite && (announcement.mine || managesAll)}
            />
          ))
        )}
      </main>

      <PublishAnnouncementDialog
        open={writing}
        audiences={audiences.data}
        onClose={() => setWriting(false)}
      />
    </div>
  );
}
