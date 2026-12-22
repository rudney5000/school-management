import { Avatar, AvatarFallback, AvatarImage } from '@shared/ui';
import { cn, getInitials } from '@shared/lib';
import { useStudentPhoto } from '@entities/student/lib/useStudentPhoto';
import type { Student } from '@entities/student/model/types';

type Props = {
  student: Pick<Student, 'id' | 'firstName' | 'lastName' | 'hasPhoto'>;
  className?: string;
  /** Classes of the initials, shown when there is no photo. */
  fallbackClassName?: string;
};

/** A student's photo, or their initials: never a picture of somebody else. */
export function StudentAvatar({ student, className, fallbackClassName }: Props) {
  const { data: photo } = useStudentPhoto(student.id, student.hasPhoto);
  const name = `${student.firstName} ${student.lastName}`;
  return (
    <Avatar className={className}>
      {photo && <AvatarImage src={photo} alt={name} />}
      <AvatarFallback
        className={cn('bg-brand/10 text-brand-ink text-xs font-semibold', fallbackClassName)}
      >
        {getInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
