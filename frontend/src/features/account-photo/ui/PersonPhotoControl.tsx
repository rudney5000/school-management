import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { PhotoPicker } from '@shared/ui';
import { useAppSelector } from '@shared/store/hooks';
import { selectRole } from '@features/auth/model/selectors';
import { useCapabilities } from '@entities/capabilities';
import {
  PersonAvatar,
  useRemovePersonPhoto,
  useSetPersonPhoto,
  type PersonKind,
} from '@entities/account-photo';

/** Who sets the photo of a teacher or a parent: what the server accepts for `PUT /teachers|parents/:id/photo`. */
const PHOTO_SETTERS = ['super_admin', 'admin', 'director', 'secretary'];

type Props = {
  kind: PersonKind;
  person: { id: string; firstName: string; lastName: string; hasPhoto?: boolean };
};

/** The photo of a teacher or a parent, which the school's staff may change or take away. */
export function PersonPhotoControl({ kind, person }: Props) {
  const { t } = useTranslation();
  const role = useAppSelector(selectRole);
  const capabilities = useCapabilities();
  const send = useSetPersonPhoto();
  const remove = useRemovePersonPhoto();
  const fail = (failure: Error) => toast.error(failure.message || t('photo.failed'));

  return (
    <PhotoPicker
      avatar={
        <PersonAvatar
          kind={kind}
          person={person}
          className="size-20 ring-4 ring-brand/10"
          fallbackClassName="text-lg"
        />
      }
      hasPhoto={person.hasPhoto}
      canSet={!!role && PHOTO_SETTERS.includes(role) && capabilities.photos}
      pending={{ sending: send.isPending, removing: remove.isPending }}
      onPick={(picture) =>
        send.mutate(
          { kind, id: person.id, picture },
          { onSuccess: () => toast.success(t('photo.saved')), onError: fail },
        )
      }
      onRemove={() =>
        remove.mutate(
          { kind, id: person.id },
          { onSuccess: () => toast.success(t('photo.removed')), onError: fail },
        )
      }
    />
  );
}
