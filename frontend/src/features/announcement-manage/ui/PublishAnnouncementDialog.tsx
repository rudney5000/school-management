import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Spinner,
} from '@/shared/ui';
import { Textarea } from '@/shared/ui/textarea';
import { usePublishAnnouncement, type AnnouncementAudiences } from '@entities/announcement';

function PublishForm({
  audiences,
  onClose,
}: {
  audiences: AnnouncementAudiences;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const publish = usePublishAnnouncement();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  // The direction may write to the whole school; a teacher always picks classes.
  const [wholeSchool, setWholeSchool] = useState(false);
  const [classIds, setClassIds] = useState<string[]>([]);

  const toggle = (id: string, on: boolean) =>
    setClassIds((ids) => (on ? [...ids, id] : ids.filter((other) => other !== id)));

  const reachable = wholeSchool || classIds.length > 0;
  const valid = title.trim() !== '' && body.trim() !== '' && reachable && !publish.isPending;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid) return;
    publish.mutate(
      { title: title.trim(), body: body.trim(), classIds: wholeSchool ? [] : classIds },
      {
        onSuccess: () => {
          toast.success(t('announcements.published'));
          onClose();
        },
      },
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t('announcements.new.title')}</DialogTitle>
        <DialogDescription>{t('announcements.new.help')}</DialogDescription>
      </DialogHeader>

      <div className="space-y-1.5">
        <Label htmlFor="announcement-title">{t('announcements.new.subject')}</Label>
        <Input
          id="announcement-title"
          value={title}
          maxLength={150}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="announcement-body">{t('announcements.new.text')}</Label>
        <Textarea
          id="announcement-body"
          value={body}
          rows={5}
          maxLength={5000}
          onChange={(e) => setBody(e.target.value)}
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">{t('announcements.new.audience')}</legend>
        {audiences.wholeSchool && (
          <div className="flex items-center gap-2">
            <Checkbox
              id="announcement-school"
              checked={wholeSchool}
              onCheckedChange={(checked) => setWholeSchool(checked === true)}
            />
            <Label htmlFor="announcement-school">{t('announcements.new.wholeSchool')}</Label>
          </div>
        )}
        {!wholeSchool && (
          <div className="max-h-44 space-y-2 overflow-y-auto rounded-lg border p-3">
            {audiences.classes.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('announcements.new.noClass')}</p>
            ) : (
              audiences.classes.map((klass) => (
                <div key={klass.id} className="flex items-center gap-2">
                  <Checkbox
                    id={`announcement-class-${klass.id}`}
                    checked={classIds.includes(klass.id)}
                    onCheckedChange={(checked) => toggle(klass.id, checked === true)}
                  />
                  <Label htmlFor={`announcement-class-${klass.id}`}>{klass.name}</Label>
                </div>
              ))
            )}
          </div>
        )}
      </fieldset>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          {t('announcements.new.cancel')}
        </Button>
        <Button type="submit" disabled={!valid}>
          {publish.isPending && <Spinner />}
          {t('announcements.new.publish')}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Writes an announcement to the classes the author may reach (the whole school for the direction). */
export function PublishAnnouncementDialog({
  open,
  audiences,
  onClose,
}: {
  open: boolean;
  audiences: AnnouncementAudiences | undefined;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {open && audiences && <PublishForm audiences={audiences} onClose={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
