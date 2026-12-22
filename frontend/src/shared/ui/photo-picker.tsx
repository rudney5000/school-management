import { useRef, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Camera, Trash2 } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { Button } from '@shared/ui/button';

/** What the server takes: it reduces the picture to a small portrait. Bigger than this is refused. */
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_BYTES = 6 * 1024 * 1024;

type Props = {
  /** The photo, or the initials, as the person's avatar. */
  avatar: ReactNode;
  hasPhoto: boolean | undefined;
  /** Without it the photo is only shown. */
  canSet: boolean;
  pending: { sending: boolean; removing: boolean };
  onPick: (picture: File) => void;
  onRemove: () => void;
};

/** A photo with, for whoever may, the means to choose another picture or take it away. */
export function PhotoPicker({ avatar, hasPhoto, canSet, pending, onPick, onRemove }: Props) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const busy = pending.sending || pending.removing;

  const choose = (chosen: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!chosen) return;
    if (!ACCEPTED.includes(chosen.type)) return void toast.error(t('photo.wrongType'));
    if (chosen.size > MAX_BYTES) return void toast.error(t('photo.tooLarge'));
    onPick(chosen);
  };

  return (
    <div className="flex flex-col items-center gap-2">
      {avatar}
      {canSet && (
        <>
          <input
            ref={input}
            type="file"
            accept={ACCEPTED.join(',')}
            className="sr-only"
            aria-label={t('photo.choose')}
            onChange={(event) => choose(event.target.files?.[0])}
          />
          <div className="flex flex-wrap justify-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              <Camera className="size-3.5" />
              {pending.sending
                ? t('photo.saving')
                : hasPhoto
                  ? t('photo.change')
                  : t('photo.choose')}
            </Button>
            {hasPhoto && (
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onRemove}>
                <Trash2 className="size-3.5" />
                {t('photo.remove')}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
