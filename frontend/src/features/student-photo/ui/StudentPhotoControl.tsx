import { useRef } from 'react';
import { toast } from 'sonner';
import { Camera, Trash2 } from 'lucide-react';
import { useTranslation } from '@shared/lib';
import { Button } from '@/shared/ui';
import { useAppSelector } from '@shared/store/hooks';
import { selectRole } from '@features/auth/model/selectors';
import { useCapabilities } from '@entities/capabilities';
import {
  StudentAvatar,
  useRemoveStudentPhoto,
  useSetStudentPhoto,
  type Student,
} from '@entities/student';

/** What the server takes: it reduces the picture to a small portrait. Bigger than this is refused. */
const ACCEPTED = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_BYTES = 6 * 1024 * 1024;
/** Who sets a photo: what the server accepts for `PUT /students/:id/photo`. */
const PHOTO_SETTERS = ['super_admin', 'admin', 'director', 'secretary'];

/**
 * The photo of a student with, for the school's staff, the means to change or remove it. It
 * appears on the student's cards and on their report card and enrolment sheet.
 */
export function StudentPhotoControl({ student }: { student: Student }) {
  const { t } = useTranslation();
  const role = useAppSelector(selectRole);
  const capabilities = useCapabilities();
  const send = useSetStudentPhoto();
  const remove = useRemoveStudentPhoto();
  const input = useRef<HTMLInputElement>(null);

  const canSet = !!role && PHOTO_SETTERS.includes(role) && capabilities.photos;
  const busy = send.isPending || remove.isPending;
  const fail = (failure: Error) => toast.error(failure.message || t('studentPhoto.failed'));

  const choose = (chosen: File | undefined) => {
    if (input.current) input.current.value = '';
    if (!chosen) return;
    if (!ACCEPTED.includes(chosen.type)) return void toast.error(t('studentPhoto.wrongType'));
    if (chosen.size > MAX_BYTES) return void toast.error(t('studentPhoto.tooLarge'));
    send.mutate(
      { id: student.id, picture: chosen },
      { onSuccess: () => toast.success(t('studentPhoto.saved')), onError: fail },
    );
  };

  return (
    <div className="flex flex-col items-center gap-2">
      <StudentAvatar
        student={student}
        className="size-24 border-2 border-border"
        fallbackClassName="text-2xl"
      />
      {canSet && (
        <>
          <input
            ref={input}
            type="file"
            accept={ACCEPTED.join(',')}
            className="sr-only"
            aria-label={t('studentPhoto.choose')}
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
              {send.isPending
                ? t('studentPhoto.saving')
                : student.hasPhoto
                  ? t('studentPhoto.change')
                  : t('studentPhoto.choose')}
            </Button>
            {student.hasPhoto && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() =>
                  remove.mutate(student.id, {
                    onSuccess: () => toast.success(t('studentPhoto.removed')),
                    onError: fail,
                  })
                }
              >
                <Trash2 className="size-3.5" />
                {t('studentPhoto.remove')}
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
