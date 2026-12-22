import { toast } from 'sonner';
import { useTranslation } from '@shared/lib';
import { PhotoPicker } from '@shared/ui';
import { useAppSelector } from '@shared/store/hooks';
import { selectRole } from '@features/auth/model/selectors';
import { useCapabilities } from '@entities/capabilities';
import {
  StudentAvatar,
  useRemoveStudentPhoto,
  useSetStudentPhoto,
  type Student,
} from '@entities/student';

/** Who sets a photo: what the server accepts for `PUT /students/:id/photo`. */
const PHOTO_SETTERS = ['super_admin', 'admin', 'director', 'secretary'];

/**
 * The photo of a student with, for the school's staff, the means to change or remove it. It
 * appears on the student's cards.
 */
export function StudentPhotoControl({ student }: { student: Student }) {
  const { t } = useTranslation();
  const role = useAppSelector(selectRole);
  const capabilities = useCapabilities();
  const send = useSetStudentPhoto();
  const remove = useRemoveStudentPhoto();

  const fail = (failure: Error) => toast.error(failure.message || t('photo.failed'));

  return (
    <PhotoPicker
      avatar={
        <StudentAvatar
          student={student}
          className="size-24 border-2 border-border"
          fallbackClassName="text-2xl"
        />
      }
      hasPhoto={student.hasPhoto}
      canSet={!!role && PHOTO_SETTERS.includes(role) && capabilities.photos}
      pending={{ sending: send.isPending, removing: remove.isPending }}
      onPick={(picture) =>
        send.mutate(
          { id: student.id, picture },
          { onSuccess: () => toast.success(t('photo.saved')), onError: fail },
        )
      }
      onRemove={() =>
        remove.mutate(student.id, {
          onSuccess: () => toast.success(t('photo.removed')),
          onError: fail,
        })
      }
    />
  );
}
