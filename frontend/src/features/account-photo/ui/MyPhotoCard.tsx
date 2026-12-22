import { toast } from 'sonner';
import { Avatar, AvatarFallback, AvatarImage, PhotoPicker } from '@shared/ui';
import { getInitials, useTranslation } from '@shared/lib';
import { useAppSelector } from '@shared/store/hooks';
import { useCapabilities } from '@entities/capabilities';
import { useMyPhoto, useRemoveMyPhoto, useSetMyPhoto } from '@entities/account-photo';

/** The photo of the person who is signed in, set by themselves: any role, from their settings. */
export function MyPhotoCard() {
  const { t } = useTranslation();
  const capabilities = useCapabilities();
  const email = useAppSelector((state) => state.auth.email);
  const { data: photo } = useMyPhoto();
  const send = useSetMyPhoto();
  const remove = useRemoveMyPhoto();
  const fail = (failure: Error) => toast.error(failure.message || t('photo.failed'));
  const name = email?.split('@')[0] ?? '';

  return (
    <section className="space-y-4 rounded-xl bg-card p-5 ring-1 ring-foreground/10">
      <div>
        <h2 className="font-semibold">{t('photo.mineTitle')}</h2>
        <p className="text-sm text-muted-foreground">{t('photo.mineDescription')}</p>
      </div>
      <PhotoPicker
        avatar={
          <Avatar className="size-24 border-2 border-border">
            {photo && <AvatarImage src={photo} alt={name} />}
            <AvatarFallback className="bg-brand/10 text-brand-ink text-2xl font-semibold">
              {getInitials(name)}
            </AvatarFallback>
          </Avatar>
        }
        hasPhoto={!!photo}
        canSet={capabilities.photos}
        pending={{ sending: send.isPending, removing: remove.isPending }}
        onPick={(picture) =>
          send.mutate(picture, {
            onSuccess: () => toast.success(t('photo.saved')),
            onError: fail,
          })
        }
        onRemove={() =>
          remove.mutate(undefined, {
            onSuccess: () => toast.success(t('photo.removed')),
            onError: fail,
          })
        }
      />
    </section>
  );
}
